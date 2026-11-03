// @ts-check
import { useAppStore } from '../../stores/appStore'
import { scopedStoreForAi, resolveClassScope } from '../../ai-core/classScope'
import { llmState, llmTierId, messages, refreshStatus } from './runtime'
import { tryAgent, buildModelHistory } from './modelCalls'
import { reconcileWithRuleAnswer } from '../../utils/ai/agentBridge'
import { applyPrimaryText } from './primaryText'
import { persistConversation } from './persistence'

/**
 * 模型主笔（2026-11-03 主笔批 B）。
 *
 * 数据查询（rule-query）的规则答案上屏后，让模型在后台用工具查数、写一篇完整
 * 回答，过对账后替换气泡正文（原文收进「看具体数字」可切回）。三条铁律：
 *   · 规则答案永远先出（300ms 保底不破）——主笔是异步升级，不是前置等待；
 *   · 数字与实体仍以规则答案/工具结果为准，`reconcileWithRuleAnswer` 不过就
 *     不替换（兜底形态就是正常展示形态，失败不提示）；
 *   · 只动展示：复制/导出/报告页仍读 `authority`。
 *
 * 档位门：8B/智能档默认自动；4B 需用户显式开启「AI 深度回答」的对照实验
 * （默认开只对 8B/智能档生效，与 HUMAN_PRIMARY_TIERS 的强弱口径一致）。
 *
 * 未就绪补做：模型还在加载（如 8B 启动准备约 90 秒）时记一次待补，就绪后对
 * 最近那条未主笔的规则答案补跑一次——每轮只补一次，更早的不追溯。
 */

const AUTO_TIERS = ['strong', 'smart']
const EXPLICIT_TIERS = ['plus', 'strong', 'smart']

/** 「AI 深度回答」开关：缺省开。 */
export function deepAnswerEnabled() {
  const store = useAppStore()
  return !!(store.settings && store.settings.aiDeepAnswer !== false)
}

/** 当前档位是否允许主笔。 */
function tierAllowed() {
  const store = useAppStore()
  const explicit = !!(store.settings && store.settings.aiDeepAnswer === true)
  const list = explicit ? EXPLICIT_TIERS : AUTO_TIERS
  return list.includes(String(llmTierId.value || ''))
}

/** 只有规则层数据答案进主笔：写提案/兜底/空答案/已部分完成都不重写。 */
/** @param {any} answer @param {string} route */
function eligible(answer, route) {
  if (!answer || route !== 'rule-query') return false
  if (answer.id === 'help' || answer.id === 'writeProposal') return false
  if (answer.isEmpty || answer.partial) return false
  return String(answer.text || '').trim().length > 0
}

/** 未就绪期的待补记录（同一时刻至多一条）。 */
/** @type {{msg:any, answer:any, askText:string}|null} */
let pending = null

/**
 * 主笔入口。返回是否**已经**把模型文本置为主展示。
 * @param {any} msg assistant 消息（已在 messages 里）
 * @param {any} answer 规则答案
 * @param {{askText:string, route:string}} ctx
 * @returns {Promise<boolean>}
 */
export async function authorRewrite(msg, answer, { askText, route }) {
  if (!msg || !answer || msg.authorAttempted) return false
  if (!deepAnswerEnabled() || !eligible(answer, route)) return false
  msg.authorAttempted = true
  if (msg.humanPrimary) return false // 已有模型文本占位（润色先到），不再重写

  await refreshStatus()
  if (!tierAllowed()) return false
  if (llmState.value !== 'ready') {
    // 未就绪：记一次待补，等就绪后由 retryPendingAuthor 补跑（每轮只补一次）
    pending = { msg, answer, askText }
    return false
  }
  return runAuthor(msg, answer, askText)
}

/** Agent final 是不是"放弃话术"：没有可用工具/查不到时，模型会诚实地说"无法提供"——
 *  这句话**替换**掉本有内容的规则答案，比不替换更糟（深度测试实测：「谁有心理危机」
 *  的规则答案里有张伟的记录，模型一句"当前工具没有该功能"差点把它顶掉）。
 *  判据：文本很短、没有任何数字、且命中放弃措辞 → 不替换，规则答案保留。
 *  @param {string} text @param {string} ruleText */
function gaveUpText(text, ruleText) {
  const t = String(text || '').trim()
  if (t.length > 80) return false
  if (/\d/.test(t)) return false // 有数字说明它至少报了事实，交给对账判
  if (!/(无法提供|无法获取|无法查询|没有相关|没有找到|没有该功能|没有直接|暂不支持|无法确定)/.test(t)) return false
  return String(ruleText || '').trim().length > 0 // 规则答案有内容才谈得上"保护"
}

/**
 * 信息量对照（深度测试第二批发现）：数字全对但**只报一小截**的答案，
 * 替换掉信息量更高的规则答案是负收益（实测：「有多少待办」规则给了 5 个数字
 * ——3 项/待办 1/进行 1/完成 1/逾期 1——模型只写"待办任务有 1 项"）。
 * 三道判据（任一不过即不值得替换）：
 *   ① 放弃话术（见 gaveUpText）；
 *   ② 长度比：agent 文本不足规则答案的 40%——值匹配测不出"同一数字代表
 *      多个指标"的缩水（规则的四个"1 项"被模型一次"1 项"全覆盖），长度兜底；
 *   ③ 数字覆盖：规则答案的数字至少一半（按值匹配）被提到。
 * 导出供测试与深度测试脚本共用，口径只有这一份。
 * @param {string} agentText @param {string} ruleText @returns {boolean}
 */
export function authorReplaceWorthy(agentText, ruleText) {
  const agent = String(agentText || '').trim()
  const rule = String(ruleText || '').trim()
  if (gaveUpText(agent, rule)) return false
  if (rule.length >= 40 && agent.length < rule.length * 0.4) return false
  const nums = (rule.match(/-?\d+(?:\.\d+)?/g) || []).map(Number)
  if (!nums.length) return true // 规则答案没数字，无从对照，交给对账
  const said = new Set((agent.match(/-?\d+(?:\.\d+)?/g) || []).map(Number))
  const hit = nums.filter(n => said.has(n)).length
  return hit / nums.length >= 0.5
}

/** 真正跑 Agent + 对账 + 替换。 */
/** @param {any} msg @param {any} answer @param {string} askText */
async function runAuthor(msg, answer, askText) {
  const raw = useAppStore()
  // 对账与实体名册同样走单班作用域（班委端不拿外班名册当允许集）
  const scoped = scopedStoreForAi(raw, resolveClassScope(raw))
  const knownNames = (scoped.students || []).map((/** @type {any} */ s) => s && s.name).filter(Boolean)

  const agent = await tryAgent(askText, buildModelHistory(), {})
  if (!agent || !agent.answer || !String(agent.answer.text || '').trim()) return false
  if (!authorReplaceWorthy(agent.answer.text, answer.text)) return false
  // 对账权威 = 规则答案 ∪ 工具观察（2026-11-03 深度测试定的口径）：
  //   · 模型可能报**派生数字**（"1 科次不及格"）——它不在规则答案文本里，但
  //     是工具真算出来的（观察里有）。只对规则答案核会误杀；
  //   · 但不能为此放宽 unknown-number——派生和编造在核对器里无法区分
  //     （实测：宽松策略把"45 名学生"的编造也放行了）。正解是把观察并进
  //     权威池：观察里有的数字合法；规则与观察都没有的，才是编造，拦。
  //   · 严格策略保持默认：单位/方向/实体的对抗口径不变。
  const obsText = (Array.isArray(agent.trace) ? agent.trace : [])
    .filter((/** @type {any} */ t) => t && t.role === 'observation')
    .map((/** @type {any} */ t) => String(t.text || ''))
    .join('\n')
  const authorityText = String(answer.text || '') + (obsText ? '\n' + obsText : '')
  const rule = reconcileWithRuleAnswer(agent.answer.text, authorityText, knownNames)
  if (!rule.ok) return false
  // 消息已被清空/删除时不往上写（与叙述层同一守卫）
  if (!messages.value.some((/** @type {any} */ m) => m && m.id === msg.id)) return false
  applyPrimaryText(msg, agent.answer.text)
  persistConversation()
  return true
}

/** 就绪后补跑最近一条未主笔的规则答案（send.js 在每轮收尾的 refreshStatus 后调用）。 */
export async function retryPendingAuthor() {
  const p = pending
  pending = null
  if (!p || !deepAnswerEnabled()) return
  if (llmState.value !== 'ready' || !tierAllowed()) {
    pending = p // 还没就绪：原样放回，等下一轮收尾再看
    return
  }
  await runAuthor(p.msg, p.answer, p.askText)
}
