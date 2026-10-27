/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 心理摸排的「期次」口径 —— 按月还是按周，只看一个设置（`settings.psychPeriod`）。
 *
 * 为什么把它收成一处：这个词原先只长在 `views/Psych.vue` 里（`periodOf` /
 * `periodLabel` 两个局部函数，粒度现读设置）。批次 4c 给心理加了
 * 「导出待摸排名单 / 导入回收」，而这两件事都要先回答"这一期是哪一期"：
 * 导出要按本期算名单，导入要按选定的期次圈范围（见 `utils/importScope.js`）。
 * 两处各算一份的下场，是页面上算作本期、导入时算作别期 —— 同一份数据两个答案。
 * 与 `utils/term.js`（学期）是同一个套路：**口径收成一处**。
 *
 * 期的**键**（`periodOf` 的返回值）：
 *   · 按月 → `'2026-10'`
 *   · 按周 → 那一周**周一**的日期 `'2026-10-05'`
 * 键是机器用的那一个（分组、范围、日志），印给人看的走 `periodLabel`：
 * 「2026年10月」「10-05 ~ 10-11」。两者**不混用** —— 范围里存键、显示时转名，
 * 否则"哪一期"会出现两种写法。
 *
 * 老的摸排记录没有"期次"这一栏，它们的期次由**摸排日期**算出来
 * （`periodOf(record.date)`）。这是批次 4 的纪律：加字段靠读时回落，不做数据迁移，
 * 也不另造一个"批次"概念。
 */
import { toDateStr } from './dates'

/** 摸排周期：设置里写 'week' 就是按周，其余（含没设置）都按月 */
/** @param {any} settings */
export function psychGranularity(settings) {
  return settings?.psychPeriod === 'week' ? 'week' : 'month'
}

/** 一条记录的日期落在哪一期。没有日期（或日期不成样子）返回 '' —— 进不了任何一期 */
/** @param {any} date */
export function periodOf(date, granularity = 'month') {
  const d = String(date ?? '').trim()
  if (!d) return ''
  if (granularity === 'month') return d.slice(0, 7)
  const at = new Date(`${d}T00:00:00`)
  if (Number.isNaN(at.getTime())) return ''
  const day = (at.getDay() + 6) % 7          // 周一 = 0
  at.setDate(at.getDate() - day)
  return toDateStr(at)
}

/** 期次的显示名：按月「2026年10月」、按周「10-05 ~ 10-11」；键为空返回 '' */
/** @param {any} key */
export function periodLabel(key, granularity = 'month') {
  const p = String(key ?? '').trim()
  if (!p) return ''
  if (granularity === 'month') {
    const [y, m] = p.split('-')
    return `${y}年${Number(m)}月`
  }
  const end = new Date(`${p}T00:00:00`)
  if (Number.isNaN(end.getTime())) return p
  end.setDate(end.getDate() + 6)
  return `${p.slice(5)} ~ ${toDateStr(end).slice(5)}`
}

/**
 * 这一期的第一天 —— 导出待摸排名单时预填给「摸排日期」那一列。
 * 按月 → 当月 1 日；按周 → 那一周的周一（**就是键本身**）。
 * 认不出的键返回 ''（不编一个日期出来）。
 * @param {any} key
 */
export function periodStartDate(key) {
  const p = String(key ?? '').trim()
  if (/^\d{4}-\d{2}$/.test(p)) return `${p}-01`
  if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return p
  return ''
}

/** 今天这一期（页面上的「本期」、导入时默认选中的那一期） */
/** @param {any} settings */
export function currentPeriod(settings, now = new Date()) {
  return periodOf(toDateStr(now), psychGranularity(settings))
}

/** 今天这一期的显示名（页头那句「本期（2026年10月）」） */
/** @param {any} settings */
export function currentPeriodLabelOf(settings, now = new Date()) {
  return periodLabel(currentPeriod(settings, now), psychGranularity(settings))
}

/**
 * 期次下拉 / 导入范围的候选项（**键**的列表）：本期排最前，其余是"数据里已经
 * 出现过的期次"（从近到远）—— 不列将来的、也不列空期。老记录的期次由日期算，
 * 所以这里传日期进来，不传记录。
 * @param {any} settings
 * @param {any[]} dates
 */
export function periodKeys(settings, dates = [], now = new Date()) {
  const g = psychGranularity(settings)
  const cur = currentPeriod(settings, now)
  const rest = [...new Set((dates || []).map(d => periodOf(d, g)).filter(Boolean))]
    .filter(k => k !== cur)
    .sort((a, b) => String(b).localeCompare(String(a)))
  return [cur, ...rest].filter(Boolean)
}

/**
 * 一条记录算在哪一期 —— 返回**键**（'2026-10'），不是显示名。
 *
 * 给导入范围用。范围里存的、拿来比对的都是键（见 utils/importScope.js 的
 * `scopeMatcher`），显示时才转成名。这里要是返回「2026年10月」，
 * `scopeMatcher` 就会拿显示名去比键 —— 一条老记录都圈不进来，导一次名单，
 * 每个铺过底的学生都凭空多出一条。
 *
 * 口径与页面上显示的**逐字一致**：页面上算作哪一期，这里就按哪一期算。
 * 两者共用 `periodOf` 这一处，不各算各的。
 * @param {any} record
 * @param {any} settings
 */
export function periodKeyOf(record, settings) {
  return periodOf(record?.date, psychGranularity(settings))
}

/**
 * 这一期已经摸排过的学生**姓名**集合 —— 页头的「已摸排 N 人」、
 * 「待摸排 N 人」、待摸排名单三处共用它一份。
 *
 * 按姓名而不是 id，是这一页一直以来的口径（记录里存的是 studentName + studentId，
 * 而班级、档案、覆盖率的算法全走 studentByName）。
 * @param {any} records
 * @param {any} periodKey
 */
export function screenedNamesOf(records, periodKey, granularity = 'month') {
  const set = new Set()
  for (const r of records || []) {
    if (periodOf(r?.date, granularity) === periodKey) set.add(r.studentName)
  }
  return set
}

/**
 * 这一期还没摸排的学生 —— 「导出待摸排名单」导的就是这些人。
 * 按班级排（同班的人挨着，名单发下去正好按班裁开），同班内保持名单原序。
 * @param {any[]} students
 * @param {any} records
 * @param {any} periodKey
 */
export function pendingStudentsOf(students, records, periodKey, granularity = 'month') {
  const done = screenedNamesOf(records, periodKey, granularity)
  return (students || [])
    .filter(s => !done.has(s?.name))
    .sort((a, b) => String(a.class || '').localeCompare(String(b.class || '')))
}
