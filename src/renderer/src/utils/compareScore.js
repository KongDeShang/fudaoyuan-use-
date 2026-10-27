/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 2.5 学生横向对比 —— 纯函数，可单测。
 *
 * 一个学生一行，列 = 学业（加权平均分 / GPA / 班级·专业排名）、综测（平均分 /
 * 班级·专业排名）、考勤异常次数、谈话次数、荣誉数、学业预警等级、心理状态、
 * 重点关注。所有数字与档案页/成绩页同源（复用 scoreStats / studentRank /
 * scoreIndex / attendanceFields / psych），口径一致才可比较。
 *
 * 排名用的是 studentRank 的总排名表：按"全部学生"建表后查表 —— 对比的是
 * 学生在其**全班 / 全专业**里的真实名次，不是"这几位被选中的学生里谁高"。
 */

import { computeScoreStats } from './scoreStats'
import { buildCreditResolvers } from './creditResolver'
import { buildScoreIndex, buildZongceIndex, scoreRecsOf } from './scoreIndex'
import { scoreAvgOf, zongceAvgOf, buildValueMap, buildRankMap, rankOf } from './studentRank'
import { attType, isAbsent } from './attendanceFields'
import { isPsychCrisis, isPsychWatch } from './psych'

/** 记录与学生匹配：优先 studentId，退回 studentName（全项目既有约定）。 */
const matches = (/** @type {any} */ rec, /** @type {any} */ stu) => rec && (rec.studentId === stu.id || rec.studentName === stu.name)

/**
 * @param {any} list
 * @param {any} stu
 */
function countMatches(list, stu) {
  let n = 0
  for (const r of list || []) if (matches(r, stu)) n++
  return n
}

/** 带谓词过滤的计数：只数"匹配该生 且 满足条件"的记录（如考勤异常）。
 * @param {any} list
 * @param {any} stu
 * @param {any} pred
 */
function countMatchesBy(list, stu, pred) {
  let n = 0
  for (const r of list || []) if (pred(r) && matches(r, stu)) n++
  return n
}

/**
 * 表格列定义（供视图渲染与导出；kind 决定"最优值"的语义与高亮方向）。
 */
export const COMPARE_COLUMNS = [
  { key: 'weightedAvg', label: '加权平均分', kind: 'num', better: 'high', fmt: (/** @type {any} */ v) => v == null ? '-' : Number(v).toFixed(2) },
  { key: 'gpa', label: 'GPA', kind: 'num', better: 'high', fmt: (/** @type {any} */ v) => v == null ? '-' : Number(v).toFixed(2) },
  { key: 'classRankScore', label: '学业·班级排名', kind: 'rank', fmt: (/** @type {any} */ v) => v ? `第 ${v} 名` : '-' },
  { key: 'majorRankScore', label: '学业·专业排名', kind: 'rank', fmt: (/** @type {any} */ v) => v ? `第 ${v} 名` : '-' },
  { key: 'zongceAvg', label: '综测平均分', kind: 'num', better: 'high', fmt: (/** @type {any} */ v) => v == null ? '-' : Number(v).toFixed(2) },
  { key: 'classRankZongce', label: '综测·班级排名', kind: 'rank', fmt: (/** @type {any} */ v) => v ? `第 ${v} 名` : '-' },
  { key: 'majorRankZongce', label: '综测·专业排名', kind: 'rank', fmt: (/** @type {any} */ v) => v ? `第 ${v} 名` : '-' },
  { key: 'absentCount', label: '考勤异常', kind: 'num', better: 'low', fmt: (/** @type {any} */ v) => `${v} 次` },
  { key: 'talkCount', label: '谈话次数', kind: 'num', better: 'high', fmt: (/** @type {any} */ v) => `${v} 次` },
  { key: 'honorCount', label: '荣誉数', kind: 'num', better: 'high', fmt: (/** @type {any} */ v) => `${v} 项` }
]

/**
 * 生成对比行。传入的集合来自 appStore（students/scores/zongce/attendance/talks/
 * honor/warnhelp/focus/psych）。students 的顺序即输出的顺序。
 */
/** @param {any} input */
export function buildCompareRows({
  students, scores, zongce, attendance, talks, honor, warnhelp, focus, psych,
  courses = [], timetable = [], settings = /** @type {any} */ ({}), classOf = null
}) {
  const stus = /** @type {any[]} */ (students || [])
  const creditOptions = buildCreditResolvers({
    courses,
    timetable,
    classOf: classOf || ((/** @type {any} */ name) => (stus.find((/** @type {any} */ s) => s.name === name) || {}).class || ''),
    fallbackTerm: settings.semesterLabel || ''
  })
  const scoreIndex = buildScoreIndex(scores || [])
  const zongceIndex = buildZongceIndex(zongce || [])
  const scoreValues = buildValueMap(stus, scoreIndex, 'score', creditOptions)
  const zongceValues = buildValueMap(stus, zongceIndex, 'zongce')
  const scoreRanks = buildRankMap(stus, scoreValues, 'score')
  const zongceRanks = buildRankMap(stus, zongceValues, 'zongce')

  return stus.map(stu => {
    const recs = scoreRecsOf(scoreIndex, stu.name)
    const gpa = recs.length ? computeScoreStats(recs, /** @type {any} */ (creditOptions)).gpa : null

    // 学业预警：取该生最后一条记录（录入序即最新），等级读 level/levelLabel
    const warnList = (warnhelp || []).filter((/** @type {any} */ w) => matches(w, stu))
    const latestWarn = warnList[warnList.length - 1] || null
    const warnLevel = latestWarn
      ? (latestWarn.level || latestWarn.levelLabel || '有预警')
      : ''

    // 心理：有任意一条未缓解的危机/关注记录即算（与预警雷达同一口径）
    const psychRecs = (psych || []).filter((/** @type {any} */ p) => matches(p, stu))
    const crisis = psychRecs.some((/** @type {any} */ p) => isPsychCrisis(p))
    const watch = !crisis && psychRecs.some((/** @type {any} */ p) => isPsychWatch(p))

    return {
      id: stu.id,
      name: stu.name,
      gender: stu.gender || '',
      className: stu.class || '未分班',
      major: stu.major || '',
      weightedAvg: scoreAvgOf(scoreIndex, stu.name, creditOptions),
      gpa,
      classRankScore: rankOf(scoreRanks, stu, 'class'),
      majorRankScore: rankOf(scoreRanks, stu, 'major'),
      zongceAvg: zongceAvgOf(zongceIndex, stu.name),
      classRankZongce: rankOf(zongceRanks, stu, 'class', 'zongce'),
      majorRankZongce: rankOf(zongceRanks, stu, 'major', 'zongce'),
      // 考勤异常 = 缺勤 + 迟到（请假是正常申请，不计入异常）
      absentCount: countMatchesBy(attendance, stu, (/** @type {any} */ r) => isAbsent(r) || attType(r) === '迟到'),
      talkCount: countMatches(talks, stu),
      honorCount: countMatches(honor, stu),
      warnLevel,
      crisis,
      watch,
      focusFlag: (focus || []).some((/** @type {any} */ f) => matches(f, stu))
    }
  })
}
