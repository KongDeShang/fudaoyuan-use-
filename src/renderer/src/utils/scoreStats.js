/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 成绩统计。
 *
 * 单独抽成纯函数是因为原来的统计写法有个必现的坑：
 *
 *     list.reduce((acc, s) => acc + (s.score || 0), 0)
 *
 * `acc` 初值是**数字** 0，而 `s.score` 是**字符串**（演示数据 `demo.js` 里就是
 * `score: String(randInt(45, 98))`，导入的表格也一律是字符串）。JS 的 `+` 遇到
 * 字符串就退化成拼接 —— 50 条成绩拼成一个 101 位的数字串，除以条数时 `Number()`
 * 吃掉前导零，页面上的「平均分」变成 `1.8757539374976916e+98`。首屏就能看见。
 *
 * 修法不是原地塞一个 `Number()`，而是把「先转数字」这件事收进一个地方，
 * 让及格率、优秀率、不及格科目这些派生口径共用同一套转换 —— 它们目前
 * 靠除法自动转数字侥幸是对的，但同一条数据用两套隐式规则迟早会分叉。
 */
import { matchTerm, termRank } from './term'
import { normalizeCourseName } from './courseModel'

/**
 * 把可能是字符串的分数转成数字。
 * 空值、非数字一律返回 NaN，由调用方决定怎么处理。
 */
/** @param {any} value */
export function toNum(value) {
  if (typeof value === 'number') return value
  if (value === null || value === undefined || value === '') return NaN
  return parseFloat(value)
}

/**
 * 这条记录自己写了满分吗（且是个正数）。
 *
 * 单独暴露是因为"没填满分"与"满分就是 100"在计算结果上一样、在**结论文案**
 * 上必须分开说 —— 见 ai/answerBuilders.js 的「其中 N 条未填满分，按 100 分制计」。
 */
/** @param {any} record */
export function hasFullScore(record) {
  const full = toNum(record?.fullScore ?? record?.full_score)
  return Number.isFinite(full) && full > 0
}

/**
 * 取记录的满分，缺省按 100。
 */
/** @param {any} record */
function fullScoreOf(record) {
  return hasFullScore(record) ? toNum(record.fullScore ?? record.full_score) : 100
}

/**
 * 一条成绩占的学分。缺省按 1 —— 学分只用于加权，缺了当 1 比当 0 安全：
 * 当 0 会把这条成绩整个从加权平均里踢出去（分母也少一份），页面变成"—"，
 * 用户看到的是"这科没算"，而它其实有分数。
 */
/** @param {any} record */
export function creditOf(record) {
  const c = toNum(record?.credit)
  return Number.isFinite(c) && c > 0 ? c : 1
}

/** 成绩自带的有效学分；没有/非法时返回 null（用于区分“真的没填”和“按 1 兜底”）。 */
/** @param {any} record */
function ownCreditOf(record) {
  const c = toNum(record?.credit)
  return Number.isFinite(c) && c > 0 ? c : null
}

/**
 * 成绩学分：自带 > resolver（课表） > 1。
 * @param {Object} record
 * @param {(record:Object)=>number|null} [creditResolver]
 * @param {(record:Object)=>number|null} [courseCreditResolver]
 */
function resolvedCreditOf(record, creditResolver, courseCreditResolver) {
  // 课程主数据优先。旧成绩自己带的那份 credit 可能来自导入/课表，一旦绑定
  // 课程就必须让位，否则"改一次课程学分、全站生效"做不到。
  const fromCourse = typeof courseCreditResolver === 'function' ? toNum(courseCreditResolver(record)) : NaN
  if (Number.isFinite(fromCourse) && fromCourse > 0) return fromCourse
  const own = ownCreditOf(record)
  if (own !== null) return own
  const fromTimetable = typeof creditResolver === 'function' ? toNum(creditResolver(record)) : NaN
  return Number.isFinite(fromTimetable) && fromTimetable > 0 ? fromTimetable : 1
}

/**
 * 及格线：得分率 60%。
 *
 * **一处定义，多处引用**（成绩统计、告警规则、成绩页的科目状态）。
 * 以前这个 0.6 在三处各写了一遍，而成绩页那一处判的还不是分数，
 * 是 `status === '已通过'` —— 手录的成绩从来没有 status，于是 95 分也显示「不及格」。
 */
export const PASS_RATIO = 0.6

/**
 * 这条成绩算不算及格（得分率 ≥ 60%）。
 * 分数或满分不可用时返回 null —— 让调用方自己决定"没有成绩"怎么显示，
 * 不要在这里猜成不及格。
 */
/** @param {any} record */
export function isPassing(record) {
  const score = toNum(record?.score)
  if (!Number.isFinite(score)) return null
  return score / fullScoreOf(record) >= PASS_RATIO
}

/** 一组成绩的得分率，分数不可用时返回 NaN。 */
/** @param {any} record */
export function scoreRatio(record) {
  const score = toNum(record?.score)
  return score / fullScoreOf(record)
}

/**
 * 优秀线：得分率 85%。
 *
 * 与 PASS_RATIO 同理 —— 这个 0.85 原来在 `Scores.vue`（按绝对分判）和
 * `ai/answerBuilders.js`（按得分率判）各写了一遍，满分不是 100 的考试两边给出不同的优秀率。
 */
export const EXCELLENT_RATIO = 0.85

/**
 * 这条成绩算不算优秀（得分率 ≥ 85%）。分数不可用时返回 null，理由同 isPassing。
 */
/** @param {any} record */
export function isExcellent(record) {
  const score = toNum(record?.score)
  if (!Number.isFinite(score)) return null
  return score / fullScoreOf(record) >= EXCELLENT_RATIO
}

/**
 * 一组成绩的及格 / 优秀聚合 —— **唯一的一处**。
 *
 * 为什么要有这个函数：成绩页的「学业统计」和 AI 助手的「成绩分布」各自
 * `filter(...).length / recs.length` 算了一遍，而两边的及格线一个是绝对分
 * ≥ 60、一个是得分率 ≥ 0.6，分母也不一样（一边把没填分数的算 0 分参与，
 * 一边整条剔除）。同一份数据在两个页面上给出两个及格率，用户一对就蒙了。
 *
 * 现在两处都读这里。口径：**只有有分数的记录参与**，及格按 `isRecordPassed`
 * （记录自带 `status` 时以 status 为准，没有 status 才按得分率 PASS_RATIO）、
 * 优秀按 EXCELLENT_RATIO（得分率）。没填分数的条数单独回传，
 * 由调用方在界面上写明「另有 N 条未出成绩未计入」，而不是静默吞掉。
 *
 * ⚠️ 及格这一格**必须**走 `isRecordPassed` 而不是 `isPassing`（审计 M23）。
 * 原先用的是纯得分率，于是教务系统导出的成绩单里 `status: '已通过'` 而卷面 50 分
 * 的记录（补考通过、或教务特殊判定）会在**及格率**里被算成不及格，
 * 而同一页的"不及格科目"走 `isRecordPassed` 把它算成通过 ——
 * 正是上面那段话抱怨的"上下相邻两个格子自相矛盾"，只是换了一对格子而已。
 *
 * ⚠️ 类型字面量里**不能夹中文说明** —— TS 解析不出来，只会退回其中一部分
 * （这里曾经因此在调用方被当成只有 `{total}`，取 `.passRate` 就报错）。
 * 说明一律写到 `@returns` 的类型**之后**那几行里。
 *
 * @returns {{total:number, unscored:number, passed:number, excellent:number, failed:number, avgRate:number|null, passRate:number|null, excellentRate:number|null}}
 *   total 是参与计算的记录数（有分数的），unscored 是被排除的条数（没填分数）。
 *   一条有分数的都没有时三个率均为 null（**不是 0** —— 0 会被界面显示成
 *   「及格率 0%」，而事实是"算不出来"）
 */
/** @param {any} list */
export function aggregateRates(list) {
  const all = Array.isArray(list) ? list : []
  const scored = all.filter(r => Number.isFinite(toNum(r?.score)))
  const unscored = all.length - scored.length
  if (!scored.length) {
    return {
      total: 0, unscored, passed: 0, excellent: 0, failed: 0,
      avgRate: null, passRate: null, excellentRate: null
    }
  }
  let passed = 0
  let excellent = 0
  let rateSum = 0
  for (const r of scored) {
    // 及格走 isRecordPassed（status 优先，无 status 时按得分率）—— 与成绩页、
    // 不及格科目、成绩筛选同一把尺子，理由见上面的 ⚠️
    if (isRecordPassed(r)) passed++
    // 优秀仍是得分率口径：status 字段没有"优秀"这一档，EXCELLENT_RATIO 是独立的一条线
    if (isExcellent(r) === true) excellent++
    rateSum += scoreRatio(r)
  }
  return {
    total: scored.length,
    unscored,
    passed,
    excellent,
    failed: scored.length - passed,
    avgRate: rateSum / scored.length * 100,
    passRate: Math.round(passed / scored.length * 100),
    excellentRate: Math.round(excellent / scored.length * 100)
  }
}

/**
 * 一条成绩记录算不算"通过"。
 *
 * 优先信记录自己写明的 `status`（从教务系统导的成绩单带这一列，补考/重修
 * 也会在备注里写清）；没有 `status` 的记录 —— 手录的成绩、演示数据，
 * 都是这一类 —— 才退回按得分率判。
 *
 * 这正是「95 分显示不及格」的成因：旧代码在科目状态那一支上直接判
 * `status === '已通过'`，而手录成绩根本没有这个字段，于是无论考多少分
 * 都落到"不及格"。判定收在这里，成绩页与统计共用一套。
 */
/** @param {any} record */
export function isRecordPassed(record) {
  if (record?.status) return record.status === '已通过'
  return isPassing(record) === true
}

/**
 * 一条成绩记录算不算"**确定**没通过"。
 *
 * 与 `isRecordPassed` 互补，但**不是**它的取反 —— 这是这个函数存在的全部理由：
 *   · 有分数的记录：`isPassing` 给 true/false，取反就是"挂科"；
 *   · **没有分数的记录**：`isPassing` 返回 `null`（"不知道"），而 `isRecordPassed`
 *     把 `null` 折成了 `false`。于是 `!isRecordPassed(x)` 会把"还没有成绩"**算成
 *     不及格** —— 一门刚考完还没录入的课，先在"不及格门次"里占掉一格。
 * "不知道"既不是及格也不是不及格，两边都不该算。
 *
 * 用它的地方：工作总结的"不及格门次"、成绩筛选里的"不及格"。
 *
 * @returns {boolean} 只有**确定**没通过才为 true
 */
/** @param {any} record */
export function isRecordFailed(record) {
  if (record?.status) return record.status !== '已通过'
  return isPassing(record) === false
}

/**
 * 绩点换算（学校制度：百分制 11 档；满分 4.0）。
 */
/** @param {any} score */
export function scoreToGpa(score) {
  const s = toNum(score)
  if (!Number.isFinite(s)) return 0
  if (s >= 95) return 4.0
  if (s >= 90) return 3.7
  if (s >= 85) return 3.3
  if (s >= 82) return 3.0
  if (s >= 78) return 2.7
  if (s >= 75) return 2.3
  if (s >= 72) return 2.0
  if (s >= 68) return 1.7
  if (s >= 66) return 1.5
  if (s >= 64) return 1.0
  if (s >= 60) return 0
  return 0
}

/* ─────────────────── 考试的先后次序 / 「哪一条更新」 ─────────────────── */

/**
 * 学期序号（越大学期越晚）；examName 里认不出学期时返回 null。
 *
 * 原先这里有一份私有的 `SEMESTER_RE` —— 与 `scoreBoard.js` 抠下拉时用的那份
 * 是同一条正则的两个副本（还有成绩页筛选用过第三份）。正则本身不复杂，但
 * "哪个学期的写法算数"这种事一旦有两份，就会出现"下拉里有、排序认不出"。
 * 现在统一走 `utils/term.js` 的 `matchTerm` / `termRank`。
 */
/** @param {any} examName */
function semesterOrder(examName) {
  const rank = termRank(matchTerm(examName))
  return rank < 0 ? null : rank
}

/** 同一学期内的轮次：首考 0 ＜ 补考 1 ＜ 重修 2。 */
/** @param {any} examName */
function examTypeOrder(examName) {
  const s = String(examName ?? '')
  if (s.includes('补考')) return 1
  if (s.includes('重修')) return 2
  return 0
}

/**
 * 考试的先后次序（学期 × 10 + 轮次）。
 *
 * **一处定义，多处引用**：成绩页的时间线排序、档案页与统计的「取最新成绩」
 * 都读它。原来这段（含 9999 兜底）是 Scores.vue 里的一份私有实现，
 * 而「取最新」那边另写了一份 —— 两份排法稍有出入，同一个学生就有了两个平均分。
 *
 * 认不出学期时排到所有真实学期之后（`9999 × 2 × 10 + 轮次`），
 * 这是成绩页排序一直以来的语义，保持不变。
 */
/** @param {any} examName */
export function examOrder(examName) {
  const sem = semesterOrder(examName)
  const type = examTypeOrder(examName)
  return sem === null ? 9999 * 2 * 10 + type : sem * 10 + type
}

/** 记录的日期（ISO 字符串，可直接比大小）；没有则空串。 */
/** @param {any} record */
function dateOf(record) {
  const d = record?.date
  return typeof d === 'string' ? d.trim() : ''
}

/**
 * a 比 b 新返回正数，旧返回负数，**分不出**返回 0。
 *
 * 两把尺子：先比日期；日期给不出结论（有一边没写日期）时比考试次序。
 * 都没有学期可认时也比不出 —— 交给调用方按"数组里靠后的算新"兜底。
 */
/**
 * @param {any} a
 * @param {any} b
 */
function compareRecency(a, b) {
  const da = dateOf(a)
  const db = dateOf(b)
  if (da && db && da !== db) return da > db ? 1 : -1
  const oa = semesterOrder(a?.examName) === null ? null : examOrder(a?.examName)
  const ob = semesterOrder(b?.examName) === null ? null : examOrder(b?.examName)
  if (oa !== null && ob !== null && oa !== ob) return oa > ob ? 1 : -1
  return 0
}

/**
 * 同一科目的记录里，**最新那条有分的**。
 *
 * 这里原是「取数组里最后一个有分的」，而唯一调用方（`studentProfile.js`）
 * 传进来的是**按日期倒序**排好的数组 —— 于是"最后一个"正是**最早**那条，
 * 与函数自己写的注释恰好相反。后果：学生补考及格后，档案页的
 * 「加权平均分 / GPA / 及格率 / 不及格科目」仍按不及格那次算。
 *
 * 所以现在**不看数组顺序**，按记录自己的日期与考试次序判谁更新
 * （只有两把尺子都分不出时才退回数组顺序）。入参顺序随便排都不影响结果。
 */
/** @param {any} list */
export function latestOf(list) {
  let best = null
  for (const r of Array.isArray(list) ? list : []) {
    if (!Number.isFinite(toNum(r?.score))) continue
    if (best === null || compareRecency(r, best) >= 0) best = r
  }
  return best
}

/**
 * 计算一组成绩的统计量。
 *
 * **四个数字同源**：平均分、GPA、及格率、不及格科目全部在"每科最新已出成绩"
 * 这一份样本上算。以前平均分/GPA 按每科最新算（只是取成了最早那条），
 * 及格率与不及格科目却按**全部记录**算 —— 于是一个补考及格的学生，档案页会
 * 同时显示「加权平均分 及格后的分」和「及格率 50%、不及格 1 科」，
 * 上下相邻的两个格子自相矛盾。
 *
 * @param {any[]} list 成绩记录（score / fullScore / credit 可能是字符串）
 * @param {{creditResolver?: (record:Object)=>number|null, courseCreditResolver?: (record:Object)=>number|null}} [options]
 * @returns {{
 *   count: number, sum: number, avg: number|null,
 *   passRate: number, gpa: number|null,
 *   failingCount: number, failingSubjects: string
 * }}
 */
export function computeScoreStats(list, { creditResolver, courseCreditResolver } = {}) {
  const records = Array.isArray(list) ? list : []

  // 按科目分组（同一科目可能有首考/补考/重修多条记录）
  const bySubject = new Map()
  records.forEach(r => {
    // 已绑定课程的记录按 courseId 聚合：同一门课在导入表里可能写成
    // 「高等数学（一）」和「高等数学(一)」，不能因为显示名不同被当成两科。
    const key = r.courseId
      ? `course:${r.courseId}`
      : (normalizeCourseName(r.subject || r.course) || '未知')
    if (!bySubject.has(key)) bySubject.set(key, [])
    bySubject.get(key).push(r)
  })

  const latest = [...bySubject.values()].map(latestOf).filter(Boolean)

  // 加权平均成绩 = Σ(最新成绩×学分)/Σ学分
  // 平均学分绩点 = Σ(绩点×学分)/Σ学分
  let sum = 0
  let credits = 0
  let gpaSum = 0
  let failingCount = 0
  const failingSubjects = []
  for (const r of latest) {
    const credit = resolvedCreditOf(r, creditResolver, courseCreditResolver)
    sum += toNum(r.score) * credit
    credits += credit
    gpaSum += scoreToGpa(r.score) * credit
    // 有分才能判及格：latestOf 已经保证了这点
    if (scoreRatio(r) < PASS_RATIO) {
      failingCount++
      failingSubjects.push(r.subject || r.course || '未知')
    }
  }

  return {
    count: latest.length,
    sum,
    avg: credits ? sum / credits : null,
    passRate: latest.length ? Math.round((latest.length - failingCount) / latest.length * 100) : 0,
    gpa: credits ? Math.round(gpaSum / credits * 1000) / 1000 : null,
    failingCount,
    failingSubjects: failingSubjects.join('、')
  }
}

/**
 * 一组成绩记录的「群体加权均分」—— 一班 / 一专业 / 筛后一批的均分。
 * 口径 = 成绩页 `academicAvg` = 档案抽屉 = AI 输出形态的 `加权平均分`，四处同一个数。
 *
 * ⚠️ 别把多学生的记录**整组**丢进 `computeScoreStats`：那个函数是**给一个学生**
 * 用的，它只按科目分组取最新，跨学生的同一科目会被并成一条 —— 一班两人都考
 * 高等数学，只剩日期靠后的那一份，算出来的"班级均分"其实是某个学生的成绩。
 *
 * 正确做法是两步：
 *   ① 每个学生先各算各的学分加权均分（每人内部仍按"每科最新一次已出成绩"加权）；
 *   ② 再对这些人均分取**简单平均**（不再按学分加权，与页面逐字一致）。
 *
 * 落单的记录（没有 studentName）自成一堆，与页面"直接忽略"的做法略有出入 ——
 * 现实中 useCrud 写出来的成绩一定有 studentName，这条不会生效。
 *
 * @param {any[]} list 成绩记录（可含多个学生）
 * @param {{creditResolver?: (record:Object)=>number|null}} [options]
 * @returns {number|null} 保留一位小数；一个有效学生都没有时返回 null
 */
export function avgOfStudents(list, options = {}) {
  const groups = new Map()
  for (const r of (Array.isArray(list) ? list : [])) {
    const key = r?.studentName || r?.name || null
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(r)
  }
  const avgs = []
  for (const items of groups.values()) {
    const v = computeScoreStats(items, options).avg
    if (v !== null) avgs.push(v)
  }
  if (!avgs.length) return null
  return Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 10) / 10
}
