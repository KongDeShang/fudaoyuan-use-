/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 综测名次表。
 *
 * 这段逻辑原来长在 `StudentProfileDrawer.vue` 的模板里：一个
 * `zongceRankOf(stu, term, scope)` 被**每行调用 4 次**（v-if 与插值各一次，
 * 班级与专业各一组）。每次调用都重建同班名单，再对每个同学
 * `store.zongce.find(...)` 全表找一遍 —— 一行就是 4 × 全班人数 × 全表条数，
 * 一个学生有多行综测就再乘一遍，且任何响应式更新都会重算。
 *
 * 抽出来做两件事，缺一不可：
 *   · 先按「学期 × 分组」一次算完整张表，模板那边退化成查表；
 *   · 顺带把这套算法从 .vue 里挪进可以单测的地方。
 *     名次是最不该悄悄变的东西（"平均分 78 却排全班倒数"这种自相矛盾的组合
 *     用户一眼就看得见），而它埋在组件模板里的那些年，是没法被验证的
 *     —— 这里用 tests/zongceRank.test.js 与"逐人全表扫"的老写法逐条对拍。
 */
import { zongceRecsOf } from './scoreIndex'
import { toNum } from './scoreStats'
import { rankWithTies } from './rankAssign'

/**
 * 分组口径：班级用 class，专业用 major（和专业空了就不成组）
 * @param {any} stu
 * @param {any} scope
 */
export function groupKeyOf(stu, scope) {
  return scope === 'major' ? stu?.major : stu?.class
}

/**
 * 建名次表：`分组|学期|组名|姓名` → 名次（从 1 开始）。
 *
 * @param {any[]} students 全体学生（顺序必须与页面上的 `store.students` 一致）
 * @param {any[]} zongce   综测记录
 * @param {Map<string, any>} index 综测姓名索引（buildZongceIndex 的结果）
 */
export function buildZongceRankMap(students, zongce, index) {
  const map = new Map()
  const list = students || []
  const terms = [...new Set((zongce || []).map(z => z.term).filter(Boolean))]
  if (!terms.length || !list.length) return map

  for (const scope of ['class', 'major']) {
    // 分组时保持 students 的表内顺序：同分并列的名次取决于稳定排序，
    // 顺序一变，"同分谁在前"就跟着变。
    const groups = new Map()
    for (const p of list) {
      const g = groupKeyOf(p, scope)
      // 专业分组必须有专业才成组（原写法是 `p.major === stu.major && p.major`，
      // 专业为空时一个人都匹配不上）；班级分组不设这道门槛，与原写法一致。
      if (scope === 'major' && !g) continue
      if (!groups.has(g)) groups.set(g, [])
      groups.get(g).push(p.name)
    }
    for (const [group, names] of groups) {
      for (const term of terms) {
        const scored = []
        for (const n of names) {
          const rec = zongceRecsOf(index, n, term)[0]
          if (!rec) continue
          /**
           * ⚠️ 总分读不出来的记录**不进这张表**（审计 M5）。
           * 原先写的是 `parseFloat(rec.total) || 0`：一条空串/`'待定'` 会被当成
           * **0 分**参与排名，把该生按"最后一名"排进去，还占掉一个名次。
           * 0 分在综测里是一个真实且很差的分数，"没有数据"不该冒充它。
           */
          const v = toNum(rec.total)
          if (!Number.isFinite(v)) continue
          scored.push({ n, v })
        }
        // 名次由 rankWithTies 统一分配（同分并列、后续跳号）—— 见 utils/rankAssign.js
        for (const [n, rank] of rankWithTies(scored)) {
          // 同名同学取靠前的那个名次（原实现是 findIndex，同样是取第一个）
          const key = `${scope}|${term}|${group}|${n}`
          if (!map.has(key)) map.set(key, rank)
        }
      }
    }
  }
  return map
}

/**
 * 查名次；查不到（这个人这学期没有综测记录）返回 null
 * @param {Map<string, number>} map
 * @param {any} stu
 * @param {any} term
 * @param {any} scope
 */
export function rankOf(map, stu, term, scope) {
  if (!stu || !term) return null
  const group = groupKeyOf(stu, scope)
  if (scope === 'major' && !group) return null
  return map.get(`${scope}|${term}|${group}|${stu.name}`) ?? null
}

/**
 * 老写法：按需现算一个人的名次（逐人全表扫）。
 *
 * 保留它**只**作为对拍的基准 —— 测试拿它和新表逐条比，两边必须永远一致。
 * 生产代码不要再用：它就是本文件顶部说的那笔开销。
 *
 * @param {any[]} students
 * @param {any[]} zongce
 * @param {any} stu
 * @param {any} term
 * @param {any} scope
 */
export function rankByScan(students, zongce, stu, term, scope) {
  if (!stu || !term) return null
  const group = groupKeyOf(stu, scope)
  if (scope === 'major' && !group) return null
  const peers = (students || []).filter(p => groupKeyOf(p, scope) === group && (scope !== 'major' || group))
  const totals = /** @type {Array<{n: string, v: number}>} */ (peers
    .map(p => {
      const rec = (zongce || []).find(z => z.studentName === p.name && z.term === term)
      if (!rec) return null
      // 与 buildZongceRankMap 同一条规矩：读不出来的总分不进排名（不是 0 分）
      const v = toNum(rec.total)
      return Number.isFinite(v) ? { n: String(p.name), v } : null
    })
    .filter(Boolean))
  // 与 buildZongceRankMap 同一个分配器：两边的"同分怎么排"必须是同一条规则
  return rankWithTies(totals).get(stu.name) ?? null
}
