/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 大模型规划层（任务 3：4B/8B 挡位赋予规划能力）
 *
 * 意图表覆盖不到、且当前挡位带 `plan` 能力（plus 4B / strong 8B）时，
 * 让模型把问题翻成一份**行动计划**，再由本模块逐条执行：
 *   · queries —— 结构化查询链（复用 modelQuery 的 OPS 形态），数字全部本机算；
 *   · write   —— 写操作（复用 writeTools 的 { tool, params } 形态），经确认卡落库。
 *
 * ── 铁律（与"可审计 AI"一致）────────────────────────────────────
 * · 模型不接触数据、不产生数字、不直接写库 —— 只"想"。
 * · 计划里的每一条都要过算法层：查询走 validateQuery + runModelQuery + selfCheck；
 *   写操作走 validateWrite + proposeWrite（用户确认才落库）。
 * · **实体对账**：模型计划里提到的学生/班级实体，先与 store 实际数据比对。
 *   比对不过的条目标记为不可执行（回退规则层）；比对通过的用**真实名称**替换
 *   模型写的名字后再执行 —— 模型可能把"张伟"写成"张卫"或漏字，数字与实体名
 *   都不能信它，实体名要以档案为准。
 * · 任何环节失败都回退 —— 规则层答案照常展示，不假装成功，并给出具名 reason。
 *
 * 旧最小档不声明 plan：1024 上下文承载不了结构化 JSON 规划，硬给只会让
 * 它输出垃圾然后被校验层拒绝，徒增等待。能力由 ModelRegistry 如实声明。
 */

import { validateQuery, runModelQuery } from './modelQuery'
import { COLLECTIONS } from './schema'
import { WRITE_TOOLS } from './writeTools'
import { proposeWrite } from './writeConfirm'
import { editionPersona } from '../../ai-core/persona'

/* ────────────────────────────── 提示词 ────────────────────────────── */

/**
 * 给模型生成行动计划的提示词。
 *
 * 允许的查询集合/字段/操作从 schema 现生成（与 modelQuery 同源，不手抄），
 * 允许的写工具从 writeTools 现生成。只输出 JSON，不要解释。
 *
 * 输出形态（严格）：
 *   { "plan": { "queries": [查询对象...], "write": 写对象或 null } }
 * 查询对象与 modelQuery 的 OPS 完全一致；写对象是 { "tool": 工具id, "params": {...} }。
 *
 * 实体对账约束写进提示词：学生/班级名必须照档案里**真实存在的**写，
 * 拿不准就空着（queries 里没有实体值的字段，只有 write.params.studentName 这类）。
 */
/**
 * @param {any} question
 * @param {any[]} history
 */
export function buildPlanPrompt(question, history = []) {
  const lines = []
  lines.push(`你是${editionPersona().platformName}的规划助手。把用户问题拆成一份可执行的行动计划，只输出 JSON，不要解释。`)
  lines.push('输出格式：{"plan":{"queries":[...],"write":null}}')
  lines.push('queries 的每个元素是查询对象；write 是写对象，没有写需求就写 null。')
  lines.push('查询可用操作与参数：')
  const OPS_HINT = {
    count: ['collection'],
    groupCount: ['collection', 'groupBy'],
    topN: ['collection', 'valueField', 'limit(可选)', 'dir(可选 asc/desc)'],
    sum: ['collection', 'valueField'],
    avg: ['collection', 'valueField'],
    trend: ['collection', 'dateField', 'buckets(可选)', 'unit(可选 day/week/month)']
  }
  for (const [op, params] of Object.entries(OPS_HINT)) {
    lines.push(`- ${op}: ${params.join(', ')}`)
  }
  lines.push('可用集合与字段（字段后是类型）：')
  for (const [key, def] of Object.entries(COLLECTIONS)) {
    if (def.derived || !Array.isArray(def.fields) || !def.fields.length) continue
    const fs = def.fields.filter((/** @type {any} */ f) => !f.sensitive).map((/** @type {any} */ f) => `${f.key}:${f.type}`)
    lines.push(`- ${key}: ${fs.join(' ')}`)
  }
  lines.push('规则：valueField 只能用 number 型；dateField 只能用 date 型；limit 1~50。')
  lines.push('写操作工具（tool 用 id，params 按字段填）：')
  for (const [id, t] of Object.entries(WRITE_TOOLS)) {
    const fields = (t.fields || []).map((/** @type {any} */ f) => `${f.key}${f.required ? '(必填)' : ''}(${f.label})`).join('，')
    lines.push(`- ${id}「${t.title}」：${fields}`)
  }
  lines.push('写操作中的学生姓名、班级名必须与学生档案里真实存在的一致；拿不准就空着不填。')
  const recent = (Array.isArray(history) ? history : [])
    .map(s => String(s || '').trim())
    .filter(Boolean)
    .slice(-3)
  if (recent.length) {
    lines.push('前文提问（只用来理解指代，不要回答前文，也不要照抄）：')
    for (const h of recent) lines.push(`- ${h}`)
  }
  lines.push(`用户问题：${question}`)
  lines.push('JSON：')
  return lines.join('\n')
}

/* ────────────────────────────── 解析 ────────────────────────────── */

/**
 * 从模型输出里取出计划对象。
 * 容忍 ```json 围栏与前后废话；queries/write 缺失按空处理（write 为 null）。
 * 取不到 JSON 就是取不到，不做模糊修补。
 */
/** @param {any} raw */
export function parsePlan(raw) {
  const text = String(raw || '')
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fenced ? fenced[1] : text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) {
    return { ok: false, reason: '没有找到 JSON' }
  }
  let obj
  try {
    obj = JSON.parse(body.slice(start, end + 1))
  } catch (err) {
    return { ok: false, reason: `JSON 解析失败：${err.message}` }
  }
  const plan = obj && obj.plan
  if (!plan || typeof plan !== 'object') {
    return { ok: false, reason: '输出里没有 plan 对象' }
  }
  return {
    ok: true,
    plan: {
      queries: Array.isArray(plan.queries) ? plan.queries : [],
      write: plan.write && typeof plan.write === 'object' ? plan.write : null
    }
  }
}

/* ────────────────────────────── 实体对账 ────────────────────────────── */

/**
 * 从学生档案解析一个姓名引用。
 * 优先级：精确 → 唯一包含/被包含 → 同姓唯一候选 → 失败。
 * 解析成功的**返回档案里的真实姓名**（模型写的可能缺字/错字，执行时以档案为准）。
 *
 * 返回写成带可选字段的**单一形状**（理由同 modelQuery.validateQuery：这一版 TS 不对
 * JSDoc 声明的联合做收窄）。`candidates` 是「没认出来、但有几个像的」时的候选名单。
 *
 * @param {string} name 模型写的名字
 * @param {any[]} students 学生档案
 * @returns {{ok:boolean, name?:string, reason?:string, candidates?:string[]}}
 */
export function resolveStudentName(name, students) {
  const list = Array.isArray(students) ? students : []
  const raw = String(name || '').trim()
  if (!raw) return { ok: false, reason: '没有提供学生姓名' }
  const names = list.map(s => String(s && s.name || '')).filter(Boolean)

  const exact = names.find(n => n === raw)
  if (exact) return { ok: true, name: exact }

  // 唯一包含 / 被包含（模型写"张伟"但档案是"张伟杰"时，可安全补全）
  const contains = names.filter(n => n.includes(raw) || raw.includes(n))
  if (contains.length === 1) return { ok: true, name: contains[0] }
  if (contains.length > 1) {
    return { ok: false, reason: `学生「${raw}」匹配到多人：${contains.join('、')}，请说全名`, candidates: contains }
  }

  // 同姓唯一候选（"小张"→ 姓"张"的唯一学生；多候选则失败，不猜）。
  // "小X"是辅导员最常用的口语称呼，姓在第二个字。
  const surname = (raw.length >= 2 && raw[0] === '小') ? raw.slice(1, 2) : raw.slice(0, 1)
  const sameFamily = names.filter(n => n.startsWith(surname))
  if (sameFamily.length === 1) return { ok: true, name: sameFamily[0] }
  if (sameFamily.length > 1) {
    return { ok: false, reason: `「${raw}」对应姓氏 ${surname} 的学生有多人，请说全名`, candidates: sameFamily }
  }

  return { ok: false, reason: `学生「${raw}」不在学生档案里` }
}

/**
 * 实体对账：把模型计划里的实体引用替换成档案真实名称。
 * 现在对账的实体是写操作的 studentName（查询对象不含实体值）。
 * 任何一条对不上 → { ok:false, reason }（上层整体回退，不让"部分成功"造成半真答案）。
 *
 * @returns {{ok:boolean, plan?:Object, corrected?:number, reason?:string, stage?:string}}
 *   corrected = 模型写的实体名被按档案修正的次数（精确命中不算，补全/换名才算）。
 *   失败那支（ok:false + reason）原先**没写进类型**，而实现一直在返回它。
 */
/**
 * @param {any} plan
 * @param {any} store
 */
export function reconcileEntities(plan, store) {
  const students = (store && store.students) || []
  const next = /** @type {{queries: any[], write: any}} */ ({
    queries: Array.isArray(plan.queries) ? plan.queries.slice() : [],
    write: null
  })
  let corrected = 0

  if (plan.write && typeof plan.write === 'object' && plan.write.tool) {
    const w = { tool: plan.write.tool, params: { ...(plan.write.params || {}) } }
    if (w.params.studentName && w.tool !== 'createTask') {
      const r = resolveStudentName(w.params.studentName, students)
      if (!r.ok) return { ok: false, reason: r.reason, stage: 'reconcile' }
      if (r.name !== w.params.studentName) corrected++
      w.params.studentName = r.name
    }
    next.write = w
  }

  return { ok: true, plan: next, corrected }
}

/* ────────────────────────────── 校验 ────────────────────────────── */

/**
 * 计划整体校验（对账之后、执行之前）。
 * · 至少要有一条查询或一个写操作 —— 空计划等于没计划。
 * · 查询逐条走 validateQuery（含字段白名单/类型匹配）。
 * · 写操作：tool 必须是已登记的写工具（参数细节由 proposeWrite 里的 validateWrite 把关）。
 */
/**
 * @param {any} plan
 * @param {any} store
 */
export function validatePlan(plan, store) {
  const queries = Array.isArray(plan.queries) ? plan.queries : []
  const write = plan.write

  if (!queries.length && !(write && write.tool)) {
    return { ok: false, reason: '计划是空的：既没有查询也没有写操作' }
  }

  for (const q of queries) {
    const v = validateQuery(q)
    if (!v.ok) return { ok: false, reason: v.reason, stage: 'validate' }
  }

  if (write && write.tool && !(/** @type {Record<string, any>} */ (WRITE_TOOLS))[write.tool]) {
    return { ok: false, reason: `写操作工具「${write.tool}」未登记`, stage: 'validate' }
  }

  return { ok: true }
}

/* ────────────────────────────── 执行 ────────────────────────────── */

/**
 * 执行一份已对账、已校验的计划。
 *
 * · 查询：逐条 runModelQuery（内部 解析→校验→执行→自检）。任一条失败 → 整体失败，
 *   不让模型把多条查询拼出"半对半错"的答案。
 * · 写：proposeWrite 入确认队列（**不落库**），返回提案项供上层渲染确认卡。
 *
 * @param {any} plan 对账后的计划
 * @param {any} store
 * @param {any} [opts] { msgId } 写提案挂载的消息 id
 * @returns {{ok:boolean, lines?:string[], refs?:any[], containsNames?:boolean,
 *   narratable?:boolean, writeItem?:Object, reason?:string, stage?:string}}
 */
export function executePlan(plan, store, opts = {}) {
  const queries = Array.isArray(plan.queries) ? plan.queries : []
  const lines = []
  /** @type {any[]} */
  const refs = []
  let containsNames = false
  let narratable = true

  for (const q of queries) {
    const r = /** @type {any} */ (runModelQuery(JSON.stringify(q), store))
    if (!r.ok) {
      return { ok: false, reason: r.reason, stage: r.stage || 'execute' }
    }
    if (r.lines) lines.push(...r.lines)
    if (r.refs) for (const ref of r.refs) if (!refs.some(x => x.route === ref.route)) refs.push(ref)
    if (r.containsNames) containsNames = true
    if (!r.narratable) narratable = false
  }

  let writeItem = /** @type {any} */ (null)
  if (plan.write && plan.write.tool) {
    const item = proposeWrite(plan.write, { msgId: opts.msgId })
    if (!item || (/** @type {any} */ (item)).error) {
      // 校验不过：proposeWrite 返回 { error }；null 视为内部异常
      return { ok: false, reason: (item && (/** @type {any} */ (item)).error) || '写操作校验未通过', stage: 'validate-write' }
    }
    writeItem = item
  }

  if (!lines.length && !writeItem) {
    return { ok: false, reason: '计划没有产生任何可执行内容', stage: 'execute' }
  }

  return { ok: true, lines, refs, containsNames, narratable, writeItem }
}

/** 供界面/文档展示：规划契约摘要 */
export function planContract() {
  return {
    capabilities: ['plan'],
    writeTools: Object.keys(WRITE_TOOLS),
    queryOps: ['count', 'groupCount', 'topN', 'sum', 'avg', 'trend']
  }
}
