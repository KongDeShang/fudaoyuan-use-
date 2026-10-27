/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 成绩类记录的按姓名索引（C2）。
 *
 * 病根：`Scores.vue:scoreRecs()` 每被调用一次就把**整张成绩表**过滤一遍。
 * 而它的调用点是"每个学生 × 每个班 × 每种统计"——一个班卡片里，每个学生要
 * 走「不及格人次 + 学分加权均分」两次，班级统计再走两次。演示数据 5000 条成绩、
 * 几百个学生时，一次 computed 就是几百万次比较，且每次筛选条件变化都重算。
 *
 * 索引把"按姓名找"从 O(全表) 降到 O(1)，剩下的按学期过滤只在**这个人自己的**
 * 十几条上做。
 *
 * 语义必须与原来的 `scores.filter(r => r.studentName === name)` 逐条一致：
 *   · 同一姓名下的**顺序保持原表顺序**（调用方有 `[...sorted].reverse()` 之类的
 *     取"最新"逻辑，顺序一动结果就变）；
 *   · 姓名为空的记录**不建索引**——原筛选条件是 `studentName === name`，
 *     而 name 恒为非空字符串，空名记录永远匹配不上。
 */
import { termOf } from './term'

/**
 * 通用的"按某个姓名字段分组"索引。
 *
 * 抽成通用版是因为**同一个 bug 在这张表上修过、在另一张表上原样留着**：
 * 学业成绩这边接了索引，综测成绩那边（Scores.vue 的 zongceAvgTotal /
 * zongceLatestGrade / zongceTotalFor / zongceGradeOf，以及学生档案抽屉的
 * zongceAvgOf / zongceRankOf）仍然是逐个学生全表 filter/find ——
 * 一圈综测卡片 = 学生数 × 全表。同样的索引逻辑再抄第二份，就会走上
 * "改一份、漏一份"的老路，所以这里只留一份，两张表共用。
 */
export function buildNameIndex(/** @type {any} */ rows, key = 'studentName') {
  const byName = new Map()
  for (const r of rows || []) {
    const name = r && r[key]
    if (!name) continue
    const list = byName.get(name)
    if (list) list.push(r)
    else byName.set(name, [r])
  }
  return byName
}

/** 取某人的记录（没有则空数组；返回的是索引内部那个数组，调用方不要改它） */
export function recsOf(/** @type {any} */ index, /** @type {any} */ name) {
  return index.get(name) || []
}

/** 学业成绩索引：按 studentName 分组 */
export function buildScoreIndex(/** @type {any} */ scores) {
  return buildNameIndex(scores, 'studentName')
}

/** 综测成绩索引：姓名键同为 studentName */
export function buildZongceIndex(/** @type {any} */ zongce) {
  return buildNameIndex(zongce, 'studentName')
}

/**
 * 取某人的成绩记录，可再按学期限定。
 *
 * sem 仍是**子串匹配**，且仍然认 `examName` 里那段子串 —— 学期的筛选项来自
 * `buildSemesterList`，而调用方（以及历史测试）还会传「第二学期」这种片段，
 * 改成精确相等会让它们突然筛不出东西。**注意口径不能与 `zongceRecsOf` 顺手统一**：
 * 综测那边一直是精确相等、且 `term` 就是学期本名，两者差异见下面那段注释。
 *
 * 补的一路是 `termOf('scores', r)`：老成绩的学期藏在 examName 里，但**新记录**
 * 学期可能来自 `term` 字段或按考试日期推断 —— 只比 examName 的话，这些记录在
 * 学期下拉里选得到、筛出来却是空的（下拉由 termOf 生成，筛选只看 examName，
 * 两套口径对不上时页面上没有任何报错，只是数字变少）。
 */
export function scoreRecsOf(/** @type {any} */ index, /** @type {any} */ name, /** @type {any} */ sem = null) {
  const list = recsOf(index, name)
  if (!sem) return list
  return list.filter((/** @type {any} */ r) => (r.examName || '').includes(sem) || termOf('scores', r).includes(sem))
}

/**
 * 取某人的综测记录，可再按学期限定。
 *
 * term 这里是**精确相等**，与原来那几处 `z.term === term` 一致。
 * 与 scoreRecsOf 的差异不是随手写的：综测的 `term` 就是学期本名
 * （`2024-2025学年第一学期`），页面上的学期下拉用的也是它；而学业成绩那边
 * 抠出来的 sem 只是 examName 的一个**片段**。原写法一边 `===`、一边 `includes`，
 * 索引化必须各自保持原样 —— 顺手统一会让某一边突然筛不出东西。
 */
export function zongceRecsOf(/** @type {any} */ index, /** @type {any} */ name, /** @type {any} */ term = null) {
  const list = recsOf(index, name)
  if (!term) return list
  return list.filter((/** @type {any} */ z) => z.term === term)
}
