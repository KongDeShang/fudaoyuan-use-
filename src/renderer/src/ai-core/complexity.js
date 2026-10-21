/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 复杂问题判定器（《AI 思考链路优化计划》阶段 3 · 复杂问题 Agent 优先）。
 *
 * ── 它决定什么 ────────────────────────────────────────────────
 * 规则层命中之后，要不要**先**让本地模型真思考一遍（Agent ReAct：想→调工具→看→再想）。
 * Agent 慢（多步生成），所以这条判定是"拿延迟换推理深度"的闸门：
 * **宁可漏判，不可误判** —— 漏判只是少了一次深度思考（原来的秒回规则答案照样可用），
 * 误判则是把"这个月考勤怎么样"这种一句话能答的问题也拖慢十几秒。
 *
 * ── 为什么是纯函数 ────────────────────────────────────────────
 * 不 import store、不看时间、不碰模型：判定规则必须**可复算**，
 * 否则用户问"为什么这条想了那么久"时，没人说得清。
 * 单测直接喂问句与命中意图即可。
 *
 * ⚠️ 判定为"复杂"只是一张**入场券**：门后还有档位（4B/8B 会自动尝试）与引擎就绪两道门
 * （在 chatSession.tryAgent 里）。这里说"复杂"不等于"一定会走 Agent"。

/** 比较类：两个对象放在一起看（"哪个/对比/区别"）。单看一个域的问句不算。 */
const COMPARE_WORDS = [
  '对比', '比较', '相比', '哪个', '哪一个', '哪几个', '谁更', '更好', '更差',
  '区别', '差异', '差在哪', '谁高', '谁低', '谁多', '谁少', '排名前', 'top',
  '和女生', '和男生', '男女生', '男女比'
]

/** 趋势类：要的是"变化"而不是"当前值"，必须跨时段取数。 */
const TREND_WORDS = [
  '趋势', '变化', '走向', '走势', '越来越', '上涨', '下降', '上升', '下滑',
  '同比', '环比', '近几期', '近几个', '近半年', '近一年', '近三年', '这半年',
  '这一学期', '逐月', '按月', '走势图'
]

/**
 * 数一数这句话带了几个**筛选条件**。
 *
 * 条件越多，越可能需要"分几步查"：班级 + 性别 + 时间 = 三个条件时，
 * 一次规则查询要么答不全、要么得靠一堆 if 拼 —— 这正是 Agent 分步的用武之地。
 *
 * @param {{range?:any, class?:any, gender?:any, status?:any, student?:Record<string, any>}|null} [filters]
 * @returns {number}
 */
export function countConditions(filters) {
  if (!filters || typeof filters !== 'object') return 0
  let n = 0
  if (filters.range) n += 1
  if (filters.class) n += 1
  if (filters.gender) n += 1
  if (filters.status) n += 1
  const stu = filters.student
  if (stu && typeof stu === 'object') {
    // student 里的每个字段各算一个条件（籍贯/民族/政治面貌/宿舍…），跳过 raw 这类元数据
    for (const k of Object.keys(stu)) {
      if (k === 'raw' || k === 'label') continue
      if (stu[k]) n += 1
    }
  }
  return n
}

/** 命中到哪几个维度（给测试与排查用：能说出"因为哪几条"，而不是只给一个布尔） */
const COMPARE_HITS = (/** @type {string} */ q) => COMPARE_WORDS.filter(w => q.includes(w))
const TREND_HITS = (/** @type {string} */ q) => TREND_WORDS.filter(w => q.includes(w))

/**
 * 判定一句话是不是"复杂问题"。
 *
 * @param {string} question 用户原话
 * @param {{ids?:string[], filters?:any}} [ctx]
 *   ids 是规则层命中的意图（answer.ids）—— 一句话命中 ≥2 个意图就是"跨域"；
 *   filters 是 extractQueryFilters 的结果（用来数筛选条件）。
 * @returns {{complex:boolean, reason:string, reasons:string[]}}
 *   reasons 是命中的维度（可能不止一条），reason 是它们的合句（给日志/排查看）。
 */
export function detectComplexity(question, ctx = {}) {
  const q = String(question == null ? '' : question)
  const ids = Array.isArray(ctx.ids) ? ctx.ids : []
  const reasons = []

  // ① 跨域：一句话问了 ≥2 件事（规则层会合并作答，但"两件事之间的关系"只有模型能讲）
  if (ids.length >= 2) reasons.push(`跨域（命中 ${ids.length} 个意图：${ids.join('、')}）`)

  // ② 比较：两个对象放一起看
  const cmp = COMPARE_HITS(q)
  if (cmp.length) reasons.push(`比较（${cmp.join('、')}）`)

  // ③ 趋势：要跨时段看变化
  const tr = TREND_HITS(q)
  if (tr.length) reasons.push(`趋势（${tr.join('、')}）`)

  // ④ 多条件：≥3 个筛选条件
  const n = countConditions(ctx.filters)
  if (n >= 3) reasons.push(`多条件（${n} 个）`)

  return { complex: reasons.length > 0, reason: reasons.join('；'), reasons }
}
