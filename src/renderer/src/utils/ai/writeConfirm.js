/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 写操作确认队列与回滚
 *
 * AI 写操作**必须**先经用户确认才能落库（铁律一）。确认的过程不散在
 * 界面里，而是集中在这一层：
 *
 *   proposeWrite(plan)   —— 提案入队，界面据此渲染确认卡（原值→新值）
 *   confirmWrite(id)     —— 用户点确认：validateWrite → applyWrite → 日志 → 出队
 *   cancelWrite(id)      —— 用户点撤销：直接出队，什么都不写
 *   rollbackAiWrites(n)  —— 撤销最近 N 步已执行的 AI 写入（按日志 undo）
 *
 * ── 为什么是模块级单例 ─────────────────────────────────────────
 * AI 助手有两个界面（整页 + 全局抽屉）共用同一份会话状态。确认卡
 * 挂在**某一条消息**下面，不是挂在某个界面上 —— 抽屉里提的提案，
 * 切到整页去确认，状态必须还在。所以队列是模块级 ref，与
 * chatSession 的 messages 同生命周期。
 *
 * ── 安全边界 ───────────────────────────────────────────────────
 * · confirmWrite 内部会重新 validateWrite —— 提案与执行之间隔了
 *   用户的确认动作，期间数据可能已变（学生被删、集合被清），
 *   不能拿「提案时校验过」当「执行时也合法」。
 * · rollback 只认日志里 origin=ai-write 且有 undo 的条目，
 *   绝不撤销手动操作 —— 那是用户自己改的，AI 无权回滚。
 */

import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { today, uid } from '../dates'
import { WRITE_TOOLS } from './writeTools'
import { saveWriteDraft } from './writeDrafts'
import { validateWrite, applyWrite, diffRecord, recordAiWriteLog } from './writeOps'
import { useTierStore } from '../../features/tierStore'
import { recordError } from '../rendererErrors'

/** 待确认的提案队列。每条：{ id, plan, tool, diff, msgId, sessionId } */
export const pendingWrites = /** @type {import('vue').Ref<any[]>} */ (ref([]))

/** 需要额外确认的高风险写入：处分、资助、直接改学生档案。 */
const SENSITIVE_TOOLS = new Set(['createDiscipline', 'createFinance', 'updateStudentField', 'updateCourseSetting'])

/** @param {any} plan */
function writeMeta(plan) {
  const params = plan && plan.params ? plan.params : {}
  const tool = String(plan && plan.tool || '')
  const targetLabel = params.studentName || params.title || params.className || '本机数据'
  const unit = tool === 'createTask'
    ? '条待办'
    : (tool === 'updateStudentField' ? '名学生' : '条记录')
  const riskLevel = SENSITIVE_TOOLS.has(tool) ? 'sensitive' : 'normal'
  const riskText = riskLevel === 'sensitive'
    ? (tool === 'updateStudentField'
      ? '会直接修改学生档案，确认前请核对姓名与字段'
      : '这是敏感记录，确认前请核对对象与内容')
    : ''
  return { targetLabel, impact: 1, impactUnit: unit, riskLevel, riskText }
}

/**
 * 提案入队。
 * @param {any} plan { tool, params } —— writeTools.detectWriteIntent 的产物
 * @param {any} [opts] { msgId, sessionId } —— 挂在哪条消息下、属于哪个会话
 * @returns {Object|null} 入队项；校验不过时返回 null（上层如实回话）
 */
export function proposeWrite(plan, opts = {}) {
  const store = useAppStore()
  const check = validateWrite(store, plan)
  if (!check.ok) return { error: check.reason }

  const tool = (/** @type {Record<string, any>} */ (WRITE_TOOLS))[plan.tool]
  const diff = diffRecord(store, plan)
  const meta = writeMeta(plan)
  const item = {
    // id **必须全局唯一，跨重启也不能重复**。它会被落进消息、落进日志，
    // 「确认写入 / 撤销这条」都按它找回提案。早先这里是自增的 w1/w2 ——
    // 页面一刷新计数就归零，新提案又拿到 w1，于是**上一次没确认完的那张旧卡片
    // 会自己亮起来**（按钮解禁、徽标翻回「待确认」），而点下去执行的是**新**提案：
    // 用户看着 A 的改动，写进去的是 B，界面还把这次写入记在 A 名下。
    // 用 uid 之后旧卡片老老实实是「已失效」，同一 id 也再不会指到别人的写入上。
    id: uid('w'),
    plan,
    toolId: plan.tool,
    title: tool ? tool.title : plan.tool,
    diff,
    ...meta,
    msgId: opts.msgId || null,
    // 属于哪个会话。msgId 在会话之间是会重号的（各自从 1 数起），
    // 所以判「这张卡还在不在」必须两个一起看 —— 见 expireOrphanWrites。
    sessionId: opts.sessionId || null,
    status: 'pending'
  }
  pendingWrites.value.push(item)
  return item
}

/**
 * 把「已经没有任何卡片能点到」的待确认提案标成 expired。
 *
 * 队列是模块级的单例，**不跟着消息走**：会话被删、被清空，或消息超过上限被
 * 截断丢弃时，那张确认卡已经不在任何界面上了，提案却还躺在队列里标着
 * 「待确认」。判据由调用方给 —— 只有它知道哪些会话/消息还在。
 *
 * 只改状态、**不出队**：出队之后 `confirmWrite` 会答"提案已不存在或已处理"，
 * 而它其实是"有过这张卡、只是过期了"，两者在报告里读起来完全不是一件事。
 *
 * @param {(item: Object) => boolean} isAlive 该提案的主人还在不在
 * @returns {number} 被标失效的条数
 */
export function expireOrphanWrites(isAlive) {
  let n = 0
  for (const w of pendingWrites.value) {
    if (w.status !== 'pending') continue
    // 初值 false：判据自己抛错时按"不在了"处理 —— 宁可标失效，不可假装还能确认
    let alive = false
    try {
      alive = !!isAlive(w)
    } catch (_) { /* 保持 false */ }
    if (!alive) {
      w.status = 'expired'
      n++
    }
  }
  return n
}

/**
 * 用户点「确认」。
 * @param {string} id 提案 id
 * @returns {Promise<{ok:boolean, result?:Object, reason?:string}>}
 *   async 函数必须写成 `Promise<…>`（少写报 TS1064）；返回用单一形状（理由同 modelQuery）
 */
/** @param {any} id */
export async function confirmWrite(id) {
  const idx = pendingWrites.value.findIndex(w => w.id === id && w.status === 'pending')
  if (idx < 0) return { ok: false, reason: '这条提案已不存在或已处理' }

  const item = pendingWrites.value[idx]
  const store = useAppStore()

  // 执行前**从主进程二次确认授权**（1.1）：写改是 pro 档能力，确认与执行之间
  // 授权可能已变化（试用到期、激活码被撤），不能拿提案时的判断当真。
  // license.json 在主进程手里，assertFeature 先 refresh 再按最新档位判定。
  let guard
  try {
    guard = await useTierStore().assertFeature('ai.nlWrite')
  } catch (_) {
    // 无 Pinia 环境（测试/异常）：不静默放行，按不可用处理
    guard = null
  }
  if (!guard || !guard.ok) {
    pendingWrites.value[idx].status = 'failed'
    return { ok: false, reason: (guard && guard.upgradeHint) || '当前档位不支持自然语言改数据' }
  }

  // 执行前**重新校验**（提案与确认之间数据可能已变）
  const check = validateWrite(store, item.plan)
  if (!check.ok) {
    pendingWrites.value[idx].status = 'invalid'
    return { ok: false, reason: check.reason }
  }

  const res = applyWrite(store, item.plan)
  if (!res.ok) {
    pendingWrites.value[idx].status = 'failed'
    return { ok: false, reason: res.reason }
  }

  recordAiWriteLog(store, {
    title: item.title,
    summary: res.summary,
    studentName: item.plan.params && item.plan.params.studentName,
    undo: res.undo,
    proposalId: item.id
  })

  pendingWrites.value[idx].status = 'done'
  ElMessage.success(`已写入：${res.summary}`)
  return { ok: true, result: res }
}

/** 用户点「撤销」：什么都不写，直接出队；已提取内容存草稿（模块 6） */
/** @param {any} id */
export function cancelWrite(id) {
  const idx = pendingWrites.value.findIndex(w => w.id === id && w.status === 'pending')
  if (idx < 0) return { ok: false, reason: '这条提案已不存在或已处理' }
  const item = pendingWrites.value[idx]
  item.status = 'cancelled'
  const store = useAppStore()
  const saved = saveWriteDraft(store, item.plan, '用户取消')
  if (saved) {
    ElMessage.info('已取消，内容已存为草稿')
  } else {
    /**
     * 草稿没存上只有两种可能：`plan` 残缺，或 `store.drafts` 不是数组
     * （后者就是 `allParts` 漏集合那一类 schema 漂移 —— 见 appStore 里记的那条教训）。
     * 这是**内部异常**，老师处理不了，所以提示里只说"什么都没写"。
     *
     * ⚠️ 这里原先印的是 `已取消，未写入任何数据（probe=no-drafts-key）` ——
     * 一个纯给开发者看的串泄漏到了面向老师的提示里。现在它走 recordError，
     * 落进诊断包的「界面运行期错误」，排障时从那里看，而不是印给用户。
     */
    ElMessage.info('已取消，未写入任何数据')
    recordError(
      'ai-write-draft',
      new Error('取消 AI 写入时草稿未能保存'),
      `tool=${(item.plan && item.plan.tool) || '（无）'} draftsIsArray=${Array.isArray(store.drafts)}`
    )
  }
  return { ok: true, plan: item.plan, title: item.title, draftId: saved ? saved.id : null }
}

/** 提案是否还在等确认（界面据此决定按钮可用性）
 * @param {any} id
 */
export function isPending(id) {
  const item = pendingWrites.value.find(w => w.id === id)
  return !!item && item.status === 'pending'
}

/**
 * 撤销最近 N 步 AI 写入。
 *
 * 只认 store.logs 里 `origin === 'ai-write'` 且带 undo 的条目，从最新
 * 往回数 N 条，逐条反向执行：
 *   · undo.patch 存在（修改类）→ 把字段改回旧值
 *   · undo.patch 为 null（新增类）→ 按 recordId 移除记录
 *
 * @param {number} n 撤销步数（默认 1）
 * @returns {{ok:boolean, rolledBack?:number, skipped?:string[], reason?:string}}
 */
export function rollbackAiWrites(n = 1) {
  const store = useAppStore()
  const steps = Math.max(1, Math.min(50, Number(n) || 1))
  const logs = /** @type {any[]} */ ((Array.isArray(store.logs) ? store.logs : []).slice())

  let found = 0
  let rolledBack = 0
  /** @type {any[]} */
  const skipped = []
  const touched = new Set()

  for (const log of logs) {
    if (found >= steps) break
    if (log.origin !== 'ai-write' || !log.undo) continue
    found++
    const r = rollbackLog(store, log)
    if (r.ok) { rolledBack++; touched.add(r.collection) } else skipped.push(r.reason)
  }

  if (!rolledBack) {
    return { ok: false, reason: '没有可撤销的 AI 写入（最近的写操作可能已被手动改过）', skipped }
  }
  ElMessage.success(`已撤销 ${rolledBack} 步 AI 写入`)
  return { ok: true, rolledBack, skipped }
}

/**
 * 按提案 id 精确撤销那一条写入（确认卡上的「撤销这条」）。
 * 只回滚 proposalId 匹配的最新一条 ai-write 日志；没有则明确说没有。
 */
/** @param {any} id */
export function rollbackWriteByProposal(id) {
  const store = useAppStore()
  const logs = /** @type {any[]} */ ((Array.isArray(store.logs) ? store.logs : []).slice())
  const target = [...logs].reverse().find(l => l.origin === 'ai-write' && l.undo && l.proposalId === id)
  if (!target) return { ok: false, reason: '找不到这条写入记录（可能已被手动改过或已撤销）' }
  const r = rollbackLog(store, target)
  if (!r.ok) return { ok: false, reason: r.reason }
  ElMessage.success('已撤销这条写入，数据已还原')
  return { ok: true, collection: r.collection }
}

/** 单条日志反向执行（新增→移除；修改→还原旧值）
 * @param {any} store
 * @param {any} log
 */
function rollbackLog(store, log) {
  const undo = log.undo
  try {
    if (undo.patch) {
      const target = (store[undo.collection] || []).find((/** @type {any} */ r) => r && r.id === undo.recordId)
      if (!target) return { ok: false, reason: `找不到待恢复的记录 ${undo.collection}:${undo.recordId}` }
      for (const [k, v] of Object.entries(undo.patch)) target[k] = v
      target.updatedAt = today()
      store.markDirty(undo.collection)
      return { ok: true, collection: undo.collection }
    }
    if (undo.recordId) {
      const arr = store[undo.collection]
      if (!Array.isArray(arr)) return { ok: false, reason: `集合 ${undo.collection} 不存在` }
      const idx = arr.findIndex((/** @type {any} */ r) => r && r.id === undo.recordId)
      if (idx < 0) return { ok: false, reason: `找不到待移除的记录 ${undo.collection}:${undo.recordId}` }
      arr.splice(idx, 1)
      store.markDirty(undo.collection)
      return { ok: true, collection: undo.collection }
    }
    return { ok: false, reason: '这条日志没有可执行的撤销信息' }
  } catch (err) {
    return { ok: false, reason: `撤销 ${undo.collection}:${undo.recordId} 失败：${(err && err.message) || String(err)}` }
  }
}
