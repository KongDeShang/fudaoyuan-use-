/**
 * 教育工作台 - 本地模型叙述层
 *
 * 把规则层已经核实的结论（纯文本）交给本地模型改写成"人话"。
 * 铁律（与"可审计 AI"叙事一致）：
 *   · 模型不参与任何数字计算，只润色表达；
 *   · 任何环节失败（浏览器模式 / 引擎未就绪 / 生成失败 / 输出为空 / 校验不过）
 *     都回退 —— 规则层答案照常展示，**不假装成功**，并给出具名 reason 供界面如实标注；
 *   · 生成文本中的数字必须 ⊆ 原结论数字（verifyNumbersSubset 兜底）；
 *   · 生成文本必须**真的在复述结论**，反问/复读 prompt 的一律回退（verifyNarrationShape）——
 *     数字校验管内容、这条管形状，两件事互不替代。
 *
 * 与徐工原版的差异：**删掉了 persona 维度**。本项目不带人设（只做中立润色），
 * 于是 persona 从 prompt 与缓存键里一并消失 —— prompt 少一个分支，缓存少一个维度。
 *
 * ⚠️ **现状（第 5 批核对）：AI 助手这条链没有接线，下面 narrateConclusion /
 * narrateConclusionStream 全项目零调用。**
 *
 * 已经就位的：规则层每个答案都带 `narratable`（带真实姓名的一律 false，见
 * answer.js 那段说明）、校验器、prompt、回退文案、以及「设置页/AI 页的润色开关」。
 * 缺的是**一处调用点**：在 chatSession 拿到规则层答案之后，若 `answer.narratable`
 * 为真则调 `narrateConclusionStream(answer.text, …)`，把结果与
 * `narrateFallbackLabel(reason)` 一起挂到消息上，并在 AiChatPanel 里按
 * 「权威结论在上、润色在下」两块展示。
 *
 * 没有接线之前，请**不要**在界面上承诺"AI 助手的结论会交给本地模型改写"——
 * 那是句空话（开关的实际作用只剩"启动时要不要预加载模型"）。
 * 真正接线时要一并想清楚两件事：0.5B 每次生成要数秒（主回答路径会变慢），
 * 以及并列句语义反转那类错误**校验拦不住**（只能在界面上并列展示让人自己对照）。
 */
import { llmAvailable, llmStatus, llmGenerate, llmLoad } from '../llmClient'
import {
  verifyNumbersSubset, verifyNarrationShape, verifyNotPromptEcho, normalizeNarrated
} from './narrateValidators'

/** HTML 转纯文本（去掉标签与空白压缩），供 prompt 使用 */
export function htmlToText(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// ============================================================
// 体验优化：润色开关 + 结果缓存
// ============================================================

/**
 * 用户可关闭"本地模型润色"（AI 助手头部的开关）。
 * 关闭后叙述层不再被调用，直接展示规则层原始结论 ——
 * 慢机器上避免等待感。持久化在 localStorage（仅界面偏好，不进备份）。
 */
const NARRATION_KEY = 'edu-workbench:narration-enabled'

export function isNarrationEnabled() {
  // 默认开启（用户决策）：只有显式存过 '0' 才算关闭。
  if (typeof localStorage === 'undefined') return true
  return localStorage.getItem(NARRATION_KEY) !== '0'
}

export function setNarrationEnabled(enabled) {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(NARRATION_KEY, enabled ? '1' : '0')
}

/**
 * 叙述结果缓存：同一结论（同原文）的润色结果直接复用，不再重复生成。
 * 0.5B 纯 CPU 每次生成要数秒，而"同一个问题反复问"是高频场景。
 * 仅内存缓存（刷新失效），最多 50 条，LRU 淘汰；内容已经过数字不变量校验才入缓存。
 */
const narrateCache = new Map()
const NARRATE_CACHE_LIMIT = 50

function cacheGet(key) {
  const v = narrateCache.get(key)
  if (v === undefined) return undefined
  // LRU：命中后移到末尾（Map 保持插入顺序，淘汰时取第一个即最久未用的）
  narrateCache.delete(key)
  narrateCache.set(key, v)
  return v
}

function cacheSet(key, value) {
  if (narrateCache.has(key)) narrateCache.delete(key)
  narrateCache.set(key, value)
  while (narrateCache.size > NARRATE_CACHE_LIMIT) {
    narrateCache.delete(narrateCache.keys().next().value)
  }
}

/**
 * 叙述 prompt（"结论说成人话"）。
 * 硬约束：逐条复述要点、只润色、不新增数字/事实；原结论数字**与姓名班级**原样保留。
 *
 * 为什么强调"复述"而不是"概括"：0.5B 自由概括必失真，必须引导它照抄。
 * 为什么单独点出姓名/班级：教育域是姓名与班级名密集（"计算机1班""张伟"），
 * 而它们都不在 verifyNumbersSubset 的覆盖范围内 —— 数字全对、形状也对，
 * 却把班级写错，是这套护栏真正拦不住的一类。prompt 层拦不住全部，但成本最低。
 */
export function buildNarratePrompt(conclusionText) {
  const text = String(conclusionText || '').trim()
  if (!text) return ''
  return [
    '你是教育工作台的数据叙述助理。请把下面这段已经核实的统计结论，逐条复述要点，改写成几句通顺的中文说明，给高校辅导员看。',
    '要求：只润色表达、逐条复述，禁止新增、删减或改写任何数字、姓名、班级、日期、比例等事实；原结论中的数字与姓名必须原样保留。',
    '重要：不要使用任何序号、编号或项目符号（如 加括号的编号、第一、其一），直接按要点自然连成通顺的话。',
    '重要：不要提到原结论中没有的任何学生、班级或数值。',
    '原结论如下：',
    text
  ].join('\n')
}

/**
 * 单次叙述（非流式版本，签名与流式一致）
 *
 * ⚠️ 当前**零调用**（现状说明见文件顶部）。下面的调用链保留完整：
 * 接线时只需在 chatSession 里按 `answer.narratable` 调一次。
 *
 * @param {string} text 结论纯文本
 * @returns {Promise<{mode:'local'|'fallback', text?:string, reason?:string}>}
 */
export async function narrateConclusion(text, opts = {}) {
  return narrateConclusionStream(text, opts)
}

/**
 * 流式叙述：增量通过 onChunk 回调。
 *
 * 守卫顺序是刻意的，**每一步都给出具名 reason**，让界面能如实说明"这次没润色，因为…"：
 *   开关关闭 → 浏览器模式 → 引擎未就绪 → 结论为空 → 缓存命中 → 生成
 *   → 输出为空 → 数字不变量 → 形状
 * 数字校验排在形状校验**之前**：两者都回退，但报告里看到的应该是那个更严重的原因
 * （硬不变量优先于"这段话有没有用"）。
 *
 * @param {string} text 结论纯文本
 * @param {{ maxChars?: number, onChunk?: (t:string)=>void }} opts
 */
export async function narrateConclusionStream(text, { maxChars = 1200, onChunk } = {}) {
  if (!isNarrationEnabled()) return { mode: 'fallback', reason: 'narration-off' }
  if (!llmAvailable()) return { mode: 'fallback', reason: 'browser' }

  const st = await llmStatus()
  if (st.state !== 'ready' && st.state !== 'generating') {
    /**
     * 引擎是**懒加载**的：主进程只在 llm:load / llm:generate 里 ensureLoaded()，
     * 全项目没有任何地方在启动时加载它（原先只有 EDU_LLM_VERIFY 自检钩子会碰）。
     * 所以state 恒为 idle —— 原来这里直接回退，且 narrateFallbackLabel('idle')
     * 返回空串，界面上就是"润色层从没运行过"且一个字都不提示。这一脚必须补在这里：
     * 放在调用方（Ai.vue / ModelHub）会漏掉将来任何一个新调用方。
     *
     * 只对 idle 自动加载，**不**对 failed 重试：ensureLoaded 会把 failed 重置成
     * idle 再重来，于是每一句提问都要先吃一次失败的 6 秒加载。加载失败是有粘性的，
     * 该由「本地模型」页的「重新加载」明确触发，不该由提问触发。
     */
    if (st.state === 'idle') {
      const load = await llmLoad()
      if (!load || !load.ok) {
        return { mode: 'fallback', reason: 'load-failed', error: (load && load.error) || st.error }
      }
    } else {
      return { mode: 'fallback', reason: st.state || 'unknown', error: st.error }
    }
  }

  const plain = String(text || '').trim().slice(0, maxChars)
  if (!plain) return { mode: 'fallback', reason: 'empty-conclusion' }

  const cached = cacheGet(plain)
  if (cached) {
    // 缓存命中：文本已过数字不变量校验，直接回放（含流式回调，保持调用方行为一致）
    if (onChunk) onChunk(cached)
    return { mode: 'local', text: cached, cached: true }
  }

  const r = await llmGenerate(buildNarratePrompt(plain), { onChunk })
  if (!r.ok || !r.text || !r.text.trim()) {
    return { mode: 'fallback', reason: r.error || 'empty-output' }
  }

  const out = normalizeNarrated(r.text)
  // 数字不变量兜底：模型新造的数字一律丢弃叙述，回退主答案（序号化输出已被清洗）
  const check = verifyNumbersSubset(plain, out)
  if (!check.ok) {
    return { mode: 'fallback', reason: 'number-mismatch', violated: check.violated }
  }
  const shape = verifyNarrationShape(out)
  if (!shape.ok) {
    return { mode: 'fallback', reason: shape.reason, hit: shape.hit }
  }
  // 指令复读：数字校验与形状校验都拦不住的一类（实测漏网过一次），见该函数注释
  const echo = verifyNotPromptEcho(out)
  if (!echo.ok) {
    return { mode: 'fallback', reason: echo.reason, hit: echo.hit }
  }
  cacheSet(plain, out)
  return { mode: 'local', text: out }
}

/**
 * 回退原因的界面文案。界面只说"这次没润色，用的是内置结论"，不解释模型细节。
 *
 * 返回空串表示**不必提示**：`browser` 是网页预览环境（本来就没有模型，
 * 用户在浏览器里跑 dev 时不需要每句话都被提醒一次），`empty-*` 是没什么可润色的。
 * 反过来 `failed` / `load-failed` / `idle` 必须说 —— 那是"本该有润色却没有"，
 * 沉默才是真正会消耗信任的那种失败。
 */
export function narrateFallbackLabel(reason) {
  if (reason === 'narration-off') return '已关闭本地润色'
  if (reason === 'browser') return ''
  if (reason === 'number-mismatch') return '本地润色未通过数字校验，已改用内置结论'
  if (String(reason || '').startsWith('shape-')) return '本地润色未通过内容校验，已改用内置结论'
  if (reason === 'failed') return '本地模型未能加载，已改用内置结论'
  if (reason === 'load-failed') return '本地模型加载失败，已改用内置结论'
  if (reason === 'idle') return '本地模型尚未加载，已改用内置结论'
  if (reason === 'empty-output' || reason === 'empty-conclusion') return ''
  return ''
}
