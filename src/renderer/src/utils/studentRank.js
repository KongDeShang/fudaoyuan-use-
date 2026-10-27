/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 学业 / 综测的**总排名表**（班级、专业两个口径）。
 *
 * 这段逻辑原来长在 `StudentProfileDrawer.vue` 的四个 computed 里：
 *
 *     const peers = store.students.filter(p => p.class === s.class).map(p => p.name)
 *     return rankText(rankIn(peers, weightedAvgOf, s.name))
 *
 * 每一格都先按班级/专业筛出名单，再对名单里**每个人**跑一次
 * `computeScoreStats(scoreRecsOf(...))` —— 一个 30 人的班、四个 computed 就是
 * 120 次统计，而模板里任何一次响应式更新都会重算一遍。抽出来做两件事：
 *
 *   · 按「口径 × 分组」一次算完整张表，抽屉那边退化成查表；
 *   · 让"怎么算名次"离开模板，第一次能被单测 —— 名次是最不该悄悄变的东西
 *     （"平均分 78 却排全班倒数"这种自相矛盾的组合用户一眼就看得见），
 *     而它埋在组件里那些年恰恰是没法验证的。tests/studentRank.test.js 拿
 *     `rankByScan`（保留的原写法，逐人等组现算）与新表逐条对拍。
 *
 * 与 `zongceRank.js` 的分工：那边算的是**某学期**的综测名次（综测列表每行要
 * 显示"班级第 N 名"），这边算的是**总**名次（学业按全部成绩的加权平均分、
 * 综测按历年平均总分），供给档案页签顶部那八格统计。两张表的"分组口径"
 * 是同一件事，所以分组函数也从 zongceRank 取，不另写一份。
 */
import { computeScoreStats, toNum } from './scoreStats'
import { scoreRecsOf, zongceRecsOf } from './scoreIndex'
import { groupKeyOf } from './zongceRank'
import { rankWithTies } from './rankAssign'

/** 某人的总学业分：全部成绩按学分加权的平均分（口径同 computeScoreStats）。
 * @param {any} index
 * @param {any} name
 * @param {any} [creditOptions]
 */
export function scoreAvgOf(index, name, creditOptions) {
  const recs = scoreRecsOf(index, name)
  const options = typeof creditOptions === 'function'
    ? { creditResolver: creditOptions }
    : (creditOptions || {})
  return recs.length ? computeScoreStats(recs, options).avg : null
}

/**
 * 某人的总综测分：历年各学期总分的平均（不按学期限定）。
 *
 * ⚠️ **总分读不出来的记录不参与，也不当作 0 分**（审计 M5）。
 * 原先写的是 `parseFloat(z.total) || 0` —— 空串/`'待定'`/`null` 一律变成 0，
 * 然后参与平均：一条空 + 一条 80 得到 **40 分**（实测）。
 * 而 0 分在综测里是一个**真实且很差**的分数，于是"没有数据"被显示成"考了 0 分"，
 * 学生的名次因此掉到最后 —— 方向正好相反。
 * 现在与 `scoreAvgOf` 同一口径：算不出来就返回 `null`（不进排名），
 * 有分数的那几条参与平均（真填 0 分的仍然算 0 分，那是真的差）。
 *
 * @returns {number|null} 一条可用记录都没有时返回 null（**不是 0**）
 * @param {any} index
 * @param {any} name
 */
export function zongceAvgOf(index, name) {
  const recs = zongceRecsOf(index, name)
  const totals = (recs || []).map((/** @type {any} */ z) => toNum(z && z.total)).filter((/** @type {any} */ v) => Number.isFinite(v))
  if (!totals.length) return null
  return totals.reduce((/** @type {any} */ a, /** @type {any} */ v) => a + v, 0) / totals.length
}

/**
 * 建取值表：姓名 → 总学业分 / 总综测分（没记录或算不出来的为 null）。
 *
 * @param {any[]} students 全体学生（**顺序必须与页面的 `store.students` 一致**：
 *   同分谁排在前面取决于稳定排序）
 * @param {any} index buildScoreIndex / buildZongceIndex 的结果
 * @param {'score'|'zongce'} domain
 * @param {any} [creditOptions]
 */
export function buildValueMap(students, index, domain, creditOptions = null) {
  const map = new Map()
  for (const s of students || []) {
    const name = s && s.name
    // 同名同学取靠前的那个（老写法是 findIndex，同样是取第一个）
    if (!name || map.has(name)) continue
    map.set(name, domain === 'zongce' ? zongceAvgOf(index, name) : scoreAvgOf(index, name, creditOptions))
  }
  return map
}

/**
 * 建总排名表：`口径|分组|姓名` → 名次（从 1 开始）。
 *
 * 判不出来的取值（null）**不进排名** —— 与老写法 `filter(x => x.v != null)` 一致：
 * 一条成绩都没有的学生不该占用"第 1 名～第 N 名"里的位置。
 * 专业为空不成组（与 `zongceRank.js` 同一口径）；班级不设这道门槛。
 *
 * @param {any[]} students 全体学生
 * @param {any} values buildValueMap 的结果
 * @param {'score'|'zongce'} domain 只用来区分两张表，互不覆盖
 */
export function buildRankMap(students, values, domain = 'score') {
  const map = new Map()
  const list = students || []
  for (const scope of ['class', 'major']) {
    // 分组时保持 students 表内顺序：同分并列的名次取决于稳定排序
    const groups = new Map()
    for (const s of list) {
      const g = groupKeyOf(s, scope)
      if (scope === 'major' && !g) continue
      if (!groups.has(g)) groups.set(g, [])
      groups.get(g).push(s.name)
    }
    for (const [group, names] of groups) {
      const scored = names.map((/** @type {any} */ n) => ({ n, v: values.get(n) }))
      // 名次由 rankWithTies 统一分配（同分并列、后续跳号）—— 见 utils/rankAssign.js
      for (const [n, rank] of rankWithTies(scored)) {
        const key = `${domain}|${scope}|${group}|${n}`
        if (!map.has(key)) map.set(key, rank)
      }
    }
  }
  return map
}

/** 查名次；查不到（这个人这一组没有可比的取值）返回 null
 * @param {any} map
 * @param {any} stu
 * @param {any} scope
 */
export function rankOf(map, stu, scope, domain = 'score') {
  if (!stu || !stu.name) return null
  const group = groupKeyOf(stu, scope)
  if (scope === 'major' && !group) return null
  return map.get(`${domain}|${scope}|${group}|${stu.name}`) ?? null
}

/** 名次的显示文案：查不到显示 `-`，不是"第 0 名"。
 * @param {any} rank
 */
export function rankTextOf(rank) {
  return rank ? `第 ${rank} 名` : '-'
}

/**
 * 老写法：逐人等组现算（按需 filter 名单 + 对每个人跑一次 valueOf）。
 *
 * 保留它**只**作为对拍的基准 —— 测试拿它与新表逐条比，两边必须永远一致。
 * 生产代码不要再用：它就是本文件顶部说的那笔开销。
 * @param {any[]} students
 * @param {any} valueOf
 * @param {any} stu
 * @param {any} scope
 */
export function rankByScan(students, valueOf, stu, scope) {
  if (!stu || !stu.name) return null
  const group = groupKeyOf(stu, scope)
  if (scope === 'major' && !group) return null
  const peers = (students || [])
    .filter(p => groupKeyOf(p, scope) === group && (scope !== 'major' || group))
    .map(p => p.name)
  // 与 buildRankMap 同一个分配器：两边的"同分怎么排"必须是同一条规则
  return rankWithTies(peers.map(n => ({ n, v: valueOf(n) }))).get(stu.name) ?? null
}
