/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 工具结果的信封（第 3 期 · ReAct 的地基；第 1 期时因为「还没有消费者」推迟过）。
 *
 * Agent 循环里，工具的输出会**原样回到模型的上下文**。所以一个有纪律的信封必须解决四件事：
 *   ① **有界**：观察结果不能无限长（小档位的上下文只有 2048 token）。超长要截断，而且截断这件事
 *      必须**说出来** —— 悄悄少半截会让模型基于残缺信息继续推理；
 *   ② **数字带着走**：结果里的数字要以结构化形式带出来，供第 1 期的核对器比对模型叙述
 *      （模型看到的文本与核对用的权威数字**必须来自同一次计算**）；
 *   ③ **实体带着走**：允许出现的学生/班级名，供实体核对用；
 *   ④ **失败也是结果**：工具调用失败不是异常，而是一条 Observation 交回给模型，
 *      让它自己决定换条路（这正是 ReAct 比单轮规划强的地方）。
 *
 * 纯函数、零依赖：给它一组参数就能断言结果（tests/toolResult.test.js）。
 */

/** 单条观察结果的字符上界。500 字约等于 500 token 量级，是上下文里给工具留的那一份。 */
export const MAX_OBSERVATION_CHARS = 500

/** @param {any} list */
function normNumbers(list) {
  const out = []
  for (const n of Array.isArray(list) ? list : []) {
    if (n == null) continue
    const rawObj = typeof n === 'object' ? n : null
    const rawValue = rawObj ? rawObj.value : n
    // **null / 空串要在 Number() 之前挡掉**：Number(null) 与 Number('') 都是 0，
    // 而「算不出来」变成 0 正是这个项目反复在修的错（0 会被当成「真的是 0」）。
    if (rawValue == null || rawValue === '') continue
    const value = Number(rawValue)
    if (!Number.isFinite(value)) continue
    out.push({
      value,
      unit: String((rawObj && rawObj.unit) || ''),
      raw: String((rawObj && rawObj.raw) || value),
      label: String((rawObj && rawObj.label) || '')
    })
  }
  return out
}

/** @param {any} list */
function normNames(list) {
  const out = []
  const seen = new Set()
  for (const n of Array.isArray(list) ? list : []) {
    const s = String(n == null ? '' : n).trim()
    if (!s || seen.has(s)) continue
    seen.add(s)
    out.push(s)
  }
  return out
}

/**
 * 成功结果。
 * @param {string} toolId
 * @param {{text?:string, numbers?:Array<any>, entities?:string[], meta?:object|null}} [o]
 *   numbers 收裸数字或 {value, unit, raw, label}；非有限数一律丢弃（不做四舍五入）
 */
export function ok(toolId, { text, numbers = [], entities = [], meta = null } = {}) {
  return {
    ok: true,
    toolId: String(toolId || ''),
    text: String(text == null ? '' : text),
    numbers: normNumbers(numbers),
    entities: normNames(entities),
    meta
  }
}

/**
 * 失败也是一种结果（会被序列化成 Observation 交回模型）。
 * @param {string} toolId
 * @param {string} error
 * @param {{hint?:string}} [o] hint 是给模型的**下一步提示**（「换个说法」/「先查名册」），
 *   不是给用户的报错文案
 */
export function fail(toolId, error, { hint = '' } = {}) {
  return {
    ok: false,
    toolId: String(toolId || ''),
    error: String(error == null || error === '' ? '工具执行失败' : error),
    hint: String(hint || '')
  }
}

/**
 * 截断到上界，并**写明截了多少**。
 * 除省略号外不做任何改写：观察结果原样喂给模型，动它就等于伪造事实。
 */
export function clampObservation(/** @type {any} */ text, max = MAX_OBSERVATION_CHARS) {
  const s = String(text == null ? '' : text)
  const limit = Number.isFinite(max) && max > 0 ? Math.floor(max) : MAX_OBSERVATION_CHARS
  if (s.length <= limit) return s
  return s.slice(0, limit) + '…（已截断，原长 ' + s.length + ' 字）'
}

/** 把结果序列化成给模型看的一段观察文本 */
export function toObservation(/** @type {any} */ result) {
  if (!result || typeof result !== 'object') return clampObservation('（没有结果）')
  if (result.ok === false) {
    const hint = result.hint ? '（' + result.hint + '）' : ''
    return clampObservation('工具 ' + result.toolId + ' 失败：' + result.error + hint)
  }
  return clampObservation(result.text)
}

/** 形状判断：调用方据此拒绝把任意对象当结果往下传 */
export function isToolResult(/** @type {any} */ x) {
  return !!x && typeof x === 'object' && typeof x.toolId === 'string' && typeof x.ok === 'boolean'
}
