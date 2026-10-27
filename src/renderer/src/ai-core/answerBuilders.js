/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 确定性层的各域统计函数
 *
 * 每个意图的 builder：从 store 算出该域的数字与要点行。
  它们只依赖筛过的行与 opts，彼此不互相调用（组合在 answer.js 的意图表里做）。
 *
 * 本文件是第 5 批从 ai/answer.js（原 1575 行）拆出来的：**没有改一行逻辑**，
 * 只是把一组内聚的函数搬到一个能单独读、单独测的地方。对外接口不变 ——
 * 原先从 './ai/answer' 能拿到的东西，answer.js 仍然原样 re-export。
 */

import { DOMAINS } from '../utils/ai/entities'
import { toDateStr } from '../utils/dates'
import { dayLabel } from '../utils/schedule'
// 档位判定只保留"答不了出口"需要的部分（tierGapKind/tierGapRemedy）。
// 2026-10-20：对话回答不再出现"升级模型/升级档位"话术，档位名、模型档位名、
// 升级目标推导（modelUpgradeSentence 等）已随 tierGapLines 净化一并移除。
import { TIER_IDS } from '../features/featureFlags'
import { modelTierIndex, maxModelTierFor } from '../features/tierService'
import { isTaskOverdue, taskOverview } from '../utils/taskStats'
// 工作总结的八维聚合（考勤/谈话/预警/班会/心理/资助/宿舍/成绩）—— 与首页
// 「工作总结」面板、导出的 Word 是同一份实现，不能另算一套（审查 D5）
import { collectWorkData } from '../utils/workSummary'
import { scanAlerts } from './alertRules'
import { getAlertContexts } from '../utils/alertContext'
import { STUDENT_COLLECTIONS } from '../utils/studentDataHealth'
import { RECORD_EDITOR_FIELDS } from '../utils/recordEditorFields'
import { toNum, isPassing, hasFullScore, aggregateRates, avgOfStudents } from '../utils/scoreStats'
import { buildCreditResolvers } from '../utils/creditResolver'
import { employmentStats } from '../utils/graduateStats'
import { DEFAULT_QUICK_ASKS } from '../utils/ai/pageContext'
// 心理口径（高危/危机）：首页 KPI、学生档案、AI 页共用一套，见 utils/psych.js
import { isPsychCrisis, isPsychWatch } from '../utils/psych'
import {
  describeFilters, rowMatches, classTokens, inRange,
  extractGender, extractStudentFilters, studentMatches
} from '../utils/ai/queryFilters'
import {
  resolveTimetableContext, dayLessons, courseLessons, courseFromQuestion,
  courseCredits, formatLesson
} from '../utils/timetableQuery'
// 形态（排名/分组/趋势/对比）的渲染：每个 build 函数末尾用一行 withShape 换掉概览
import { withShape } from '../utils/ai/answerShape'
import { resolveStudentMatches } from '../utils/ai/studentQuery'
import { studentProfileRefs, classRefs } from '../utils/ai/studentRefs'
import { normalizeCourseName } from '../utils/courseModel'
import { buildCourseWorkspace, buildCourseRows, buildCourseDetail } from '../utils/courseIndex'
import { extractStudentName } from '../utils/ai/studentQuery'

// ── 同一次拆分里出去的兄弟模块 ─────────────────────────────
import { nameList, pickSuggest } from '../utils/ai/answerDraft'
import {
  FILTER_SPECS, STATUS_WORDS, activeFiltersFor, filterRows, isFiltered, noMatchDraft
} from '../utils/ai/answerFilters'

/**
 * 小样本提醒：不改数字，只在比例容易误导时补一句。
 *
 * @param {number} count
 * @param {string} [unit]
 * @param {number} [threshold]
 */
export function smallSampleNote(count, unit = '条记录', threshold = 5) {
  const n = Number(count) || 0
  if (n <= 0 || n >= threshold) return ''
  return `这个样本较少（${n} ${unit}），比例波动会比较大，建议先看名单。`
}

/**
 * 套形态 + 给足迹补"换过视角"那句（构建器共用，别抄八遍）。
 *
 * 形态生效时结论行会换成排名/分组/趋势，而足迹里那些数字**仍然为真**
 * （同一批人、同一次筛选）—— 但不能不吭声：否则读者对不上
 * 「结论写的是排名，过程却在说平均」。
 *
 * @param {string} domainKey
 * @param {any[]} rows
 * @param {any} opts
 * @param {Record<string, any>} draft 构建器自己的草稿（lines / refs / narratable / steps…）
 */
function withShapeAndSteps(domainKey, rows, opts, draft) {
  /** @type {any} */
  const shaped = withShape(domainKey, rows, opts, draft)
  if (!shaped || !shaped.shapeMode) return shaped
  const base = Array.isArray(draft.steps) ? draft.steps : []
  return { ...shaped, steps: [...base, { role: 'notice', text: `已按「${shaped.shapeMode}」视角重排这批数据` }] }
}

/**
 * @param {any} store
 * @param {any} opts
 */
export function buildScores(store, opts) {
  const refs = [{ label: '成绩管理', route: '/scores' }]
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '读取成绩记录，先看整体', toolId: 'scores.load' }]
  const all = store.scores || []
  if (!all.length) {
    steps.push({ role: 'observation', text: '成绩表里一条记录都没有', ok: false })
    return { lines: ['暂无成绩数据，请先到「成绩管理」录入成绩'], refs, isEmpty: true, narratable: false, steps }
  }
  steps.push({ role: 'observation', text: `读到 ${all.length} 条成绩记录`, ok: true })
  // 筛条件在**最前面**生效：下面每一句（总条数、得分率、不及格名单）说的都是筛后的这批。
  // 旧行为是"条件抽出来了但不理它"，一句"三班的成绩"答出全年级的数
  const scores = filterRows(all, 'scores', opts)
  if (!scores.length) {
    steps.push({ role: 'observation', text: `按条件筛完一个都不剩（原有 ${all.length} 条）`, ok: false })
    return { ...noMatchDraft('成绩', opts, refs), steps }
  }
  if (isFiltered('scores', opts)) {
    steps.push({ role: 'action', thought: '按班级/科目等条件筛这批记录', toolId: 'scores.filter' })
    steps.push({
      role: 'observation',
      text: `筛出 ${scores.length} 条（筛掉 ${all.length - scores.length} 条）`,
      ok: true
    })
  }
  // 样本 = 有分数的记录。**没填分数**的（「重修中」、缺考）不进分母：
  // 旧写法用 `s.score || 0` 把它们当 0 分算，等于凭空制造不及格。
  const scored = scores.filter((/** @type {any} */ s) => Number.isFinite(toNum(s?.score)))
  if (!scored.length) {
    steps.push({ role: 'observation', text: `${scores.length} 条记录都没有填分数，算不出得分率`, ok: false })
    return {
      lines: [`成绩记录里还没有填分数，暂时算不出得分率`, '到「成绩管理」补上分数即可'],
      refs,
      narratable: false,
      steps
    }
  }
  // 没填分数的记录不进分母 —— 这一步要出现在足迹里，否则"4 条记录算出的率"
  // 与"按 3 条算"对不上，读者只能猜
  steps.push({ role: 'observation', text: `${scored.length} 条有分数（${scores.length - scored.length} 条空着，不进分母）`, ok: true })
  const missingFull = scored.filter((/** @type {any} */ s) => !hasFullScore(s)).length
  // 三个率（平均得分率 / 及格率 / 优秀率）一律取自 scoreStats.aggregateRates，
  // 与成绩页同源。旧写法在这里内联了一遍：优秀线硬编码 `scoreRatio(s) >= 0.85`，
  // 成绩页那边却是按绝对分 ≥ 85 判的 —— 满分不是 100 的考试两边给出不同的优秀率。
  const { avgRate, passRate, excellentRate, failed: failedCount } = aggregateRates(scored)
  // 学分加权平均分（模块 C）：与成绩管理 / 档案抽屉同一口径 —— 同一科目取最新
  // 已出成绩，Σ(成绩×学分)/Σ学分。视图与 AI 读同一个 scoreStats，不再有两套。
  //
  // ⚠️ 这里拿到的是**筛后的一批记录**（可能含多个学生），所以必须走 avgOfStudents：
  // 它先按学生各算各的，再对人均分取简单平均。旧写法直接把整组丢进
  // computeScoreStats —— 那个函数按科目分组取最新，跨学生会互相覆盖，
  // 于是"全班加权平均分"实际只统计了每个科目最新那一条记录（等于某个学生的成绩），
  // 而且和同一段话里的"平均得分率"自相矛盾。
  const creditOptions = buildCreditResolvers({
    courses: store.courses || [],
    timetable: store.timetable || [],
    classOf: (name) => store.classOf?.(name) || '',
    fallbackTerm: store.settings?.semesterLabel || ''
  })
  const wavg = avgOfStudents(scored, creditOptions)
  const failedNames = new Set(
    scored.filter((/** @type {any} */ s) => isPassing(s) === false).map((/** @type {any} */ s) => s.studentName).filter(Boolean)
  )

  // 先给计算范围，再给结果：不写"已录入 N 条成绩"这种后台口径。
  // 筛过之后说"当前筛选出的"，避免用户把它当成全库总数。
  const scoredBasis = isFiltered('scores', opts)
    ? `按当前筛选出的 ${scored.length} 条有分数的成绩计算`
    : `按 ${scored.length} 条有分数的成绩计算`
  const lines = [
    scoredBasis + (missingFull ? `（${missingFull} 条未填满分，按百分制 100 计）` : ''),
    `平均得分率 ${(avgRate ?? 0).toFixed(1)}%`,
    // wavg 为 null 说明一科有效记录都没有，但走到这里 scored 必然非空，理论到不了
    wavg == null ? '' : `学分加权平均分 ${Number(wavg.toFixed(1))}`,
    `及格率 ${passRate}%，优秀率 ${excellentRate}%`
  ].filter(Boolean)
  const sampleNote = smallSampleNote(scored.length, '条成绩记录')
  if (sampleNote) lines.push(sampleNote)
  if (scores.length > scored.length) {
    lines.push(`另有 ${scores.length - scored.length} 条成绩没有分数，未纳入统计。`)
  }
  if (failedCount) {
    lines.push(`不及格 ${failedCount} 条，涉及 ${failedNames.size} 名学生`)
  } else {
    lines.push('没有不及格记录')
  }
  // 三个率与不及格名单都进足迹：它们就是结论里的那几个数，同一次 aggregateRates 出来的
  steps.push({ role: 'observation', text: `平均得分率 ${(avgRate ?? 0).toFixed(1)}%`, ok: true })
  steps.push({ role: 'observation', text: `及格率 ${passRate}%，优秀率 ${excellentRate}%`, ok: true })
  steps.push({
    role: 'observation',
    text: failedCount ? `不及格 ${failedCount} 条，涉及 ${failedNames.size} 名学生` : '没有不及格记录',
    ok: true
  })
  // 问句里说了排名/分组/趋势/对比就用那一种视角，否则原样返回上面的概览。
  // 用的是**筛过的** scores（不是 all）—— 形态是"换个视角看同一批数据"
  return withShapeAndSteps('scores', scores, opts, { lines, refs, narratable: true, steps })
}

/**
 * 心理摸排（高危 / 危机）
 *
 * 这里的约束是 **narratable 恒为 false**：心理记录**不进模型叙述**（不进提示词、
 * 不被润色），结论块里的那几行是本地按规则拼出来的，模型插不了嘴。
 *
 * 姓名是**显示全名**的（2026-10 起）：隐私开关整条链路已删除 —— 数据纯本机、
 * 不脱敏不加密，界面上也一致（见下面的 containsNames）。
 * ⚠️ 本注释此前写着「不走隐私开关、姓名一律脱敏」，与同一个函数里那行实际行为
 * 自相矛盾（一个文件里两种说法，读代码的人只能猜哪个是真的）。以此处为准。
 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildPsych(store, opts) {
  const raw = store.psych || []
  const refs = [{ label: '心理摸排', route: '/psych' }]
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '读取心理摸排记录', toolId: 'psych.load' }]
  if (!raw.length) {
    steps.push({ role: 'observation', text: '心理摸排记录一条都没有', ok: false })
    return { lines: ['暂无心理摸排记录，请先到「心理摸排」录入'], refs, isEmpty: true, narratable: false, steps }
  }
  steps.push({ role: 'observation', text: `读到 ${raw.length} 条记录`, ok: true })
  const all = filterRows(raw, 'psych', opts)
  if (!all.length) {
    steps.push({ role: 'observation', text: `按条件筛完一条都不剩（原有 ${raw.length} 条）`, ok: false })
    return { ...noMatchDraft('心理摸排', opts, refs), steps }
  }
  if (isFiltered('psych', opts)) {
    steps.push({ role: 'action', thought: '按等级/类别条件筛这批记录', toolId: 'psych.filter' })
    steps.push({ role: 'observation', text: `筛出 ${all.length} 条（筛掉 ${raw.length - all.length} 条）`, ok: true })
  }
  const crisis = all.filter(isPsychCrisis)
  const watch = all.filter(isPsychWatch)
  const lines = [`心理摸排共 ${all.length} 条记录`]
  if (crisis.length) {
    lines.push(`其中 ${crisis.length} 条处于高危或危机状态：${nameList(crisis, (/** @type {any} */ p) => p.studentName, {}, 8)}`)
    lines.push('建议尽快安排一对一谈话并评估是否需要转介')
  } else {
    lines.push('当前没有处于高危或危机状态的记录')
  }
  steps.push({
    role: 'observation',
    text: crisis.length ? `其中 ${crisis.length} 条处于高危或危机状态` : '当前没有处于高危或危机状态的记录',
    ok: true
  })
  if (watch.length) {
    lines.push(`另有 ${watch.length} 条需要持续观察`)
    steps.push({ role: 'observation', text: `另有 ${watch.length} 条需要持续观察`, ok: true })
  }
  return withShapeAndSteps('psych', all, opts, {
    lines,
    refs,
    // 隐私开关已删除：心理记录同样显示全名（数据纯本机，不脱敏不加密）
    containsNames: crisis.length > 0,
    narratable: false,
    steps
  })
}

/**
 * 考勤
 * 口径**全部来自 alertRules.buildContext**（:313-323），不自己数 attendance，
 * 否则一旦 buildContext 调整，告警和图上的数字就会分叉。
 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildAttendance(store, opts) {
  const allCtxs = getAlertContexts(store)
  const refs = [{ label: '考勤管理', route: '/attendance' }]
  // ── 真实执行足迹（第 1 期 · 去假）──────────────────────────────
  // 与 agentLoop 的 transcript **同构**（action / observation / notice），
  // 所以思考过程面板零改动就能渲染。规则：**只写这次真做过的事**，
  // 且每个数字都必须与下面的结论逐字一致 —— 改一个词就是编数字。
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '按本月汇总每名学生的缺勤占比', toolId: 'attendance.context' }]
  const trackedAll = allCtxs.filter(c => c.monthAbsenceRate >= 0)
  if (!trackedAll.length) {
    steps.push({ role: 'observation', text: '本月一条考勤记录都没有', ok: false })
    return { lines: ['本月还没有考勤记录，请先到「考勤管理」录入'], refs, isEmpty: true, narratable: false, steps }
  }
  steps.push({ role: 'observation', text: `本月有考勤记录的学生 ${trackedAll.length} 名`, ok: true })
  // buildContext 算的是**每个学生**的本月缺勤占比，所以按班级/性别筛它，
  // 是"把已经算好的结果按人挑一遍"，不会动到任何口径（不是重算一遍缺勤占比）。
  // 但时间维度筛不了：这个意图的口径天生就是"本月"（见 FILTER_SPECS.scoped），
  // 用户说"上个月的考勤"时不会静默按本月答，会走"条件用不上"的明说路径。
  const active = activeFiltersFor('attendance', opts)
  if (active) steps.push({ role: 'action', thought: '按班级/性别条件筛这批人', toolId: 'attendance.filter' })
  const ctxs = active
    // 第 5 个参数 ctx 原先**漏传了**（rowMatches 收 5 个）。考勤这一域的维度是
    // 班级/性别、没有 statusMatch，所以现场没出过事 —— 但那是运气：
    // 别的域的 statusMatch 会读 `ctx.now`（逾期这类相对今天的状态），
    // 漏传就是拿 undefined 去判。类型检查（参数个数）把这一处指了出来。
    ? allCtxs.filter(c => rowMatches({ studentName: c.name }, active, FILTER_SPECS.attendance, opts && opts.lookup, opts))
    : allCtxs
  // 两个"空"要分开：筛完一个学生都不剩（说清是条件筛掉的），
  // 和筛剩下的这批人**本月一条考勤都没有**（那才是"本月还没有考勤记录"）
  if (!ctxs.length) {
    steps.push({ role: 'observation', text: `按条件筛完一个都不剩（原有 ${trackedAll.length} 名）`, ok: false })
    return { ...noMatchDraft('考勤', opts, refs), steps }
  }
  if (active) {
    const dropped = trackedAll.length - ctxs.length
    steps.push({
      role: 'observation',
      text: dropped ? `筛出 ${ctxs.length} 名（筛掉 ${dropped} 名）` : `筛出 ${ctxs.length} 名（条件没有筛掉人）`,
      ok: true
    })
  }
  const tracked = ctxs.filter(c => c.monthAbsenceRate >= 0)
  if (!tracked.length) {
    steps.push({ role: 'observation', text: '筛剩下的这批人本月一条考勤都没有', ok: false })
    return { lines: ['本月还没有考勤记录，请先到「考勤管理」录入'], refs, isEmpty: true, narratable: false, steps }
  }
  const avg = Math.round(tracked.reduce((acc, c) => acc + c.monthAbsenceRate, 0) / tracked.length)
  const absent3 = ctxs.filter(c => c.consecutiveAbsent >= 3)
  const high = ctxs.filter(c => c.monthAbsenceRate >= 0 && c.monthAbsenceRate > 20)

  const lines = [
    `本月有考勤记录的学生 ${tracked.length} 名，平均缺勤占比 ${avg}%`,
    `缺勤占比高于 20% 的有 ${high.length} 名`
  ]
  const sampleNote = smallSampleNote(tracked.length, '名学生', 10)
  if (sampleNote) lines.push(sampleNote)
  if (!active) {
    const missing = (store.attendance || []).filter((/** @type {any} */ r) => !r.studentName || !r.date).length
    if (missing) lines.push(`另有 ${missing} 条考勤记录缺学生或日期，未纳入本次统计。`)
  }
  if (absent3.length) {
    lines.push(`连续缺勤 3 次及以上的有 ${absent3.length} 名：${nameList(absent3, (/** @type {any} */ c) => c.name, opts, 8)}`)
  } else {
    lines.push('没有连续缺勤 3 次及以上的学生')
  }
  steps.push({ role: 'observation', text: `平均缺勤占比 = ${avg}%`, ok: true })
  steps.push({
    role: 'observation',
    text: `高于 20% 的 ${high.length} 名；连续缺勤 3 次及以上的 ${absent3.length} 名`,
    ok: true
  })
  // 形态吃的是 ctxs（每个学生一条），不是考勤记录 —— 缺勤占比这个口径在
  // buildContext 里，这里只按班级/性别/排名把已经算好的结果重排一遍
  return withShapeAndSteps('attendance', ctxs, opts, {
    lines, refs, containsNames: absent3.length > 0, narratable: false, steps
  })
}

/**
 * 课程主数据：课程整体情况、某学生某门课的分项成绩、课程风险概览。
 */
/**
 * @param {any} store
 * @param {any} [opts]
 */
export function buildCourses(store, opts = {}) {
  const courses = store?.courses || []
  const refs = [{ label: '课程视图', route: '/scores?tab=course' }]
  if (!courses.length) {
    return {
      lines: ['还没有课程主数据。可以到「成绩管理 → 课程视图」新增课程，或先导入带课程名称的成绩。'],
      refs,
      isEmpty: true,
      narratable: false,
      steps: [{ role: 'observation', text: '课程集合为空', ok: false }]
    }
  }

  const q = String(opts.question || '')
  const qNorm = normalizeCourseName(q)
  const settings = store.settings || {}
  const workspace = buildCourseWorkspace({
    courses,
    scores: store.scores || [],
    students: store.students || []
  })
  const allRows = buildCourseRows(workspace, { term: settings.semesterLabel || '' })
  const mentioned = [...allRows]
    .filter(c => {
      const name = normalizeCourseName(c.name)
      const code = normalizeCourseName(c.code)
      return (name && qNorm.includes(name)) || (code && qNorm.includes(code))
    })
    .sort((a, b) => b.name.length - a.name.length)
  const course = mentioned[0] || null
  const studentName = extractStudentName(q, store.students || [])
  const who = typeof studentName === 'string' ? studentName : ''
  const steps = [{ role: 'action', thought: '读取课程主数据与成绩关联', toolId: 'courses.load' }]

  if (course) {
    /** @type {any} */
    const detail = buildCourseDetail(workspace, course)
    const route = `/scores?tab=course&course=${encodeURIComponent(course.id)}`
    const courseRefs = [{ label: `打开「${course.name}」`, route }]
    if (who) {
      const row = detail.rows.find((/** @type {any} */ r) => r.name === who)
      if (!row) {
        return {
          lines: [`「${who}」不在「${course.name}」的覆盖学生里。`],
          refs: [...refs, ...courseRefs],
          isEmpty: true,
          narratable: false,
          steps: [...steps, { role: 'observation', text: '课程中找不到该学生', ok: false }]
        }
      }
      const lines = [
        `${who} · ${course.name}：${row.score === '' ? '还没有总评成绩' : `总评 ${row.score}/${row.fullScore}`}。`
      ]
      if (row.usualScore !== '' || row.finalScore !== '') {
        lines.push(`平时 ${row.usualScore === '' ? '未录' : row.usualScore}，期末 ${row.finalScore === '' ? '未录' : row.finalScore}。`)
      }
      lines.push(`课程：${course.credit || '未填'} 学分 · ${course.assessmentMethod || '未设置考核方式'}${course.term ? ` · ${course.term}` : ''}`)
      return {
        lines,
        refs: [...refs, ...courseRefs],
        containsNames: true,
        narratable: false,
        steps: [...steps, { role: 'observation', text: `读取到 ${who} 的课程成绩`, ok: true }]
      }
    }
    const lines = [
      `${course.name}${course.code ? `（${course.code}）` : ''}`,
      `${course.term || '学期待确认'} · ${course.credit || '学分未确认'} 学分 · ${course.assessmentMethod || '考核方式未设置'}${course.gradeMode === 'components' ? ` · 平时 ${course.usualWeight}% + 期末 ${course.finalWeight}%` : ''}`,
      `覆盖 ${course.classNames.length} 个班、${detail.stats.students} 名学生；均分 ${detail.stats.avg == null ? '—' : detail.stats.avg}，及格率 ${detail.stats.passRate == null ? '—' : `${detail.stats.passRate}%`}，不及格 ${detail.stats.failCount} 人，待补分 ${detail.stats.missing} 人。`
    ]
    if (course.needsReview) lines.push('这门课还有学分或学期信息待人工确认。')
    return {
      lines,
      refs: [...refs, ...courseRefs],
      narratable: true,
      steps: [...steps, { role: 'observation', text: '课程详情与统计已算出', ok: true }]
    }
  }

  const active = allRows.filter(c => c.status === 'active')
  if (!active.length) {
    return {
      lines: ['当前没有可用的课程数据。'],
      refs,
      isEmpty: true,
      narratable: false,
      steps: [...steps, { role: 'observation', text: '当前学期没有课程', ok: false }]
    }
  }
  const totalCredits = Math.round(active.reduce((sum, c) => sum + (Number(c.credit) || 0), 0) * 10) / 10
  const risky = [...active]
    .filter(c => c.scored > 0)
    .sort((a, b) => (b.failCount / b.scored) - (a.failCount / a.scored))
    .slice(0, 5)
  const lines = [
    `${settings.semesterLabel || '当前学期'}共有 ${active.length} 门课程，合计 ${totalCredits} 学分。`,
    `覆盖 ${new Set(active.flatMap(c => c.classNames)).size} 个班；${active.reduce((n, c) => n + c.missing, 0)} 人待补分。`
  ]
  if (risky.length) {
    lines.push('不及格人数较多的课程：' + risky.map(c => `${c.name}（${c.failCount} 人）`).join('、') + '。')
  }
  return {
    lines,
    refs,
    narratable: true,
    steps: [...steps, { role: 'observation', text: `汇总 ${active.length} 门课程`, ok: true }]
  }
}

/**
 * 课表查询：当天课程、课程地点/教师、学分汇总。
 *
 * 规则层与 ReAct 读工具共用 `utils/timetableQuery.js`，这里只负责把结构化结果
 * 写成给人读的句子。班级无法唯一确定时先澄清，不把多个班混在一起答。
 */
/**
 * @param {any} store
 * @param {any} [opts]
 */
export function buildTimetable(store, opts = {}) {
  const raw = store?.timetable || []
  const refs = [{ label: '课表管理', route: '/timetable' }]
  if (!raw.length) {
    return {
      lines: ['还没有导入课表，先到「课表管理」导入或新增课程。'],
      refs,
      isEmpty: true,
      narratable: false,
      steps: [{ role: 'observation', text: '课表集合为空', ok: false }]
    }
  }

  const q = String(opts.question || '')
  const now = opts.now || new Date()
  const ctx = resolveTimetableContext(store, q, now)
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '读取课表并按班级/学期/时间筛选', toolId: 'timetable.load' }]

  if (/学分/.test(q)) {
    if (!ctx.className) {
      return {
        lines: ['你想查哪个班的课表学分？补充班级后我再算。'],
        refs,
        clarify: true,
        suggest: (ctx.classOptions || []).slice(0, 3).map((/** @type {any} */ c) => ({ label: `查 ${c}`, text: `${c}这学期总学分` })),
        narratable: false,
        steps
      }
    }
    const r = courseCredits(store, { className: ctx.className, term: ctx.term })
    if (!r.courses.length && !r.conflicts.length) {
      return {
        lines: [`${ctx.className}的课表还没有录入学分。`],
        refs,
        isEmpty: true,
        narratable: false,
        steps: [...steps, { role: 'observation', text: '课表里没有有效学分', ok: false }]
      }
    }
    const lines = [`${ctx.className}${ctx.term ? ` · ${ctx.term}` : ''}：共 ${r.total} 学分，其中 ${r.courses.length} 门课有学分记录。`]
    if (r.courses.length) lines.push(r.courses.map(c => `${c.course} ${c.credit} 学分`).join('；'))
    if (r.conflicts.length) {
      lines.push(`有 ${r.conflicts.length} 门课同一学期出现不同学分，暂不计入总数：${r.conflicts.map(c => c.course).join('、')}。`)
    }
    steps.push({ role: 'observation', text: `按课程去重后共 ${r.total} 学分`, ok: true })
    return { lines, refs, narratable: true, steps }
  }

  const course = courseFromQuestion(store, q, { className: ctx.className, term: ctx.term })
  if (course) {
    const groups = courseLessons(store, { course, className: ctx.className, term: ctx.term })
    if (!groups.length) {
      return {
        lines: [`课表里没有找到「${course}」。`],
        refs,
        isEmpty: true,
        narratable: false,
        steps: [...steps, { role: 'observation', text: `课程名匹配到「${course}」但没有记录`, ok: false }]
      }
    }
    const lines = [`「${course}」的课表：`]
    for (const g of groups) {
      const where = [g.teacher, g.location, g.credit ? `${g.credit} 学分` : ''].filter(Boolean).join(' · ')
      lines.push(`${g.className}${where ? `（${where}）` : ''}：${g.slots.map((/** @type {any} */ s) => formatLesson(s)).join('；')}`)
    }
    steps.push({ role: 'observation', text: `找到 ${groups.length} 组课程安排`, ok: true })
    return { lines, refs, narratable: true, steps }
  }

  if (!ctx.className) {
    return {
      lines: ['你想查哪个班的课表？补充班级后我再答。'],
      refs,
      clarify: true,
      suggest: (ctx.classOptions || []).slice(0, 3).map((/** @type {any} */ c) => ({ label: `查 ${c}`, text: `${c}今天有什么课` })),
      narratable: false,
      steps
    }
  }

  const day = ctx.day || ((now.getDay() + 6) % 7) + 1
  const lessons = dayLessons(store, { ...ctx, day })
  const dayText = dayLabel(day)
  const partText = ctx.part?.label || '全天'
  if (!lessons.length) {
    steps.push({ role: 'observation', text: `${ctx.className} ${dayText}${partText}没有课`, ok: true })
    return {
      lines: [`${ctx.className} · ${ctx.term || '当前学期'} · ${dayText}${partText}没有课。`],
      refs,
      narratable: true,
      steps
    }
  }
  const lines = [
    `${ctx.className} · ${ctx.term || '当前学期'} · ${dayText}${partText}有 ${lessons.length} 节课：`,
    ...lessons.map(l => formatLesson(l))
  ]
  if (ctx.week != null) lines.push(`（按第 ${ctx.week} 周筛过单双周与周次范围）`)
  steps.push({ role: 'observation', text: `筛出 ${lessons.length} 节课`, ok: true })
  return { lines, refs, narratable: true, steps }
}

/**
 * 毕业去向。
 *
 * 口径来自 utils/graduateStats.js —— 与 Graduate.vue 顶部那四个数是**同一个
 * 函数**。这里以前照抄了页面那段四行公式（注释还写着"口径同 Graduate.vue:95-102"），
 * 抄写本身没抄错，但抄写这件事就是错的：页面改了、AI 不改，两边会静默分开，
 * 而且**分开之后两边看起来都还是对的**。
 *
 * 文案仍是「落实去向 / 落实率」（页面标签是「就业率」）—— 同一个数两个叫法
 * 属于术语裁决，不在本次重构范围内，故原样保留（tests/answer.test.js 也锁着这句）。
 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildGraduate(store, opts) {
  const raw = store.graduate || []
  const refs = [{ label: '毕业生就业', route: '/graduate' }]
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '读取就业去向记录', toolId: 'graduate.load' }]
  if (!raw.length) {
    steps.push({ role: 'observation', text: '就业去向一条记录都没有', ok: false })
    return { lines: ['暂无毕业生就业数据'], refs, isEmpty: true, narratable: false, steps }
  }
  steps.push({ role: 'observation', text: `读到 ${raw.length} 条就业去向记录`, ok: true })
  const list = filterRows(raw, 'graduate', opts)
  if (!list.length) {
    steps.push({ role: 'observation', text: `按条件筛完一条都不剩（原有 ${raw.length} 条）`, ok: false })
    return { ...noMatchDraft('就业去向', opts, refs), steps }
  }
  if (isFiltered('graduate', opts)) {
    steps.push({ role: 'action', thought: '按条件筛这批记录', toolId: 'graduate.filter' })
    steps.push({ role: 'observation', text: `筛出 ${list.length} 条（筛掉 ${raw.length - list.length} 条）`, ok: true })
  }
  const { total, signed, pending, employed, rate } = employmentStats(list)
  const lines = [
    `就业去向共登记 ${total} 人`,
    `已签约 ${signed} 人，落实去向 ${employed} 人，落实率 ${rate}%`,
    `待就业 ${pending} 人`
  ]
  steps.push({ role: 'observation', text: `已签约 ${signed} 人，落实去向 ${employed} 人，落实率 ${rate}%`, ok: true })
  steps.push({ role: 'observation', text: `待就业 ${pending} 人`, ok: true })
  if (pending) lines.push('建议对待就业的学生逐个摸排意向')
  return withShapeAndSteps('graduate', list, opts, { lines, refs, narratable: true, steps })
}

/**
 * 待办与逾期。
 *
 * 口径来自 utils/taskStats.js —— 与任务页顶部的四个数、首页「今日待办」的
 * 逾期高亮是**同一个判定**。这里以前用的是 `dates.isOverdue(t.dueDate)`
 * （Date 比大小），而两个页面用的是字符串比大小，截止日一旦不是零填充的
 * `YYYY-MM-DD`（导入的表格常常是 `2026/10/5`），同一批任务在页面和 AI 里
 * 逾期条数就不一样了。详见 taskStats.js 顶部。
 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildTasks(store, opts) {
  const raw = store.tasks || []
  const refs = [{ label: '工作任务', route: '/tasks' }]
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '读取工作任务', toolId: 'tasks.load' }]
  if (!raw.length) {
    steps.push({ role: 'observation', text: '任务表里一项都没有', ok: false })
    return { lines: ['暂无工作任务'], refs, isEmpty: true, narratable: false, steps }
  }
  steps.push({ role: 'observation', text: `读到 ${raw.length} 项任务`, ok: true })
  // 只支持按时间筛（任务不挂学生）。筛的是 dueDate ——「这周到期的任务」是这么读的
  const tasks = filterRows(raw, 'tasks', opts)
  if (!tasks.length) {
    steps.push({ role: 'observation', text: `按时间条件筛完一项都不剩（原有 ${raw.length} 项）`, ok: false })
    return { ...noMatchDraft('工作任务', opts, refs), steps }
  }
  if (isFiltered('tasks', opts)) {
    steps.push({ role: 'action', thought: '按到期时间筛这批任务', toolId: 'tasks.filter' })
    steps.push({ role: 'observation', text: `筛出 ${tasks.length} 项（筛掉 ${raw.length - tasks.length} 项）`, ok: true })
  }
  const { total, todo, doing, done, overdue, overdueHigh } = taskOverview(tasks)
  const lines = [
    `工作任务共 ${total} 项`,
    `待办 ${todo} 项，进行中 ${doing} 项，已完成 ${done} 项`
  ]
  if (overdue) {
    lines.push(`已逾期 ${overdue} 项，其中高优先级 ${overdueHigh} 项`)
  } else {
    lines.push('没有逾期任务')
  }
  steps.push({ role: 'observation', text: `待办 ${todo} 项，进行中 ${doing} 项，已完成 ${done} 项`, ok: true })
  steps.push({
    role: 'observation',
    text: overdue ? `已逾期 ${overdue} 项，其中高优先级 ${overdueHigh} 项` : '没有逾期任务',
    ok: true
  })
  // 刻意不带任务标题：标题里常常写着学生姓名，一带就等于把名单送进了叙述层
  return withShapeAndSteps('tasks', tasks, opts, { lines, refs, narratable: true, steps })
}

/** 谈话与回访：口径同 Talks.vue:149-156 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildTalks(store, opts) {
  const raw = store.talks || []
  const refs = [{ label: '谈心谈话', route: '/talks' }]
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '读取谈心谈话记录', toolId: 'talks.load' }]
  if (!raw.length) {
    steps.push({ role: 'observation', text: '谈话记录一条都没有', ok: false })
    return { lines: ['暂无谈话记录，请先到「谈心谈话」录入'], refs, isEmpty: true, narratable: false, steps }
  }
  steps.push({ role: 'observation', text: `读到 ${raw.length} 条谈话记录`, ok: true })
  const talks = filterRows(raw, 'talks', opts)
  if (!talks.length) {
    steps.push({ role: 'observation', text: `按时段条件筛完一条都不剩（原有 ${raw.length} 条）`, ok: false })
    return { ...noMatchDraft('谈心谈话', opts, refs), steps }
  }
  if (isFiltered('talks', opts)) {
    steps.push({ role: 'action', thought: '按时段/学生条件筛这批记录', toolId: 'talks.filter' })
    steps.push({ role: 'observation', text: `筛出 ${talks.length} 条（筛掉 ${raw.length - talks.length} 条）`, ok: true })
  }
  const today = toDateStr()
  const thisMonth = today.slice(0, 7)
  const month = talks.filter((/** @type {any} */ t) => (t.date || '').startsWith(thisMonth)).length
  const pending = talks.filter((/** @type {any} */ t) => t.followUp && !t.followUpDone)
  const overdue = pending.filter((/** @type {any} */ t) => t.followUpDate && t.followUpDate < today)
  const unique = new Set(talks.map((/** @type {any} */ t) => t.studentName).filter(Boolean)).size
  steps.push({ role: 'observation', text: `覆盖 ${unique} 名学生`, ok: true })
  const lines = [
    `共 ${talks.length} 条谈话记录，覆盖 ${unique} 名学生`
  ]
  const sampleNote = smallSampleNote(talks.length, '条谈话记录')
  if (sampleNote) lines.push(sampleNote)
  if (!isFiltered('talks', opts)) {
    const missing = (store.talks || []).filter((/** @type {any} */ r) => !r.studentName || !r.date).length
    if (missing) lines.push(`另有 ${missing} 条谈话记录缺学生或日期，未纳入本次统计。`)
  }
  // 「本月完成 N 人次」是**当前自然月**的口径，而上面那行是筛后那批的条数。
  // 问句把时段挪走之后（「2025年的谈话」），筛后这批里一条都不落在本月 ——
  // 于是这行变成「本月完成 0 人次」，与上一行的「共 5 条谈话记录」当面打架，
  // 用户只能以为自己看错了月份。
  // 时段条件生效且**不含今天**时，这一行没有真话可说：说本月是假的，
  // 重述上一行的条数又是废话 —— 直接不输出。时段含今天（含"最近 7 天"跨界）时照常。
  const activeRange = (activeFiltersFor('talks', opts) || {}).range
  const windowHasToday = !activeRange || (activeRange.start <= today && today <= activeRange.end)
  if (windowHasToday) lines.push(`本月完成 ${month} 人次`)
  if (pending.length) {
    lines.push(`待回访 ${pending.length} 条，其中已逾回访日期 ${overdue.length} 条`)
  } else {
    lines.push('没有待回访的记录')
  }
  // 足迹与代码走**同一条闸**：时段条件不含今天时「本月完成」那行本来就不输出，
  // 足迹也不能说 —— 否则过程里会出现一个结论里没有的数。
  if (windowHasToday) steps.push({ role: 'observation', text: `本月完成 ${month} 人次`, ok: true })
  steps.push({
    role: 'observation',
    text: pending.length ? `待回访 ${pending.length} 条，其中已逾回访日期 ${overdue.length} 条` : '没有待回访的记录',
    ok: true
  })
  return withShapeAndSteps('talks', talks, opts, { lines, refs, narratable: true, steps })
}

/**
 * 重点学生：L1/L2/L3 口径同 Focus.vue:84-86
 * （那里的 level 字段与表单一致，没有心理那种 schema 分裂）
 * 姓名跟随隐私开关 —— 与 Ai.vue 原有行为一致。
 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildFocus(store, opts) {
  const raw = store.focus || []
  const refs = [{ label: '重点学生', route: '/focus' }, { label: '学生档案', route: '/students' }]
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '读取重点关注名单', toolId: 'focus.load' }]
  if (!raw.length) {
    steps.push({ role: 'observation', text: '重点名单里一条都没有', ok: false })
    return { lines: ['当前没有重点关注的记录'], refs, isEmpty: true, narratable: false, steps }
  }
  steps.push({ role: 'observation', text: `读到 ${raw.length} 人`, ok: true })
  const all = filterRows(raw, 'focus', opts)
  if (!all.length) {
    steps.push({ role: 'observation', text: `按条件筛完一个都不剩（原有 ${raw.length} 人）`, ok: false })
    return { ...noMatchDraft('重点关注', opts, refs), steps }
  }
  if (isFiltered('focus', opts)) {
    steps.push({ role: 'action', thought: '按级别/类别条件筛这批人', toolId: 'focus.filter' })
    steps.push({ role: 'observation', text: `筛出 ${all.length} 人（筛掉 ${raw.length - all.length} 人）`, ok: true })
  }
  const byLevel = (/** @type {any} */ lv) => all.filter((/** @type {any} */ f) => f.level === lv)
  const l1 = byLevel('L1'), l2 = byLevel('L2'), l3 = byLevel('L3')
  const lines = [`重点关注共 ${all.length} 人：一级 ${l1.length} 人，二级 ${l2.length} 人，三级 ${l3.length} 人`]
  steps.push({ role: 'observation', text: `一级 ${l1.length} 人，二级 ${l2.length} 人，三级 ${l3.length} 人`, ok: true })
  if (l1.length) {
    lines.push(`一级关注：${nameList(l1, (/** @type {any} */ f) => f.studentName, opts, 8)}`)
    lines.push('建议及时安排谈话')
    // 一级名单进了结论、也要进过程：结论里出现的名字，过程里必须能看出它从哪来
    steps.push({ role: 'observation', text: `一级关注 ${l1.length} 人，已在结论里列名`, ok: true })
  }
  return withShapeAndSteps('focus', all, opts, { lines, refs, containsNames: l1.length > 0, narratable: false, steps })
}

/** 学业预警：口径同 Warnhelp.vue:96-98，姓名跟随隐私开关 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildWarnhelp(store, opts) {
  const raw = store.warnhelp || []
  const refs = [{ label: '学业预警', route: '/warnhelp' }]
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '读取学业预警记录', toolId: 'warnhelp.load' }]
  if (!raw.length) {
    steps.push({ role: 'observation', text: '学业预警记录一条都没有', ok: false })
    return { lines: ['暂无学业预警记录'], refs, isEmpty: true, narratable: false, steps }
  }
  steps.push({ role: 'observation', text: `读到 ${raw.length} 条预警记录`, ok: true })
  const all = filterRows(raw, 'warnhelp', opts)
  if (!all.length) {
    steps.push({ role: 'observation', text: `按条件筛完一条都不剩（原有 ${raw.length} 条）`, ok: false })
    return { ...noMatchDraft('学业预警', opts, refs), steps }
  }
  if (isFiltered('warnhelp', opts)) {
    steps.push({ role: 'action', thought: '按状态/类型条件筛这批记录', toolId: 'warnhelp.filter' })
    steps.push({ role: 'observation', text: `筛出 ${all.length} 条（筛掉 ${raw.length - all.length} 条）`, ok: true })
  }
  const active = all.filter((/** @type {any} */ w) => w.status === '预警中')
  const helped = all.filter((/** @type {any} */ w) => w.status === '已帮扶').length
  const resolved = all.filter((/** @type {any} */ w) => w.status === '已解除').length
  const lines = [
    `学业预警共 ${all.length} 条`,
    `预警中 ${active.length} 条，已帮扶 ${helped} 条，已解除 ${resolved} 条`
  ]
  steps.push({ role: 'observation', text: `预警中 ${active.length} 条，已帮扶 ${helped} 条，已解除 ${resolved} 条`, ok: true })
  if (active.length) {
    lines.push(`预警中学生：${nameList(active, (/** @type {any} */ w) => w.studentName, opts, 8)}`)
    steps.push({ role: 'observation', text: `预警中 ${active.length} 名学生，已在结论里列名`, ok: true })
  }
  return withShapeAndSteps('warnhelp', all, opts, { lines, refs, containsNames: active.length > 0, narratable: false, steps })
}

/**
 * 规则告警：直接吃 scanAlerts 的结果，只汇总数量与最高等级，不复述规则原文
 * （规则原文由告警面板负责展示；这里复述会立刻和那边的措辞分叉）。
 */
/** @param {any} store */
export function buildAlerts(store) {
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '按预警规则扫一遍各栏目数据', toolId: 'alerts.scan' }]
  const alerts = scanAlerts(store)
  const refs = [{ label: '学生档案', route: '/students' }]
  if (!alerts.length) {
    steps.push({ role: 'observation', text: '所有规则都没有触发', ok: false })
    return { lines: ['当前没有触发任何预警规则'], refs, isEmpty: true, narratable: false, steps }
  }
  steps.push({ role: 'observation', text: `共触发 ${alerts.length} 条`, ok: true })
  const bySev = (/** @type {any} */ sev) => alerts.filter((/** @type {any} */ a) => a.severity === sev)
  const critical = bySev('critical'), warning = bySev('warning'), info = bySev('info')
  const lines = [
    `预警规则共触发 ${alerts.length} 条：严重 ${critical.length} 条，警告 ${warning.length} 条，提示 ${info.length} 条`
  ]
  steps.push({
    role: 'observation',
    text: `严重 ${critical.length} 条，警告 ${warning.length} 条，提示 ${info.length} 条`,
    ok: true
  })
  if (critical.length) {
    const criticalStudents = new Set(critical.map(a => a.studentName).filter(Boolean)).size
    lines.push(`严重级别涉及 ${criticalStudents} 名学生`)
    lines.push(`规则：${[...new Set(critical.map(a => a.ruleName))].join('、')}`)
    steps.push({ role: 'observation', text: `严重级别涉及 ${criticalStudents} 名学生`, ok: true })
  }
  return { lines, refs, narratable: true, steps }
}

/**
 * 工作简报（任务 4）：时段可选（本周/上月/自定义区间，默认本月）的多域汇总。
 *
 * 与 buildSummary 的分工：summary 是"本月固定口径"的旧问法；brief 吃原话里的
 * 时间范围（opts.filters.range 已由 extractQueryFilters 抽好），并按范围过滤
 * 各域记录 —— 用户问"上周的工作简报"给的就是上周的数字，不是本月。
 *
 * 时间口径统一走 queryFilters.inRange（字符串比大小，与成绩/考勤页一致）；
 * 无日期字段的域（学业预警/重点关注）给出的是**当前在档**状态，行文上注明，
 * 不让用户误以为是"时段内新增"。
 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildBrief(store, opts) {
  const students = store.students || []
  const refs = [{ label: '学生档案', route: '/students' }, { label: '工作任务', route: '/tasks' }]
  if (!students.length) {
    return { lines: ['还没有学生档案数据，请先到「学生档案」录入或导入'], refs, isEmpty: true, narratable: false }
  }
  const range = (opts && opts.filters && opts.filters.range) || defaultMonthRange()
  const rangeLabel = (range && range.label) || '本月'
  const inR = (/** @type {any} */ r) => inRange(recordDateStr(r), range)
  const talks = (store.talks || []).filter(inR)
  const attendanceAll = (store.attendance || []).filter(inR)
  // 考勤异常只计三种异常类型 —— fixture 里可能有"出勤"占位记录，不能算进异常
  const attendance = attendanceAll.filter((/** @type {any} */ a) => ['请假', '缺勤', '迟到'].includes(a.type || a.status))
  const tasks = store.tasks || []
  const done = tasks.filter((/** @type {any} */ t) => t.status === 'done').length
  // ⚠️ 不能写 `.filter(isTaskOverdue)`：Array.filter 会把 index 当第二个参数传进来，
  // 而那个参数位现在是"注入的今天"（J3）—— index 恒为数字，判定会整片失真。
  const overdue = tasks.filter((/** @type {any} */ t) => isTaskOverdue(t))
  const warnActive = (store.warnhelp || []).filter((/** @type {any} */ w) => w.status === '预警中')
  const focusL1 = (store.focus || []).filter((/** @type {any} */ f) => f.level === 'L1')
  const pc = (store.pcontact || []).filter(inR)
  const dis = (store.discipline || []).filter(inR)
  const hon = (store.honor || []).filter((/** @type {any} */ r) => r && r.subjectType !== 'class').filter(inR)
  const attTypeCount = (/** @type {any} */ k) => attendance.filter((/** @type {any} */ a) => (a.type || a.status) === k).length
  const classes = new Set(students.map((/** @type {any} */ s) => s.class).filter(Boolean)).size
  const covered = new Set(talks.map((/** @type {any} */ t) => t.studentName).filter(Boolean)).size

  const lines = [
    `${rangeLabel}工作简报：在册学生 ${students.length} 名，共 ${classes} 个班级`,
    `谈话 ${talks.length} 人次，覆盖 ${covered} 名学生`,
    `考勤异常 ${attendance.length} 人次（请假 ${attTypeCount('请假')}、缺勤 ${attTypeCount('缺勤')}、迟到 ${attTypeCount('迟到')}）`,
    `工作任务共 ${tasks.length} 项：已完成 ${done} 项，未完成 ${tasks.length - done} 项，逾期 ${overdue.length} 项`,
    `当前在档：学业预警中 ${warnActive.length} 条，一级重点关注 ${focusL1.length} 人`
  ]
  const more = []
  if (pc.length) more.push(`家长联系 ${pc.length} 次`)
  if (dis.length) more.push(`处分记录 ${dis.length} 条`)
  if (hon.length) more.push(`荣誉奖励 ${hon.length} 项`)
  if (more.length) lines.push(`${rangeLabel}新记录：${more.join('、')}。`)
  return { lines, refs, narratable: true }
}

/**
 * 工作总结 / 工作重点：与 buildBrief 同构的时段多域聚合（考勤/谈话/预警/任务/班会），
 * 但口径按"总结"来组织 —— 输出可直接进月度/学期总结正文，纯数字无姓名（可叙述）。
 * 时段：优先取问句里的时段（本月/上周/本学期），否则本月。
 *
 * **数字一律取自 `workSummary.collectWorkData`**（审查 D5）。以前这里另写了一套
 * 判定，于是同一个学生、同一个月、同一个「学业预警」标题下，首页「工作总结」
 * 面板按制度口径报「黄色预警 I 人次」，答 AI 时却按处理状态报「学业预警中 N 条」——
 * 用户对着面板问一句，会得到另一个数。现在这里只做"把聚合结果说成人话"，
 * 判定一个不留；面板与 AI 同源，改一处两边一起改。
 *
 * 比面板短是有意的：面板是完整八维正文，AI 回答只给提到的那几行。
 * 短不等于另一套数 —— 同一维度的数字必须一模一样。
 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildWorkSummary(store, opts) {
  const students = store.students || []
  const refs = [{ label: '工作任务', route: '/tasks' }, { label: '学生档案', route: '/students' }]
  if (!students.length) {
    return { lines: ['还没有学生档案数据，请先到「学生档案」录入或导入'], refs, isEmpty: true, narratable: false }
  }
  const range = (opts && opts.filters && opts.filters.range) || defaultMonthRange()
  const rangeLabel = (range && range.label) || '本月'
  const d = collectWorkData(store, range).dims

  // 任务不属"本期八维"（它是当前在办的事，不看日期），所以由这里自己数，
  // 但仍与任务页/首页同一口径（isTaskOverdue）。
  const tasks = store.tasks || []
  const done = tasks.filter((/** @type {any} */ t) => t.status === 'done').length
  const overdue = tasks.filter((/** @type {any} */ t) => isTaskOverdue(t))

  const lines = [
    `${rangeLabel}工作总结：在册学生 ${students.length} 名`,
    `谈心谈话 ${d.talks.count} 人次，覆盖 ${d.talks.students} 名学生`,
    `考勤异常 ${d.attendance.total} 人次（请假 ${d.attendance.leave}、缺勤 ${d.attendance.absence}、迟到 ${d.attendance.late}）`,
    `工作任务 ${tasks.length} 项：已完成 ${done} 项，逾期 ${overdue.length} 项`,
    `学业预警：${warnPhrase(d.warnhelp)}`,
    `班级活动 ${d.meetings.count} 次（主题班会 ${d.meetings.classMeeting}、团日 ${d.meetings.leagueActivity}）`
  ]
  return { lines, refs, narratable: true }
}

/**
 * 预警那句：与面板第七节同一个口径（黄/红由 failCredits 推）。
 * 无记录时不留一个光秃秃的「学业预警：」—— 说"暂无记录"就够，时段已由第一行
 * 那句中带日期的标题交代过了，这里再抄一遍只会变成「本月（2026-10-01 ~ …）」。
 */
/** @param {any} w */
function warnPhrase(w) {
  const parts = []
  if (w && w.yellow) parts.push(`黄色预警 ${w.yellow} 人次`)
  if (w && w.red) parts.push(`红色预警 ${w.red} 人次`)
  return parts.length ? parts.join('、') : '暂无记录'
}

/** 记录日期：date 优先，考勤兼容 startDate，截前 10 位后按字符串比大小 */
/** @param {any} r */
function recordDateStr(r) {
  if (!r) return ''
  return String(r.date || r.startDate || '').slice(0, 10)
}

/** 默认"本月"范围：本月 1 号到本月最后一天（没抽到时段词时用） */
function defaultMonthRange() {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  const start = `${y}-${String(m + 1).padStart(2, '0')}-01`
  const end = `${y}-${String(m + 1).padStart(2, '0')}-${String(new Date(y, m + 1, 0).getDate()).padStart(2, '0')}`
  return { start, end, label: '本月' }
}

/** 本月工作总结 —— 叙述层最该发挥作用的一类回答（纯数字、无姓名）。 */
/** @param {any} store */
export function buildSummary(store) {
  const students = store.students || []
  const ctxs = getAlertContexts(store)
  const thisMonth = toDateStr().slice(0, 7)
  const talks = (store.talks || []).filter((/** @type {any} */ t) => (t.date || '').startsWith(thisMonth))
  const talkStudents = new Set(talks.map((/** @type {any} */ t) => t.studentName).filter(Boolean))
  const tasks = store.tasks || []
  const overdue = tasks.filter((/** @type {any} */ t) => isTaskOverdue(t))   // 同 taskStats.js，与任务页/首页一致
  const warnActive = (store.warnhelp || []).filter((/** @type {any} */ w) => w.status === '预警中')
  const focusL1 = (store.focus || []).filter((/** @type {any} */ f) => f.level === 'L1')
  const crisis = (store.psych || []).filter(isPsychCrisis)
  const notTalked = ctxs.filter(c => c.daysSinceLastTalk >= 30)

  const lines = [
    `本月工作概况：在册学生 ${students.length} 名`,
    `本月完成谈话 ${talks.length} 人次，覆盖 ${talkStudents.size} 名学生`
  ]
  if (notTalked.length) lines.push(`另有 ${notTalked.length} 名学生超过 30 天没有谈话记录`)
  lines.push(`工作任务 ${tasks.length} 项，其中未完成 ${tasks.filter((/** @type {any} */ t) => t.status !== 'done').length} 项，逾期 ${overdue.length} 项`)
  lines.push(`学业预警中 ${warnActive.length} 条，一级重点关注 ${focusL1.length} 人，心理高危或危机 ${crisis.length} 人`)
  return { lines, refs: [{ label: '工作任务', route: '/tasks' }], narratable: true }
}

/** 班级概况：最泛的一类问法 */
/** @param {any} store */
export function buildOverview(store) {
  const students = store.students || []
  const refs = [{ label: '学生档案', route: '/students' }]
  // 概况的每一步都是"真去数了"：学生档案、重点名单、待办、谈话四个来源
  /** @type {import('./agentTrace').TraceStep[]} */
  const steps = [{ role: 'action', thought: '读取学生档案与各栏目计数', toolId: 'overview.load' }]
  if (!students.length) {
    steps.push({ role: 'observation', text: '还没有学生档案数据', ok: false })
    return { lines: ['还没有学生档案数据，请先到「学生档案」录入或导入'], refs, isEmpty: true, narratable: false, steps }
  }
  steps.push({ role: 'observation', text: `在册学生 ${students.length} 名`, ok: true })
  const classes = new Set(students.map((/** @type {any} */ s) => s.class).filter(Boolean))
  const focus = (store.focus || []).filter((/** @type {any} */ f) => f.level && f.level !== 'L0')
  const pending = (store.tasks || []).filter((/** @type {any} */ t) => t.status !== 'done')
  const lines = [
    `当前在册学生 ${students.length} 名，分布在 ${classes.size} 个班级`
  ]
  steps.push({ role: 'observation', text: `分布在 ${classes.size} 个班级`, ok: true })
  if (focus.length) {
    lines.push(`重点关注 ${focus.length} 人`)
    steps.push({ role: 'observation', text: `重点关注 ${focus.length} 人`, ok: true })
  }
  lines.push(`待办工作任务 ${pending.length} 项，谈话记录 ${(store.talks || []).length} 条`)
  steps.push({
    role: 'observation',
    text: `待办工作任务 ${pending.length} 项，谈话记录 ${(store.talks || []).length} 条`,
    ok: true
  })
  return { lines, refs, narratable: true, steps }
}

/**
 * 问句是不是"按学生档案属性筛学生"的问法（学生档案筛选意图的 match）。
 *
 * 需要同时满足：
 *   1. 问句里抽得出**学生属性**（籍贯/民族/政治面貌/宿舍/关注/贫困/职务）或**性别**；
 *   2. 问句自带"学生"语境 —— 点名了学生/名单/男生/女生/班里，或「X籍/X族/宿舍楼/
 *      班委/关注/贫困」这类属性后缀，或抽出了明确的班级（「计算机1班的党员」）。
 *
 * 第二条是把学生筛选和**别的域**分开的闸门：「有多少党员」要答的是党团记录数
 * （party 域），「班里有几个党员」要答的才是学生档案的政治面貌（这里）。
 */
/**
 * @param {any} question
 * @param {any[]} students
 */
export function isStudentFilterQuery(question, students = []) {
  const q = String(question || '')
  if (!q) return false
  const attr = extractStudentFilters(q, students)
  const gender = extractGender(q)
  if (attr || gender) {
    // 属性筛选：还要带"学生"语境 —— 「有多少党员」要答党团记录（party 域），
    // 「班里有几个团员」要答的才是学生档案政治面貌。语境词刻意**不收**「多少/几个」：
    // 计数问法在没有学生点名时（「有多少党员」）落别的域更合适。
    const hasCtx = /学生|名单|在册|学籍|花名册|男生|女生|籍|族|楼|栋|宿舍|班委|干部|关注|贫困|困难|助学金|职务|谁|哪些|班里|班中|中|里/.test(q)
    const hasCls = classTokens(q, students).length > 0
    return hasCtx || hasCls
  }
  // 没有属性词：只有**纯粹名单式**问法才接（「学生有哪些/花名册」）。
  // 「在册学生有多少人」这种计数问法归 overview；夹带业务词的名单问法
  // （「重点学生名单」「哪些学生要盯一下」）归 focus 等对应域 —— eval 钉着契约。
  if (!/学生名单|学生有哪些|哪些学生|学生有谁|学生是谁|花名册|名单里有|名单中/.test(q)) return false
  return !/重点关注|重点|困难|贫困|预警|盯|资助|助学金|奖学金|成绩|谈话|心理|党员|团员|处分|请假|考勤/.test(q)
}

/**
 * 学生档案筛选：按籍贯/民族/政治面貌/宿舍/关注等级/贫困等级/班委职务/班级/性别
 * 筛出学生名单与人数。
 *
 * 与其他意图的分工：`buildOverview` 答"在册 N 人、X 个班"的**概况**；这里答的是
 * **带着属性的筛选**（「云南籍的女生有几个」）。姓名个人查询在 answerQuestion 里
 * 优先级更高，先于意图匹配，互不干扰。
 */
/**
 * @param {any} store
 * @param {any} opts
 */
export function buildStudents(store, opts) {
  const refs = [{ label: '学生档案', route: '/students' }]
  const students = store.students || []
  if (!students.length) {
    return { lines: ['还没有学生档案数据，请先到「学生档案」录入或导入'], refs, isEmpty: true, narratable: false }
  }
  const f = opts.filters || {}
  const matched = students.filter((/** @type {any} */ s) => studentMatches(s, f, store))
  if (!matched.length) {
    return noMatchDraft('学生', opts, refs)
  }
  // 名单 ≤10 个全列，更多只列前 10 再收尾
  const shown = matched.slice(0, 10).map((/** @type {any} */ s) => s && s.name).filter(Boolean).join('、')
  const more = matched.length > 10 ? `，另有 ${matched.length - 10} 人` : ''
  // 回显只看学生档案**支持**的维度（班级/性别/学生属性）：status 这类记录域
  // 条件不混进来 —— 否则「正式党员」会回显成「状态 正式党员 · 政治面貌 党员」，
  // 学生名单却根本没按状态筛过，比不显示更误导
  const cond = describeFilters(activeFiltersFor('students', opts)) || '在册'
  const lines = [
    `符合「${cond}」的学生有 ${matched.length} 名`,
    `${shown}${more}`
  ]
  const sampleNote = smallSampleNote(matched.length, '名学生', 10)
  if (sampleNote) lines.push(sampleNote)
  const draft = { lines, refs, narratable: true, containsNames: true }
  return withShape('students', matched, opts, draft)
}

/**
 * 通用计数意图：某个域有多少条记录、涉及多少名学生。
 *
 * 这是"覆盖更多域"的诚实做法 —— 那些域**没有被登记过口径**（schema.js 里
 * fields: null），所以只报得出条数和人数这两件不需要口径也能说清的事。
 * 编一个"共 N 条记录"之外的指标（比如"处分率""资助覆盖率"）就是凭空定口径，
 * 而那正是本批要消灭的东西。要更细的回答，先在 schema.js 里登记口径。
 *
 * @param {string} domainKey entities.js 里的域键
 */
export function makeCountBuilder(domainKey) {
  /**
   * @param {any} store
   * @param {any} opts
   */
  return function buildDomainCount(store, opts) {
    const def = /** @type {any} */ (DOMAINS)[domainKey]
    const raw = store[def.collection] || []
    const refs = def.route ? [{ label: def.label, route: def.route }] : []
    if (!raw.length) {
      return { lines: [`暂无${def.label}记录`], refs, isEmpty: true, narratable: false }
    }
    // 条数与"涉及多少人"都跟着筛条件走 —— 这两个数**必须是同一批记录**上的，
    // 所以只筛一次再往下算，不要在人数那一句里另取一次全量
    const rows = filterRows(raw, domainKey, opts)
    if (!rows.length) return noMatchDraft(def.label, opts, refs)
    const lines = [`${def.label}共 ${rows.length} 条记录`]
    // 记录里带 studentName 才说"涉及多少人" —— 没有这个字段就别硬凑一个"人数"口径
    const names = new Set(rows.map((/** @type {any} */ r) => r && r.studentName).filter(Boolean))
    if (names.size) lines.push(`涉及 ${names.size} 名学生`)
    const sampleNote = smallSampleNote(rows.length, `条${def.label}记录`)
    if (sampleNote) lines.push(sampleNote)
    return withShape(domainKey, rows, opts, { lines, refs, narratable: true })
  }
}


/**
 * 命中问题的业务域（用 DOMAINS.words，与统计意图同一套词表）
 * @param {any} question
 */
function matchedRecordDomains(question) {
  const q = String(question || '')
  const hits = []
  for (const [key, def] of Object.entries(DOMAINS)) {
    if (!def || !Array.isArray(def.words)) continue
    if (def.words.some(w => q.includes(w))) hits.push(key)
  }
  return hits
}

/**
 * 把一条记录渲染成一行（取字段表里前几个有值的字段，字段表缺失时兜底取对象自有字段）
 * @param {any} domainKey
 * @param {any} record
 */
function renderRecordRow(domainKey, record) {
  const def = /** @type {any} */ (RECORD_EDITOR_FIELDS)[domainKey]
  const fields = def && Array.isArray(def.fields) ? def.fields : null
  const skip = new Set(['id', 'studentName', 'studentId', 'student_id', 'student_name'])
  let picks
  if (fields) {
    picks = fields.filter((/** @type {any} */ f) => f && f.key && !skip.has(f.key)).map((/** @type {any} */ f) => [f.label || f.key, f.key]).slice(0, 4)
  } else {
    picks = Object.entries(record || {}).filter(([k]) => !skip.has(k)).slice(0, 4).map(([k]) => [k, k])
  }
  const bits = []
  for (const [label, key] of picks) {
    const v = record[key]
    if (v === undefined || v === null || v === '') continue
    const text = typeof v === 'string' && v.length > 30 ? v.slice(0, 30) + '…' : String(v)
    bits.push(`${label}：${text}`)
  }
  return bits.join('，') || '（无详细字段）'
}

/**
 * 学生关联记录查询："张伟的处分/谈话/成绩" → 从对应集合按 studentName 取数；
 * "张伟的记录/相关/所有" → 遍历全部 20 个学生关联集合。
 */
/**
 * @param {any} question
 * @param {any} studentMatch
 * @param {any} store
 * @param {any} [options]
 */
export function buildStudentRecordsAnswer(question, studentMatch, store, options = {}) {
  const students = resolveStudentMatches(studentMatch, store)
  if (!students.length) return null
  const q = String(question || '')
  const all = /(记录|相关|所有|全部|近况)/.test(q)
  const domains = all
    ? STUDENT_COLLECTIONS.map(c => c.key)
    : matchedRecordDomains(q).filter(k => STUDENT_COLLECTIONS.some(c => c.key === k) && !(options.skipDomains || []).includes(k))
  if (!domains.length) return null

  const lines = []
  // 批次一 1A/1D：每个学生一条「打开 TA 的档案」，再加一条「看这个班全班」。
  // 这一问问的是成绩时，班级入口指向成绩页的班级排名（"那我们班呢"更该看那个）
  // 「张伟的记录」这种问法是查**全部**栏目，全集的 domains 里必然含 scores ——
  // 那不是"在问成绩"，所以只有点名问成绩（!all）时才指向成绩页
  const classKind = !all && domains.includes('scores') ? 'scores' : 'students'
  // 批次一 1C：只问了一个栏目时（「张伟的谈话」），入口直接落到那个页签 ——
  // 用户刚看完"3 条谈话"，点进去当然是想看那 3 条，不是从头翻抽屉。
  // 问了好几个栏目（或问全部）时不指定：指到哪一个都是替用户做选择。
  const section = !all && domains.length === 1 ? domains[0] : ''
  const refs = [...studentProfileRefs(students, section), ...classRefs(students, classKind)]
  /** @type {any[]} */
  const domainRefs = []
  const rowLimit = 8
  for (const s of students) {
    lines.push(`${s.name} · ${s.class || ''} · ${s.gender || ''}`)
    for (const key of domains) {
      const rows = (store[key] || []).filter((/** @type {any} */ r) => String(r.studentName || '') === String(s.name))
      const title = (/** @type {any} */ (RECORD_EDITOR_FIELDS)[key] && /** @type {any} */ (RECORD_EDITOR_FIELDS)[key].title) || key
      if (!rows.length) {
        // 点名了具体域但没有记录 —— 明说「暂无」，比悄悄跳过更像回事
        if (!all) lines.push(`【${title}】暂无记录`)
        continue
      }
      lines.push(`【${title}】共 ${rows.length} 条`)
      for (const r of rows.slice(0, rowLimit)) {
        lines.push(`· ${renderRecordRow(key, r)}`)
      }
      if (rows.length > rowLimit) lines.push(`…等 ${rows.length} 条，可在「${title}」页查看`)
      // 栏目入口：同一个栏目可能被多个学生各推一次，按 route 去重；
      // 上限单算（3 条），不与上面的人/班入口抢额度 —— 否则问两个学生时，
      // 栏目入口会被挤掉，反而少了"去看明细"的路
      const route = /** @type {any} */ (DOMAINS)[key] && /** @type {any} */ (DOMAINS)[key].route
      if (route && domainRefs.length < 3 && !domainRefs.some(r => r.route === route)) {
        domainRefs.push({ label: title, route })
      }
    }
  }
  refs.push(...domainRefs)
  return { lines, refs, containsNames: true, narratable: false, isEmpty: false }
}

/**
 * 同时命中档案字段与业务域（如「马娜的成绩和宿舍」）时，把两份草稿合并成一份。
 * records 的首行是姓名标识（info 里已有同一行）—— 去掉，避免姓名在同一个气泡里出现两次。
 */
/**
 * @param {any} info
 * @param {any} records
 */
export function mergeStudentDrafts(info, records) {
  const recLines = (records.lines || []).filter((/** @type {any} */ _, /** @type {any} */ i) => i !== 0)
  const refs = []
  const seen = new Set()
  for (const r of [...(info.refs || []), ...(records.refs || [])]) {
    if (!r || !r.route) continue
    // 去重键必须带上 studentId：两份草稿都对「张伟」给出 `{route:'/students'}`
    // 时按 route 去重会留下一条，而那是**哪一位**张伟要看 ref 里的人 ——
    // 不带 id 去重，两个学生的入口会互相顶掉，只剩一个看着像巧合。
    //
    // **不含 section**：一句问话同时问到字段和记录（「张伟的成绩和宿舍」）时，
    // 两份草稿给同一个人各带一个页签，留着两条同名入口只会让人在两个几乎
    // 一样的按钮之间猜。先到的（学生信息那份，落在「基础信息」）留下 ——
    // 一句问了两件事时，落到这个人的基本信息是个说得过去的中性选择。
    const k = `${r.route}|${r.studentId || ''}|${r.className || ''}`
    if (seen.has(k)) continue
    seen.add(k)
    refs.push(r)
  }
  return {
    lines: [...(info.lines || []), '', ...recLines],
    refs: refs.slice(0, 4),
    containsNames: true,
    narratable: false,
    isEmpty: false
  }
}

/**
 * 疑似"某某的信息/记录"问法但名单里查无此人 → 直接说清，不落兜底 help。
 * 前半是已知业务域词（如「心理的记录」）时放行给统计意图。
 *
 * ⚠️ 这个函数靠"的"前面那 2–4 个汉字猜人名，所以**任何"××的"都会被当成姓名**。
 * 加筛条件这一批之后，一句话里出现"××的"的机会变多了，于是撞出两个答非所问：
 *   「女生的成绩」→「没有找到叫「女生」的学生档案」
 *   「本月的谈话」→「没有找到叫「本月」的学生档案」
 * 两句都在回答"查无此人"，而用户问的是"这个范围的成绩/谈话"。所以认条件词必须放行，
 * 认法见下面 raws 那段。
 *
 * ⚠️ 加输出形态（3b）之后又冒出一整批同类的：问"换个视角看"的问法里必然带"××的"
 * （「各班的处分排名」「最近的成绩趋势」「男生和女生的成绩哪个好」），而"的"前面
 * 那几个字**恰恰是范围词** —— 界面实测四条全答"查无此人"。范围词的**形状**比词表稳，
 * 所以再补两条按结构放行的：以「各/每/最/这/那/本/上/下/近/所」打头的多字词
 * （各班、每班、最近、这个月、上周），以及含「男生/女生」的词（对比问法里会截出
 * "生和女生"这种半个词）。逐词登记的病是**漏一个才补一个**：补完"各班"，"最近的"
 * 又漏 —— 而每一次漏都是以一个很像回事的"查无此人"答非所问。
 */
/**
 * @param {any} question
 * @param {any} filters
 */
export function detectMissingStudent(question, filters) {
  const q = String(question || '')
  // 「家长电话」必须放在「电话」前面（放后面会被子串吃掉，永远匹配不上）
  const m = q.match(/([\u4e00-\u9fa5]{2,4})的(家长电话|电话|手机|身份证|学号|宿舍|住址|信息|资料|档案|处分|谈话|成绩|记录|家庭情况|紧急联系人|联系方式|联系方式)/)
  if (!m) return null
  const name = m[1]
  // 泛称词（毕业生/班级/专业…）不是人名，放行给统计意图
  if (/^(毕业生|毕业生们|学生|同学们|同学|班级|班里|全班|专业|年级|学院|学校|大家|所有人|全部|所有|全体)$/.test(name)) return null
  // 范围词 / 时间词（结构判据，理由见下面那段补注）
  if (/^(各|每|最|这|那|本|上|下|近|所)/.test(name)) return null
  // 「哪个班」「哪科」是**问形态的词**（「哪个班的成绩最好」= 按班级排名），
  // 补「哪」是这类里漏得最狠的一个：它不在上面那串里，于是一句最自然的
  // 排名问法被答成「没有找到叫「哪个班」的学生档案」。不能用词表 ——
  // 「哪门课」「哪一班」「哪几个班」都要一起放行，而它们的共同点只有字头。
  if (/^哪/.test(name)) return null
  if (/(男生|女生|男同学|女同学)/.test(name)) return null
  // 人名里不可能有"的"。这条不是补丁而是堵住上面那条正则的**滑动**：
  // `([一-龥]{2,4})的(档案…)` 在最左位置凑不出「关键字」时会往后挪一位再试，
  // 而 `的` 本身落在字符类里，于是挪出来的"名字"可以整个含 的：
  //   「已签约的学生的档案有哪些」→ 没有找到叫「约的学生」的学生档案
  //   「未认定的困难生的资料有哪些」→ 没有找到叫「的困难生」的学生档案
  // 两句都是用户最自然的问法，收到的却是一句"查无此人"。
  if (name.includes('的')) return null
  // 是筛条件的词（"本月""女生""九月份""班女生"…）也不是人名。
  // 判据不另立词表，直接用 queryFilters 抽出来的 raw —— 那是"哪些说法算条件"的
  // 同一处真相。另写一份必然漂移，漂移的表现就是某天又冒出
  // 「没有找到叫「本月」的学生档案」这种答非所问。
  const raws = (filters && filters.raw) || []
  if (raws.some((/** @type {any} */ w) => w && (name.includes(w) || w.includes(name)))) return null
  // known 词表必须把**两张**词表都算上：DOMAINS（域名词）与 STATUS_WORDS（状态词）。
  // 只查 DOMAINS 时，状态词在"的+域名词"句式里照样被当人名 —— 实测：
  //   「未上交的处分记录有哪些」→ 没有找到叫「未上交」的学生档案
  //   「预警中的谈话记录有哪些」→ 没有找到叫「预警中」的学生档案
  // 而这两句问的正是各域的状态筛选（见 STATUS_WORDS 那段注释）。
  const knownWords = new Set([
    ...Object.values(DOMAINS).flatMap(d => (d.words || []).map(w => String(w))),
    ...Object.keys(STATUS_WORDS),
    ...Object.values(STATUS_WORDS)
  ])
  if (knownWords.has(name)) return null
  return {
    lines: [`没有找到叫「${name}」的学生档案`, '请检查姓名是否准确，或先到「学生档案」录入后再问'],
    refs: [{ label: '学生档案', route: '/students' }],
    narratable: false,
    containsNames: false,
    isEmpty: true
  }
}

/**
 * 兜底建议按钮的净化：只收 `{label, text}` 两个字符串字段。
 *
 * 这排按钮会出现在**用户眼前**，而它的来源可能是一张按页面拼出来的清单 ——
 * 形状不对的条目宁可不显示，也不要渲染出一个点不动的空按钮。

/**
 * 兜底：**不假装理解**，也不把用户指向不存在的功能。
 *
 * @param {Array<{label:string,text:string}>} [suggest] 可点的后续问法（按当前页面给）。
 *   不传就退回通用清单 —— 兜底是**最需要有出口**的一种回答，让按钮随页面变好，
 *   但绝不能因为"调的人没传"就变成一句光秃秃的"我答不了"。
 * @param {boolean} [clarify] 泛问（而非跑题）时，第一行改成邀请用户说清要问哪件事
 */
export function buildHelp(suggest, clarify) {
  return {
    suggest: pickSuggest(suggest).length ? pickSuggest(suggest) : DEFAULT_QUICK_ASKS,
    clarify: !!clarify,
    // 批次 4：从 5 行压到 2 行 —— 以前这面"答不了"的字牌太长太机械，
    // 用户看到的是说明书而不是一句话。保留两条锚（"还答不了" / "我能直接答"，
    // 各有测试钉住），其余压进一句。
    lines: clarify
      ? [
          '这个问题我暂时还答不了，你是想问哪方面？',
          '带上姓名或班级就行，比如「马娜的电话」；也可以一句话问几件事，比如「成绩和考勤都怎么样」。'
        ]
      : [
          '这个问题我暂时还答不了。',
          '我能直接答本机数据：学生、成绩、考勤、谈话、预警、待办和就业。'
        ],
    refs: [],
    narratable: false
  }
}

/**
 * 「答不了」是哪一种 —— 话术与**按钮给不给**都从这里推，调用方不再自己判一次状态。
 *
 * 分开的理由：同一个"答不了"有三种原因，而其中只有两种该给「看档位对比」。
 * 让 chatSession 另写一遍 `state === 'loading' || state === 'idle'` 判断，
 * 就是两处各存一份分类，改文案的人不会记得去改按钮条件 —— 于是"模型还在加载"
 * 的气泡下面会挂一个档位入口（说的是"等一下"，给的却是"换个档位"）。
 *
 * @param {string} modelState idle|loading|ready|generating|failed|noModel|unavailable
 * @returns {'wait'|'missing'|'tooHard'|''} 空串 = 这轮不该提档位（含网页预览）
 */
export function tierGapKind(modelState) {
  const state = String(modelState || '')
  // 认不出的状态（含 ''）与网页预览：宁可不说，也不说错
  if (!state || state === 'unavailable') return ''
  if (state === 'loading' || state === 'idle') return 'wait'
  if (state === 'noModel' || state === 'failed') return 'missing'
  if (state === 'ready' || state === 'generating') return 'tooHard'
  return ''
}

/**
 * 「答不了」该给用户哪条出路 —— **这一条决定按钮点下去是"下载模型"还是"看档位对比"**。
 *
 * 起因是一个真实且很贵的错：用户装了较小的本地模型，问了个复杂问题答不了，
 * 界面说"升级到专业版就能下载更大的本地模型" —— 可他**根本不用升级**，
 * 他手里的档位本来就允许下载增强档/强力档，缺的只是"没下载"。
 * 一句指错路的话，要么让用户白花钱，要么让他以为这软件就到这儿了。
 *
 * 所以 `tooHard`（模型好好的还是答不了）必须再分两种：
 *   · **本机装的模型 < 当前档位能下到的最大模型** → `download`：他自己点两下就能解决；
 *   · 已经装到这一档的上限 → `upgrade`：那才是"要更强的模型得先升级档位"。
 *
 * ⚠️ `@param {object} [ctx]` 那一行**不能省**（省了 TS 报 8032），而下面**读到的每个
 * 子字段都必须列出来**：TS 会用这些 `ctx.xxx` 合出一个形状当函数体的参数类型 ——
 * 只写 `ctx.modelTierId` 而函数体里读 `c.modelState`，就会报"属性不存在"。
 *
 * @param {object} [ctx]
 * @param {string} [ctx.modelState] ready|generating|loading|idle|failed|noModel|unavailable
 * @param {string} [ctx.tierId] 当前授权档位 id（判"这一档最多能下到哪一档"）
 * @param {string} [ctx.modelTierId] **本机当前加载**的模型档位 id（plus/strong）
 * @returns {'wait'|'download'|'upgrade'|''} 空串 = 这轮不该提（含网页预览、认不出的状态）
 */
export function tierGapRemedy(ctx) {
  const c = ctx || {}
  const kind = tierGapKind(String(c.modelState || ''))
  if (!kind) return ''
  if (kind === 'wait') return 'wait'
  // 一个模型都没装/加载失败：有模型权限就去下载；基础版没有模型权限，只能升级。
  if (kind === 'missing') return maxModelTierFor(String(c.tierId || '')) ? 'download' : 'upgrade'
  const cur = modelTierIndex(String(c.modelTierId || ''))
  const cap = modelTierIndex(String(maxModelTierFor(String(c.tierId || '')) || ''))
  if (cur >= 0 && cap > cur) return 'download'
  if (cur < 0 && cap >= 0) return 'download'
  return canUpgradeToBiggerModel(String(c.tierId || '')) ? 'upgrade' : ''
}

/**
 * 升级档位之后**真的**能拿到更大的模型吗（旗舰档之上没有更大的了）
 * @param {any} tierId
 */
function canUpgradeToBiggerModel(tierId) {
  if (!TIER_IDS.includes(String(tierId || ''))) return false
  const cap = modelTierIndex(maxModelTierFor(tierId))
  const best = modelTierIndex(maxModelTierFor('flagship'))
  if (cap < 0) return best >= 0
  return cap >= 0 && best > cap
}

/**
 * 答不上来时的「模型 / 能力」话术（2026-10-20 起：对话回答**不再出现"升级模型/升级档位"话术**）。
 *
 * 此前的版本会在答不了时把原因指向档位或模型（"太复杂的问题，当前档位回复不了"、
 * "升级到标准版就能下载更大的本地模型"、"换更强的模型试试"），并挂「看档位对比」
 * /「去下载」出口。2026-10-20 按用户要求全部移除：能力边界如实交代，但不把用户往
 * 升级/换模型上引。
 *
 * 现在只区分三种情况，且都不再点名档位：
 *   · 模型还在加载（loading/idle）→ "稍等一下再问一次"（指错路类问题没了：不再说档位）；
 *   · 没装 / 加载失败（noModel/failed）→ 引导去设置里下载或启用（功能性引导，非升级推销）；
 *   · 模型好好的还是答不了（ready/generating）→ "这类问题暂时没答上来"，建议拆小/补条件。
 *
 * 判据（tierGapKind）与出口推导（tierGapRemedy）仍保留在数据层（chatSession 会算出
 * tierGapAction 供排查/埋点），但**界面不再渲染任何升级/档位出口**（见 AiChatPanel）。
 *
 * @param {object} [ctx]
 * @param {string} [ctx.modelState]  ready|generating|loading|idle|failed|noModel|unavailable
 * @returns {string[]} 追加到答案末尾的行；空数组 = 这轮不该提
 */
export function tierGapLines(ctx) {
  const c = ctx || {}
  const kind = tierGapKind(String(c.modelState || ''))
  if (kind === 'wait') {
    return ['本地模型还在加载，稍等一下再问一次。']
  }
  if (!kind) return []
  if (kind === 'missing') {
    return [
      '本地模型还没就绪，这类问法暂时还答不了。',
      '可以去设置里「模型与联网」下载或启用。'
    ]
  }
  // 模型正常但答不上来：如实说明，不指向档位、不建议换模型（2026-10-20 用户要求）。
  return [
    '这类问题暂时没答上来。',
    '把问题拆小一点，或补上班级、时间这类条件再问一次。'
  ]
}
/**
 * 指代不明的澄清：原句里有人称代词（他/她/这位…）但没落到任何学生。
 * 不甩能力清单，直接把问题收窄到"你指的是谁" —— 这才是用户想要的下一步。
 * @param {string} pronoun 原句里的指代词（如「他」）
 * @param {Array<{label:string,text:string}>} [suggest] 可点问法（随页面）
 */
export function buildClarifyPerson(pronoun, suggest) {
  return {
    suggest: pickSuggest(suggest).length ? pickSuggest(suggest) : DEFAULT_QUICK_ASKS,
    clarify: true,
    lines: [
      `你说的「${pronoun}」指哪位学生？`,
      '说全名（如「张伟的电话」），或「班级+姓」（如「24安全1班的张同学」），我就能直接查'
    ],
    refs: [],
    narratable: false,
    containsNames: false
  }
}
