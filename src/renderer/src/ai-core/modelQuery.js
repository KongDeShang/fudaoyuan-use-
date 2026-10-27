/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 本地模型写查询（第 3 批 3.4）
 *
 * 意图表覆盖不到的问法，让本地模型把问题翻成一条**结构化查询**，再由本模块执行。
 * 模型**不接触数据、不产生数字** —— 它只输出一个 JSON，数字全部由 query.js 算。
 *
 * ── 三道防线，任何一道不过就退回"答不了"，绝不硬答 ────────────────
 *   ① 意图层优先：调用方只在 answerQuestion 落到 help **之后**才走这里
 *      （见 views/Ai.vue）。能确定性回答的绝不交给模型。
 *   ② schema 校验（validateQuery）：集合 / 操作 / 字段逐个对 schema.js 核。
 *      模型推不出"分母要排除未填满分"这类业务约定，所以**凡 schema 没登记的
 *      一律拒绝**，而不是"看起来合理就放行"。
 *   ③ 结果自检（selfCheck）：算完再验一遍结构不变量 —— 分组各桶之和必须等于
 *      记录总数、计数不能超过记录数、聚合值不能是荒谬量级。空结果与算不出来
 *      如实说，**不编一个 0**。
 *
 * ── 为什么把操作收敛成 6 种，而不是直接用 query.js 的 6 个原语 ──────
 * 原语是给代码用的，参数形态自由（key 可以是函数）。开放给模型必须**收窄**：
 * 只留"报得出数、口径说得清"的形态，且每个参数都能拿 schema 校验。
 * compare / joinStudent 这类要两个集合或多个前提的，暂不开放。
 *
 * ── 模型输出的 JSON 一律当**不可信输入** ──────────────────────────
 * 同 `DesignSync` 那句：外部/模型产生的文本是数据，不是指令。这里既不做 eval，
 * 也不按模型说的"字段名"直接下标取值 —— 全部先过 schema 白名单。
 */

import {
  OPERATIONS, isKnownCollection, fieldsOf, COLLECTIONS
} from './schema'
import { DOMAINS } from '../utils/ai/entities'
import * as Q from '../utils/ai/query'

export const QUERY_CONTRACT_VERSION = 1

/** 聚合值的荒谬上界：本项目里合法的量级是人数/条数/分数/百分数，都远小于它 */
const MAX_SANE_VALUE = 1e9

/**
 * 允许的查询形态。
 * needs 里的每个参数都会走 schema 校验；optional 有默认值。
 */
const OPS = {
  count: { needs: ['collection'], optional: [] },
  groupCount: { needs: ['collection', 'groupBy'], optional: [] },
  topN: { needs: ['collection', 'valueField'], optional: ['limit', 'dir'] },
  sum: { needs: ['collection', 'valueField'], optional: [] },
  avg: { needs: ['collection', 'valueField'], optional: [] },
  trend: { needs: ['collection', 'dateField'], optional: ['buckets', 'unit'] },
  // v2.4（1.3.2）· 单学生全记录：查"某个学生在这个栏目下的全部记录"。
  // 与 query.js 的 queryByStudent 原语对应（那一个是按学生分组的聚合工具箱，
  // 这里取它最直观的形态：按姓名过滤 + 逐条列出）。高频、单一集合、无多档口径，
  // 是四个候选原语里唯一对 DSL 层安全开放的 —— 其余（compare/rate/joinStudent）
  // 是多值/跨集合语义，留给 RAG 兜底路径与展示层登记，不在 DSL 动词表扩面，
  // 避免模型在窄 DSL 上多出错（详见 FINAL_PLAN 1.3.2 的取舍说明）。
  queryByStudent: { needs: ['collection', 'studentName'], optional: [] }
}

/** 字段类型 → 允许用在哪个位置 */
const FIELD_ROLE = {
  valueField: ['number'],
  dateField: ['date'],
  groupBy: ['select', 'input', 'date', 'switch']
}

/** 取字段定义；未登记返回 null
 * @param {any} collection
 * @param {any} field
 */
function fieldDef(collection, field) {
  const fields = fieldsOf(collection)
  if (!fields) return null
  return fields.find((/** @type {any} */ f) => f.key === field) || null
}

/* ────────────────────────────── ② schema 校验 ────────────────────────────── */

/**
 * 校验一条查询是否合法。
 *
 * 返回写成**带可选字段的单一形状**，不写 ok 联合：这一版 TS 不对 JSDoc 声明的联合
 * 做收窄，调用方 `if (!v.ok) v.reason` 会报错。契约照旧：ok=true 时 reason 一定没有。
 *
 * （这一段上次是在原注释**旁边**新加了一块，于是同一个函数有了两个 `@returns` ——
 * 和 planning.js 那次一样是自己造的重复，这轮合并掉。）
 *
 * @returns {{ok:boolean, reason?:string}}
 */
/** @param {any} query */
export function validateQuery(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    return { ok: false, reason: '不是一条查询对象' }
  }
  const spec = (/** @type {Record<string, any>} */ (OPS))[query.op]
  if (!spec) {
    return { ok: false, reason: `不支持的操作「${String(query.op)}」（只认 ${Object.keys(OPS).join('/')}）` }
  }
  if (!isKnownCollection(query.collection)) {
    return { ok: false, reason: `没有登记过的集合「${String(query.collection)}」` }
  }
  const def = COLLECTIONS[query.collection]
  if (def.derived) {
    // 派生集合每次现算，不能当普通集合查；硬查会拿到 undefined 再报一个误导性的"暂无数据"
    return { ok: false, reason: `「${def.label}」不是可直接查询的集合` }
  }
  if (!Array.isArray(def.fields)) {
    // 字段未登记 → 校验层必须说"不知道"，不能放行猜出来的字段
    return { ok: false, reason: `「${def.label}」的字段没有登记，无法校验查询` }
  }

  for (const key of spec.needs) {
    const v = query[key]
    if (typeof v !== 'string' || !v) {
      return { ok: false, reason: `缺少参数 ${key}` }
    }
    // 角色与字段类型必须匹配（"对姓名列求平均"这类要在这一步拦掉）
    const allowedTypes = (/** @type {Record<string, string[]>} */ (FIELD_ROLE))[key]
    if (allowedTypes) {
      const fd = fieldDef(query.collection, v)
      if (!fd) return { ok: false, reason: `「${def.label}」没有字段「${v}」` }
      if (fd.sensitive) return { ok: false, reason: `字段「${v}」是敏感字段，不参与统计` }
      if (!allowedTypes.includes(fd.type)) {
        return { ok: false, reason: `字段「${v}」的类型是 ${fd.type}，不能用在 ${key} 上` }
      }
    }
  }

  if (query.limit !== undefined) {
    // ⚠️ 上界**去掉了**（原来超过 50 就拒）。那个 50 和 answerShape 里"夹在 50"
    // 是同一个数、同源：用户问「前100名」，确定性那条路现在如实给 100 条，
    // 走模型查询这条路却被判成"参数不合法"直接答"答不了" —— 同一个问题在两条
    // 路上两种结果，而这里的失败还顶着一句像模像样的参数错误，看不出是被自己
    // 的规则挡住的。limit 唯一的去处是 `Q.topN(rows, …, limit, …)` 里的一次
    // 切片，切片天然被数组长度截住，没有任何东西需要靠一个魔数来防（它既不是
    // 循环次数，也不是分配大小）。真正限制行数的是**库里有多少条**。
    if (!Number.isInteger(query.limit) || query.limit < 1) {
      return { ok: false, reason: 'limit 必须是 ≥1 的整数' }
    }
  }
  if (query.dir !== undefined && query.dir !== 'asc' && query.dir !== 'desc') {
    return { ok: false, reason: 'dir 只能是 asc 或 desc' }
  }
  if (query.buckets !== undefined) {
    if (!Number.isInteger(query.buckets) || query.buckets < 1 || query.buckets > 24) {
      return { ok: false, reason: 'buckets 必须是 1~24 的整数' }
    }
  }
  if (query.unit !== undefined && !['day', 'week', 'month'].includes(query.unit)) {
    return { ok: false, reason: 'unit 只能是 day / week / month' }
  }
  return { ok: true }
}

/* ────────────────────────────── 解析模型输出 ────────────────────────────── */

/**
 * 从模型输出里取出查询对象。
 * 容忍 ```json 围栏与前后废话（小模型很爱加"好的，这是查询：…"），
 * 但**只取第一个 JSON 对象**，取不到就是取不到，不做模糊修补。
 */
/** @param {any} raw */
export function parseQuery(raw) {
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
  return { ok: true, query: obj }
}

/* ────────────────────────────── ③ 结果自检 ────────────────────────────── */

/** 有限数值且在合理量级内
 * @param {any} v
 */
function saneNumber(v) {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_SANE_VALUE
}

/**
 * 结构自检：不变量被破坏说明算错了（或数据被改了），宁可说"算不出来"。
 * @returns {{ok:boolean, reason?:string}} 单一形状，理由同上
 */
/**
 * @param {any} query
 * @param {any} result
 */
export function selfCheck(query, result) {
  const rows = result.rows
  const n = rows.length

  // 空结果 / "算不出来" 已经由执行层如实说过了，没有结构可校验。
  // 硬套不变量反而会把自己的正确答案判成违规（比如"没有可排名的数值"就没有 items）。
  if (result.isEmpty) return { ok: true }

  if (query.op === 'count') {
    if (!Number.isInteger(result.value) || result.value < 0 || result.value > n) {
      return { ok: false, reason: `条数 ${result.value} 超出记录总数 ${n}` }
    }
  }

  if (query.op === 'groupCount') {
    const sum = result.groups.reduce((/** @type {any} */ a, /** @type {any} */ g) => a + g.count, 0)
    // 分组不丢记录是这个原语的硬约定；对不上就说明中间丢了一批
    if (sum !== n) return { ok: false, reason: `分组之和 ${sum} 与记录总数 ${n} 对不上` }
    if (result.groups.some((/** @type {any} */ g) => !g.key)) return { ok: false, reason: '存在空的分组名' }
  }

  if (query.op === 'topN') {
    if (result.items.length > (query.limit || 5)) {
      return { ok: false, reason: '返回条数超过了 limit' }
    }
    if (result.items.some((/** @type {any} */ it) => !saneNumber(it.value))) {
      return { ok: false, reason: '排名里出现了非数值或荒谬的数值' }
    }
  }

  if (query.op === 'sum' || query.op === 'avg') {
    // null 是合法的"没有可用数值"，由执行层如实说明；这里只挡荒谬值
    if (result.value !== null && !saneNumber(result.value)) {
      return { ok: false, reason: `聚合结果 ${result.value} 不是合理数值` }
    }
  }

  if (query.op === 'trend') {
    const sum = result.slots.reduce((/** @type {any} */ a, /** @type {any} */ s) => a + s.count, 0)
    if (sum > n) return { ok: false, reason: `趋势计数之和 ${sum} 超过记录总数 ${n}` }
  }

  return { ok: true }
}

/* ────────────────────────────── 执行 ────────────────────────────── */

/** @param {any} collection */
function refsOf(collection) {
  const route = (/** @type {Record<string, any>} */ (DOMAINS))[collection] && (/** @type {Record<string, any>} */ (DOMAINS))[collection].route
  const label = (/** @type {Record<string, any>} */ (COLLECTIONS))[collection] && (/** @type {Record<string, any>} */ (COLLECTIONS))[collection].label
  return route ? [{ label: label || collection, route }] : []
}

/**
 * 执行一条**已经校验过**的查询。
 *
 * 返回值里**一定带 `rows`**（原始记录集合）：自检要拿它核对结构不变量
 * （分组之和是否等于记录总数、计数有没有超过记录数）。少了它自检就没法做，
 * 而"没有自检的查询"正是这一层要防的东西。
 *
 * @returns {{ok:boolean, rows?:any[], lines?:string[], refs?:any[], narratable?:boolean,
 *   containsNames?:boolean, isEmpty?:boolean, reason?:string}}
 */
/**
 * @param {any} query
 * @param {any} store
 * @param {any} opts
 */
export function executeQuery(query, store, opts = {}) {
  const rows = (store || {})[query.collection] || []
  // `store` 一并交给执行体：`queryByStudent` 要用**名册**把姓名对齐（见那一支的说明）。
  // 只多传一个引用，不改任何既有字段。
  return { ...execBody(query, rows, { ...opts, store }), rows }
}

/** 真正的执行体；`rows` 由外层给（外层还要把它一并返回给自检） */
/**
 * @param {any} query
 * @param {any} rows
 * @param {any} opts
 */
function execBody(query, rows, opts = {}) {
  const label = COLLECTIONS[query.collection].label
  const refs = refsOf(query.collection)

  if (!rows.length) {
    return {
      ok: true, lines: [`暂无${label}记录`], refs,
      narratable: false, containsNames: false, isEmpty: true
    }
  }

  const namesInOutput = query.groupBy === 'studentName'
  /** 姓名一律按同一口径处理：要显示就脱敏，显示了就标记 containsNames */
  const showName = (/** @type {any} */ n) => String(n || '')  // 隐私开关已删除：一律显示全名

  if (query.op === 'count') {
    return {
      ok: true,
      lines: [`${label}共 ${rows.length} 条记录`],
      // `value` 必须给：自检要拿它核对"计数不能超过记录总数"。
      // 少了它，一条完全正确的计数会被自检判成 `条数 undefined 超出记录总数`。
      value: rows.length,
      refs, narratable: true, containsNames: false, isEmpty: false
    }
  }

  if (query.op === 'groupCount') {
    const groups = Q.groupBy(rows, query.groupBy)
      .map(g => ({ key: g.key, count: g.items.length }))
    const fd = fieldDef(query.collection, query.groupBy)
    const shown = groups.map(g => `${namesInOutput ? showName(g.key) : g.key} ${g.count}`)
    const draft = {
      ok: true,
      lines: [`按${fd ? fd.label : query.groupBy}分组：${shown.join('、')}`],
      refs, containsNames: namesInOutput, isEmpty: false
    }
    return { ...draft, groups, narratable: !namesInOutput }
  }

  if (query.op === 'topN') {
    const limit = query.limit || 5
    const ranked = Q.topN(rows, query.valueField, limit, query.dir || 'desc')
    if (!ranked.length) {
      return {
        ok: true,
        lines: [`${label}里没有可用于排名的数值`], refs,
        narratable: false, containsNames: false, isEmpty: true
      }
    }
    const fd = fieldDef(query.collection, query.valueField)
    // 名次后面会带出学生姓名（这是排名的重点），所以**有没有姓名要看记录**，
    // 而不是看 valueField 是不是姓名列 —— 排名列必然是数值列。
    // 早先按 valueField 判，结果是"排学生"也判成没姓名，于是既写全名又标了可叙述。
    const namesShown = ranked.some((/** @type {any} */ r) => r.item && (/** @type {any} */ (r.item)).studentName)
    const items = ranked.map((/** @type {any} */ r) => ({
      value: r.value,
      label: r.item && (/** @type {any} */ (r.item)).studentName ? showName((/** @type {any} */ (r.item)).studentName) : ''
    }))
    const shown = ranked.map((/** @type {any} */ r, i) => {
      const who = r.item && (/** @type {any} */ (r.item)).studentName ? `（${showName((/** @type {any} */ (r.item)).studentName)}）` : ''
      return `${i + 1}. ${r.value}${who}`
    })
    const draft = {
      ok: true,
      lines: [`${fd ? fd.label : query.valueField}前 ${ranked.length} 名：${shown.join('；')}`],
      refs, containsNames: namesShown, isEmpty: false
    }
    return { ...draft, items, narratable: !namesShown }
  }

  if (query.op === 'sum' || query.op === 'avg') {
    const fd = fieldDef(query.collection, query.valueField)
    const value = query.op === 'sum'
      ? Q.sumBy(rows, query.valueField)
      : Q.avgBy(rows, query.valueField)
    if (value === null) {
      // 这是 1.87e+98 那一族的正解：没有可用数值就说算不出来，不吐一个数
      return {
        ok: true,
        lines: [`${label}的${fd ? fd.label : query.valueField}没有可用数值，算不出来`],
        refs, narratable: false, containsNames: false, isEmpty: true
      }
    }
    const writ = query.op === 'sum' ? '合计' : '平均'
    const num = query.op === 'avg' ? Math.round(value * 100) / 100 : value
    return {
      ok: true,
      lines: [`${label}${fd ? fd.label : query.valueField}${writ} ${num}`],
      refs, narratable: true, containsNames: false, isEmpty: false, value
    }
  }

  if (query.op === 'trend') {
    const slots = Q.trend(rows, query.dateField, {
      buckets: query.buckets || 6, unit: query.unit || 'month'
    })
    const shown = slots.map(s => `${s.label} ${s.count}`).join('、')
    return {
      ok: true,
      lines: [`${label}按${query.unit || 'month'}趋势：${shown}`],
      refs, narratable: true, containsNames: false, isEmpty: false, slots
    }
  }

  if (query.op === 'queryByStudent') {
    /**
     * v2.4（1.3.2）· 单学生全记录：把某个学生的所有记录逐条列出。
     *
     * ⚠️ **姓名必须按"整名相等"筛，不能用 `includes`**（审计 M6）。
     * 原先写的是 `String(r.studentName || r.name || '').includes(name)` ——
     * 查「张伟」会把**张伟杰**的记录一起算进来，结论写成「"张伟"在成绩共 N 条」，
     * 数字有出处、句子也通顺，只有那个 N 是错的。
     * 名册口径在同一个项目里只有一处：`studentQuery.resolveStudentMatches` 用的是
     * `String(s.name) === studentMatch`（**精确相等**）。这里与它对齐，
     * 并保留一个"唯一的部分匹配"便利（说"张伟"而名册里只有"张伟杰"时仍能用），
     * 多个候选则如实说明、请用户说全名 —— 猜一个的代价是把别人的记录安在他头上。
     */
    const asked = String(query.studentName || '').trim()
    if (!asked) return { ok: false, reason: '缺少要查询的学生姓名' }

    const namesInRows = [...new Set(rows.map((/** @type {any} */ r) => String(r.studentName || r.name || '').trim()).filter(Boolean))]
    const rosterNames = [...new Set((((opts.store || {}).students) || [])
      .map((/** @type {any} */ s) => String((s && s.name) || '').trim()).filter(Boolean))]
    const known = [...new Set([...rosterNames, ...namesInRows])]

    let picked = known.find(n => n === asked) || ''
    if (!picked) {
      const partial = known.filter(n => n.includes(asked))
      if (partial.length === 1) picked = partial[0]
      else if (partial.length > 1) {
        // 多候选：**不猜**。列前几个让用户自己说清楚（与"你说的是哪位学生"同一口径）
        const shown = partial.slice(0, 4).join('、')
        const more = partial.length > 4 ? ` 等 ${partial.length} 人` : ''
        return {
          ok: true,
          lines: [`「${asked}」在名册里匹配到多个人（${shown}${more}），请说全名。`],
          refs, narratable: false, containsNames: true, isEmpty: true
        }
      }
    }

    // 连部分匹配都没有：按原名如实说"没有记录"（不是"名字不对"，两者对用户是同一件事）
    if (!picked) {
      return {
        ok: true, lines: [`${label}中没有「${asked}」的记录`], refs,
        narratable: true, containsNames: true, isEmpty: true
      }
    }

    const mine = rows.filter((/** @type {any} */ r) => String(r.studentName || r.name || '').trim() === picked)
    if (!mine.length) {
      return {
        ok: true, lines: [`${label}中没有「${picked}」的记录`], refs,
        narratable: true, containsNames: true, isEmpty: true
      }
    }
    // 结论里的名字用**名册里的那个**（用户说"张伟"、名册是"张伟杰"时，
    // 结论要写目录里的名字，否则用户核对不上）
    const name = picked
    const shown = mine.map((/** @type {any} */ r) => {
      const t = String(r.date || r.startDate || r.time || '')
      const note = String(r.title || r.content || r.notes || r.summary || '')
      const brief = note.length > 40 ? note.slice(0, 40) + '…' : note
      return [t, brief].filter(Boolean).join(' ')
    })
    return {
      ok: true,
      lines: [`「${name}」在${label}共 ${mine.length} 条：${shown.join('；')}`],
      value: mine.length,
      refs, narratable: true, containsNames: true, isEmpty: false
    }
  }

  return { ok: false, reason: `未实现的操作 ${query.op}` }
}

/* ────────────────────────────── 串起来 ────────────────────────────── */

/**
 * 全流程：解析 → 校验 → 执行 → 自检。
 * 任何一步不过都返回 { ok:false, reason } —— 调用方据此如实告诉用户
 * "这个我查不了 / 查不到"，而不是硬凑一句话。
 */
/**
 * 返回形状一次写全（理由同 validateQuery）：成功时给 rows/lines/refs 等，
 * 失败时给 reason + stage。写成单一形状后，调用方不必靠收窄就能安全取值。
 * @returns {{ok:boolean, stage?:string, reason?:string, rows?:any[], lines?:string[],
 *   refs?:any[], narratable?:boolean, containsNames?:boolean, isEmpty?:boolean, query?:any}}
 */
/**
 * @param {any} raw
 * @param {any} store
 * @param {any} opts
 */
export function runModelQuery(raw, store, opts = {}) {
  const parsed = parseQuery(raw)
  if (!parsed.ok) return { ok: false, stage: 'parse', reason: parsed.reason }

  const valid = validateQuery(parsed.query)
  if (!valid.ok) return { ok: false, stage: 'validate', reason: valid.reason }

  const exec = executeQuery(parsed.query, store, opts)
  if (!exec.ok) return { ok: false, stage: 'execute', reason: exec.reason }

  const check = selfCheck(parsed.query, exec)
  if (!check.ok) return { ok: false, stage: 'selfcheck', reason: check.reason }

  return { ...exec, query: parsed.query, ok: true }
}

/* ────────────────────────────── 给模型的提示词 ────────────────────────────── */

/**
 * 生成写查询用的提示词。
 *
 * 允许的集合/字段/操作**全部从 schema.js 现生成**，不手抄一份 —— 手抄的那份
 * 一旦与 schema 分叉，模型就会照着过期的表写，然后被校验层拒绝，
 * 表现为"模型老是答不上来"，而真因是这份提示词过期了。
 *
 * 小模型上下文只有 1024，所以只列**字段名与类型**，不列中文标签、
 * 不列枚举值，尽量短。
 */
/**
 * @param {any} question
 * @param {any[]} history
 */
export function buildQueryPrompt(question, history = []) {
  const lines = []
  lines.push('你是数据查询助手。把用户问题转成一条 JSON 查询，只输出 JSON，不要解释。')
  lines.push(`可用操作：${Object.keys(OPS).join(' / ')}`)
  lines.push('每个操作的必填参数：')
  for (const [op, spec] of Object.entries(OPS)) {
    lines.push(`- ${op}: ${spec.needs.join(', ')}${spec.optional.length ? `（可选 ${spec.optional.join(', ')}）` : ''}`)
  }
  lines.push(`可用集合与字段（字段后是类型）：`)
  for (const [key, def] of Object.entries(COLLECTIONS)) {
    if (def.derived || !Array.isArray(def.fields) || !def.fields.length) continue
    const fs = def.fields.filter((/** @type {any} */ f) => !f.sensitive).map((/** @type {any} */ f) => `${f.key}:${f.type}`)
    lines.push(`- ${key}: ${fs.join(' ')}`)
  }
  lines.push('规则：valueField 只能用 number 型；dateField 只能用 date 型；'
    + 'limit 是取前几条，**按用户说的数写**（他问「前100名」就写 100，别自己改小）。')
  // 多轮上下文：只放**用户自己打过的字**，不放任何回答。用途仅限看懂指代
  // （"那考勤呢"）—— 意图层是无状态的，接不住省略句，这一层才接得住。
  // 提示词里把它的地位压到最低，且明确禁止"据此另答前文"：
  // 否则模型会把历史里那个问题答一遍，用户点一次却拿到两份答案。
  const recent = (Array.isArray(history) ? history : [])
    .map(s => String(s || '').trim())
    .filter(Boolean)
    .slice(-3)
  if (recent.length) {
    lines.push('前文提问（只用来理解本次问法的指代，不要回答前文，也不要照抄）：')
    for (const h of recent) lines.push(`- ${h}`)
  }
  lines.push(`用户问题：${question}`)
  lines.push('JSON：')
  return lines.join('\n')
}

/** 供界面/文档展示：当前允许的查询形态 */
export function queryContract() {
  return { version: QUERY_CONTRACT_VERSION, ops: Object.keys(OPS), operations: OPERATIONS }
}
