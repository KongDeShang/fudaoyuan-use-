/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 确定性层（规则引擎算数字）
 *
 * 这一层是两层架构里的**第一层**，也是整个 AI 助手的地基：
 * 它只做本机数据的统计，不猜、不编、不联网。模型的活儿是把这里算出来的
 * 结论改写成通顺中文（第二层），**不是**替这里做判断。
 *
 * ── 输出契约（两层之间的接口，改之前先看这里）──────────────────
 *   {
 *     id,          // 主意图标识，如 'scores'（合并作答时是第一个命中的那个）
 *     ids,         // **所有**命中的意图标识（顺序即展示顺序）—— 单意图时为 [id]。
 *                  //   评测集据此断言"这一句到底答了哪几个域"，比标题字符串稳。
 *     title,       // 人类可读标题（合并作答时是各意图标题用「 · 」连起来）
 *     text,        // 展示文本，逐行（'\n' 分隔），可能含项目符号
 *     plain,       // 纯文本单段（'；' 分隔）——**第二层数字白名单的唯一来源**
 *     numbers,     // extractNumbers(plain)，供调用方直接断言
 *     refs,        // [{ label, route }] 指向真实存在的页面
 *     narratable,  // 是否适合送进叙述层（见下）
 *     containsNames, // 结论里是否出现了真实姓名（界面据此选回退文案）
 *     isEmpty      // 是不是"暂无数据"这一类回答
 *   }
 *
 * text 与 plain **由同一组 lines 派生**，所以数字集合由构造保证一致，
 * 不会出现"展示里有、白名单里没有"（那会让数字校验误杀自己的正确答案）。
 * 别改成分别拼字符串。
 *
 * ── narratable 为什么必须存在 ──────────────────────────────────
 * narrateValidators 里 `normalizeNarrated` 有一条 `[一二三四五六七八九十]{1,3}[、.．]`
 * 清洗规则，在**姓名密集**文本里会误伤（"丁一、李四" → "丁李四"）。
 * 所以凡是**结论里带了真实姓名**的回答，一律 narratable: false，
 * 由界面直接展示规则层原文 —— 叙述是锦上添花，改坏内容不是。
 *
 * ── 复用了谁的口径 ────────────────────────────────────────────
 * · alertRules.buildContext(store)：考勤（monthAttendanceRate / consecutiveAbsent）、
 *   成绩不及格、谈话间隔。**不自己重算** —— 那会立刻和告警规则对不上。
 * · alertRules.scanAlerts(store)：规则告警，含 severity。
 * · 各视图里的私有 computed 不能 import，按它们的**原表达式**在这里重算，
 *   并在注释里标出处；凡是与视图口径不同的地方都显式写明原因。
 */
import { DOMAINS, termsToRegex } from '../utils/ai/entities'
import { buildModuleExport, extractModuleId } from './moduleExport'
import { buildAlertPanel } from './alertPanel'
import { buildLogs } from '../utils/ai/logsPanel'
import { buildDrafts } from './draftsPanel'
import { buildDataHealth } from './dataHealth'
import {
  extractQueryFilters, studentLookup, classTokens,
  extractStudentFilters, extractStatusFilter
} from '../utils/ai/queryFilters'
import { parseShape, SHAPE_LABELS } from '../utils/ai/queryShape'
import { shapeNoteLines, reconcileFilters, reconcilePerCapitaFilters } from '../utils/ai/answerShape'
// 档位表（批次 0）。这里只读它的一句话，不自己编——开关一改，两处一起改
import { buildPolicyAnswer } from '../utils/ai/policy'
// 批次七 · 7D：政策库检索（要点逐字摘录 + 出处可点开原件）
import { buildPolicyLibraryAnswer, buildPolicyMissAnswer } from '../utils/ai/policyLibrary'
import {
  extractStudentName, fuzzyStudentMatch,
  matchedStudentFields, buildStudentInfoAnswer
} from '../utils/ai/studentQuery'
// 2.6：每条回答底部挂「可以再问我…」的延伸问法（纯函数，见文件头）
import { followUpsFor, studentFollowUps } from '../utils/ai/answerFollowups'
// 批次 8：常问记忆进追问候选（只读 settings.aiMemory，不改任何东西）
import { readMemory } from '../utils/ai/memory'
// 批次 1：寒暄/能力/班级数/身份/时间 的基础问题秒答（零模型）
import { quickAnswer } from '../utils/ai/quickAnswers'
import { findUncoveredClauses } from '../utils/ai/compoundQuestion'
import { buildFailureGuide, findUnresolvedClass } from '../utils/ai/failureGuide'
import { FAILURE_CODES } from '../utils/ai/failureReason'

// ── 拆出去的三块 ──────────────────────────────────────────
// 装配口与公共小工具（assembleAnswer / maskName / nameList…）
import { assembleAnswer, pickSuggest } from '../utils/ai/answerDraft'
// 筛选能力表与应用/回显（FILTER_SPECS / withFilterLines…）
import { STATUS_WORDS, withFilterLines } from '../utils/ai/answerFilters'
// 各域 builder 与意图表要用到的几个辅助函数
import {
  buildStudents, buildScores, buildPsych, buildAttendance, buildGraduate,
  buildTalks, buildTasks, buildWarnhelp, buildFocus, buildAlerts, buildBrief, buildTimetable,
  buildCourses,
  buildWorkSummary, buildSummary, buildOverview, makeCountBuilder, buildHelp, buildClarifyPerson,
  isStudentFilterQuery, mergeStudentDrafts, buildStudentRecordsAnswer, detectMissingStudent
} from './answerBuilders'

// 原来的导出面照旧可用：外部（含测试）继续从 './ai/answer' 取这些名字
export { ANSWER_CONTRACT_VERSION, maskName, assembleAnswer } from '../utils/ai/answerDraft'
export { FILTER_SPECS } from '../utils/ai/answerFilters'
export { isPsychCrisis, isPsychWatch } from '../utils/psych'


/**
 * 这句问法是"没头没尾"还是"跑题"。
 *
 * 两者都答不了，但该说的话不一样：
 *   · 「我该怎么办」「这学期情况如何」——**用户想问的是这摊工作里的事**，只是没说清是哪一件。
 *     他需要的是"你是想问哪方面"，不是一份十四行的能力清单。
 *   · 「今天天气怎么样」——**跟这个系统没关系**，再追问哪方面也没用，
 *     直接说清"我能做什么"更省事。
 *
 * 判据刻意窄：只认那些**自己成不了问题**的泛问词。宽一点（比如一见到「情况」就算泛问）
 * 会把「请假情况」这种能答的问法也卷进来 —— 而那种问题根本走不到这里，所以宁可窄。
 *
 * 特别注意**不能收「怎么样」**：它看着最像泛问词，可「今天天气怎么样」这种
 * 跟本系统毫无关系的问句也带着它。收了它，用户问天气时收到的就是
 * "你是想问哪方面？"—— 而正确的回答是"这件事我这儿没有"。
 * 「怎么办」比自己成不了句（我该怎么办），「情况如何」也悬空（这学期情况如何），
 * 这才是"想问本系统的事、只是没说清是哪件"的形状。
 */
const VAGUE_PATTERNS = /(怎么办|咋办|怎么弄|怎么处理|情况如何|帮我看看|帮我查查|看看有什么|有什么要注意|有没有需要)/

/**
 * 形态没放开时补在末尾的那一句。
 *
 * **必须说**：不说的话，用户收到的就是一份普通概览，和"他没问排名"时长得一模一样 ——
 * 他只会以为 AI 没听懂，然后换个说法再问一遍，再收到同一份概览。
 * 2026-10-20 起：如实说"当前版本没有这个视角"，**不再说"升级后就能"**（对话回答
 * 不出现升级/档位话术）。视角名从 SHAPE_LABELS 取，也不另写一份。
 */
/**
 * 当前条件下"应该在册"的学生 —— 人均形态拿它当分母的对照。
 *
 * 只按**班级 / 性别**收窄，不按状态、不按时间：后两者筛的是**记录**，不是人
 * （"不及格的成绩"筛完，学生还是那些人）。不收窄班级/性别的话，
 * 一句"24安全1班每人平均几门不及格"会拿全年级的名册去比，
 * 报出一个凭空的缺口（"另有 200 人没有记录"）。
 */
/**
 * @param {any[]} students
 * @param {any} filters
 */
function rosterFor(students, filters) {
  if (!filters || (!filters.class && !filters.gender)) return students
  return students.filter(s => s
    && (!filters.class || String(s.class || '') === String(filters.class))
    && (!filters.gender || String(s.gender || '') === String(filters.gender)))
}

function shapeGateNote() {
  return `当前版本没有按人/按班摊开看（${SHAPE_LABELS.percapita}、${SHAPE_LABELS.rank}这类视角），上面答的是概览。`
}

/** @param {any} question */
export function looksVagueQuestion(question) {
  return VAGUE_PATTERNS.test(String(question || ''))
}

/* ────────────────────────────── 意图表 ────────────────────────────── */

/**
 * 意图表。匹配用的词全部来自 `entities.js` 的同义词表 —— 这里只写"谁先谁后"和"怎么算"。
 *
 * 顺序即优先级：**具体的在前，宽泛的在后**。顺序在两个地方起作用：
 *   1. `broad: true` 的意图（overview / summary）只在**没有具体意图命中**时才用 ——
 *      否则「学业预警的学生有几个」会顺带把"在册学生 4 名"也塞进结论，答非所问。
 *   2. 合并多个意图时，第一个命中的当主意图，它的 id 就是这次回答的 id。
 * 已知的判定要点：
 *   · 「重点关注」必须排在 alerts 之前，否则会被「风险」之类先截走
 *   · 「预警」归 warnhelp（那是一个真实页面），「告警/提醒/风险」归 alerts（规则引擎）
 *   · overview 只认「人数/班级/学生」，**不认「多少」** —— 认了的话「有多少待办任务
 *     逾期了」会同时命中 overview，白搭一段班级概况。宽泛词要收窄，不是靠压制。
 */
const INTENTS = [
  // 学生档案筛选：match 是函数（要同时看"有没有属性词"和"有没有学生语境"），
  // 排在记录域意图之前 —— 属性词（党员/贫困/团支书）也会命中别的域，学生语境
  // 在时按学生档案答，否则才轮到那些域
  { id: 'students', title: '学生档案筛选', match: (/** @type {any} */ q, /** @type {any} */ students) => isStudentFilterQuery(q, students), build: buildStudents },
  { id: 'courses', title: '课程情况', match: termsToRegex(DOMAINS.courses.words), build: buildCourses },
  { id: 'scores', title: '成绩分布', match: termsToRegex(DOMAINS.scores.words), build: buildScores },
  { id: 'psych', title: '心理摸排', match: termsToRegex(DOMAINS.psych.words), build: buildPsych },
  { id: 'attendance', title: '考勤情况', match: termsToRegex(DOMAINS.attendance.words), build: buildAttendance },
  { id: 'graduate', title: '毕业去向', match: termsToRegex(DOMAINS.graduate.words), build: buildGraduate },
  { id: 'talks', title: '谈话与回访', match: termsToRegex(DOMAINS.talks.words), build: buildTalks },
  { id: 'tasks', title: '待办任务', match: termsToRegex(DOMAINS.tasks.words), build: buildTasks },
  { id: 'timetable', title: '课表查询', match: termsToRegex(DOMAINS.timetable.words), build: buildTimetable },
  { id: 'warnhelp', title: '学业预警', match: termsToRegex(DOMAINS.warnhelp.words), build: buildWarnhelp },
  // 预警规则面板（模块 4）：规则的"定义清单" —— 排在 warnhelp / alerts 之前，
  // 「预警规则」里的'预警'与'规则'分别会被那两域截走，面板必须先接
  { id: 'alertpanel', title: '预警规则面板', match: termsToRegex(DOMAINS.alertpanel.words), build: buildAlertPanel },
  // 工作总结 / 工作重点（P0-1）：聚合考勤/谈话/预警/任务/班会，比 summary 更具体。
  // 排在 focus 之前 —— "工作重点"里的'重点'会命中 focus 词表，两个意图同时命中时
  // 由更具体的 worksummary 主导（primary 取第一个）。match 用函数排除「重点关注」的
  // 学生语境（那是 focus 的问法），避免「重点关注的学生」被工作总结抢走
  { id: 'worksummary', title: '工作总结', match: (/** @type {any} */ q, /** @type {any} */ students) => {
    if (!termsToRegex(DOMAINS.worksummary.words).test(q)) return false
    if (/重点(关注|学生|人群|名单)/.test(q)) return false
    return true
  }, build: buildWorkSummary },
  { id: 'focus', title: '重点学生', match: termsToRegex(DOMAINS.focus.words), build: buildFocus },
  { id: 'alerts', title: '规则告警', match: termsToRegex(DOMAINS.alerts.words), build: buildAlerts },
  // 工作简报（任务 4）：时段可选，多域汇总 —— 排在 summary 之前且非 broad，
  // "本周工作简报"命中 brief，"工作总结"仍落 summary
  { id: 'brief', title: '工作简报', match: termsToRegex(DOMAINS.brief.words), build: buildBrief },
  // ── 以下各域只报条数与涉及人数（口径未登记，见 makeCountBuilder 注释）──
  // stay 排在 dorm 之前：'校外住宿' 里含 '住宿'，虽然 dorm 已把 '住宿' 从词表拿掉，
  // 顺序仍按"更具体的域在前"摆，免得日后有人往 dorm 加回 '住宿' 时无声地改变归属
  { id: 'stay', title: '校外住宿', match: termsToRegex(DOMAINS.stay.words), build: makeCountBuilder('stay') },
  { id: 'dorm', title: '宿舍管理', match: termsToRegex(DOMAINS.dorm.words), build: makeCountBuilder('dorm') },
  { id: 'leave', title: '假期动向', match: termsToRegex(DOMAINS.leave.words), build: makeCountBuilder('leave') },
  { id: 'pcontact', title: '家长联系', match: termsToRegex(DOMAINS.pcontact.words), build: makeCountBuilder('pcontact') },
  { id: 'discipline', title: '记过处分', match: termsToRegex(DOMAINS.discipline.words), build: makeCountBuilder('discipline') },
  { id: 'honor', title: '评优榜样', match: termsToRegex(DOMAINS.honor.words), build: makeCountBuilder('honor') },
  { id: 'finance', title: '家庭困难', match: termsToRegex(DOMAINS.finance.words), build: makeCountBuilder('finance') },
  { id: 'party', title: '党团发展', match: (/** @type {any} */ q, /** @type {any} */ students) => {
    if (!termsToRegex(DOMAINS.party.words).test(q)) return false
    // 「班里有几个团员/党员」由学生档案政治面貌筛选答（students 意图更具体），
    // party 只接不带学生语境的说法（「有多少党员」「入党积极分子有几人」）
    const stu = extractStudentFilters(q, students)
    if (stu && (stu.political || stu.role)) {
      const hasCls = classTokens(q, students).length > 0
      if (hasCls || /班里|班中|学生|名单/.test(q)) return false
    }
    return true
  }, build: makeCountBuilder('party') },
  { id: 'org', title: '班团组织', match: termsToRegex(DOMAINS.org.words), build: makeCountBuilder('org') },
  { id: 'safety', title: '安全事件', match: termsToRegex(DOMAINS.safety.words), build: makeCountBuilder('safety') },
  { id: 'comp', title: '科创竞赛', match: termsToRegex(DOMAINS.comp.words), build: makeCountBuilder('comp') },
  { id: 'meeting', title: '主题班会', match: termsToRegex(DOMAINS.meeting.words), build: makeCountBuilder('meeting') },
  // 操作日志（模块 5）：查询 store.logs 的时间线视图
  { id: 'logs', title: '操作日志', match: termsToRegex(DOMAINS.logs.words), build: buildLogs },
  // 写入草稿（模块 6）：被取消/未通过的写提案暂存清单
  { id: 'drafts', title: '写入草稿', match: termsToRegex(DOMAINS.drafts.words), build: buildDrafts },
  // 模块级导出（模块 7）：按栏目导出 CSV，记录行带学生标识
  {
    id: 'moduleexport', title: '模块导出',
    match: termsToRegex(DOMAINS.moduleexport.words),
    build: (/** @type {any} */ store, /** @type {any} */ opts) => buildModuleExport(store, { ...(opts || {}), moduleId: extractModuleId((opts && opts.question) || '') })
  },
  // 数据体检（模块 3）：跨域检查数据缺口，derived 现算 —— 排在末尾，
  // 不跟任何具体域抢词（'数据健康' 里的 '健康' 不该把心理摸排截走）
  { id: 'datahealth', title: '数据体检', match: termsToRegex(DOMAINS.datahealth.words), build: buildDataHealth },
  { id: 'alumni', title: '往届毕业生', match: termsToRegex(DOMAINS.alumni.words), build: makeCountBuilder('alumni') },
  { id: 'summary', title: '本月总结', match: termsToRegex(DOMAINS.summary.words), build: buildSummary, broad: true },
  { id: 'overview', title: '班级概况', match: termsToRegex(DOMAINS.overview.words), build: buildOverview, broad: true }
]

/**
 * 已接入的意图名单（id 集合）。
 * 导出是为了让"词典里的 askable 域"与"意图表"能对得上 —— 两边一旦分叉，
 * 就会出现"标了可问却永远答不出"或"能答却没在词典里"的静默缺口。
 */
export const INTENT_IDS = INTENTS.map(i => i.id)

/**
 * 已接入意图的**用户视角标题**（2.3.1 · 能力边界）。
 * 与 INTENT_IDS 同源：AI 助手欢迎块的「我能做什么」直接由这张表生成，
 * 加了新意图这里自动多一项，不用再手工同步一份清单。
 */
export const INTENT_TITLES = INTENTS.map(i => i.title)

/**
 * 把多个意图的草稿并成一份。
 *
 * 关键约束：**必须在草稿层合并，不能各自 assemble 完再拼字符串**。
 * 一旦两段 text/plain 各自成型再拼，`plain` 就不再是 text 的唯一来源，
 * 数字白名单会漏掉后一段（见文件头的输出契约）。
 *
 * narratable / containsNames 取**合成语义**而不是 AND/OR 拍脑袋：
 *   · 任何一段带真实姓名 → 整份 containsNames（进而 assemble 会把 narratable 压成 false）
 *   · 任何一段显式 false → 整份不可叙述（叙述层宁可不碰，也不能只改一半）
 *   · 全部为空 → 才算 isEmpty（一段有数据一段没数据时，正是要说清
 *     "这个域暂无记录 + 那个域有 N 条"，不该整体报"暂无数据"）
 */
/** @param {any} parts */
function mergeDrafts(parts) {
  const lines = []
  const refs = []
  const cards = []
  const seen = new Set()
  for (const { draft } of parts) {
    for (const l of draft.lines || []) lines.push(l)
    // 卡片按栏目顺序排开（一句话问到几个栏目时，每个栏目各一张）。
    // **不去重**：两张卡片标题一样不代表数据一样，合掉会少画一个栏目。
    for (const c of draft.cards || []) cards.push(c)
    for (const r of draft.refs || []) {
      // 去重键含 studentId / className（批次一）：一个意图给「打开 张伟 的档案」、
      // 另一个给「打开 李娜 的档案」，只按 route|label 去重时两者 label 不同不会撞，
      // 但同一个学生被两个意图各推一次时该合 —— 而两个**不同**学生被合成一条，
      // 就是把其中一个人的入口吃掉了。带上身份，两种情形都判得对。
      const k = `${r && r.route}|${r && r.label}|${r && r.studentId}|${r && r.className}`
      if (seen.has(k)) continue
      seen.add(k)
      refs.push(r)
    }
  }
  // 换了视角的话，是换成了哪一种（3c-3）。多栏目合并时形态是同一个，取第一个
  // 生效的即可 —— 一段都没生效（都答不了这个形态）时是 null，"当前视角"就不算数
  const shaped = parts.find((/** @type {any} */ p) => p.draft.shapeMode)
  return {
    lines,
    refs,
    cards,
    shapeMode: shaped ? shaped.draft.shapeMode : null,
    narratable: parts.every((/** @type {any} */ p) => p.draft.narratable !== false),
    containsNames: parts.some((/** @type {any} */ p) => !!p.draft.containsNames),
    isEmpty: parts.every((/** @type {any} */ p) => !!p.draft.isEmpty)
  }
}

/** 跑一个意图，把它算崩的情形包成如实说明（不回退成胡编） */
/**
 * @param {any} intent
 * @param {any} store
 * @param {any} opts
 */
function runIntent(intent, store, opts) {
  try {
    return intent.build(store, opts)
  } catch (err) {
    return { lines: [`统计${intent.title}时出错了：${err.message}`], refs: [], narratable: false }
  }
}

/**
 * 主入口：把一句自然语言问题变成确定性结论。
 *
 * **多意图**：一句话可以同时问到好几件事（"成绩和考勤怎么样"），所以这里不再命中
 * 即返回，而是收齐所有命中的意图再合并。宽泛意图（broad）除外 —— 只要有具体的
 * 命中就不带它们，理由见意图表注释。
 *
 * @param {string} question 用户原话
 * @param {any} store appStore 实例
 * @param {object} [options]
 * @param {Date} [options.now] 注入"现在"，让涉及日期口径的结论可测（默认取系统时间）
 * @param {Object} [options.filters] 预抽好的筛条件（不传则从 question 里抽），测试用
 * @param {{advancedQuery?:boolean}} [options.features] 档位放开的能力（见下面 advancedOff）：
 *   不传 = 全都放开（单测与评测集走的正是这一条）
 * @param {Object} [options.shape] 引擎抽到的视角（一般由本函数自己抽，测试里可直接给）
 * @param {any} [options.context] 当前工作上下文（班级 / 学生 / 学期），只用于失败引导的指代承接
 * @param {Function} [options.lookup] 记录→班级/性别的查表函数（不传则按 store 建一份）
 * @param {any} [options.roster] 人均形态的分母对照（不传则按在册名册算）
 * @param {Array<{label:string,text:string}>} [options.suggest] 落回兜底时给的可点问法，
 *   由调用方按**当前页面**给出（见 utils/ai/pageContext.js）。传空就用通用清单。
 *   这一层不认识路由，也不该认识 —— 路由是界面的事，这里只负责把给它的东西放上去。
 * @returns {ReturnType<typeof assembleAnswer>}
 *   （原来这里写的是 `assemble` —— 那是改名前的旧名字，函数早就叫 assembleAnswer 了。
 *   类型检查把它当成一个不存在的标识符报了出来：**JSDoc 里的名字也会过时**。）
 */
export function answerQuestion(question, store, options = {}) {
  let q = String(question || '')
  const s = store || {}
  // 隐私开关已删除：姓名一律不脱敏（数据纯本机）。参数保留仅为兼容旧调用。
  const now = options.now || new Date()
  // 基础问题秒答（你好/你能干什么/我带了几个班/我是谁/现在几点）：
  // 纯本地零模型，命中即返回，不进意图表、不进 help 兜底。
  const quick = quickAnswer(q, s, now)
  if (quick) return quick
  let classTok = classTokens(q, s.students || [])
  // 指代班级（「这个班」「两个班」）但没有当前班级范围：先问清是哪一班，
  // 不要把它当成"不存在的班级"或直接甩能力清单。
  const deicticClass = /这个班|那个班|本班|我们班|咱们班|两个班|2个班/.test(q)
  const classNames = [...new Set((s.students || []).map((/** @type {any} */ x) => String(x && x.class || '').trim()).filter(Boolean))].slice(0, 4)
  const scopedClass = String((options.context && options.context.className) || '').trim()
  // 已经选了工作范围时，把「这个班/本班/我们班」落成具体班名：
  // 后面的取数、辨班和复合问题拆分都读这一句，不能只让澄清分支知道上下文。
  if (scopedClass && /这个班|本班|我们班|咱们班/.test(q)) {
    q = q.replace(/这个班|本班|我们班|咱们班/g, scopedClass)
    classTok = classTokens(q, s.students || [])
  }
  if (deicticClass && !scopedClass && !classTok.length && classNames.length) {
    return assembleAnswer('help', '先确认班级', {
      lines: [
        /两个班|2个班/.test(q) ? '你想比较哪两个班？' : '你说的“这个班”具体是哪一班？',
        '可以直接说班级名，或先在顶部切换工作范围。'
      ],
      suggest: classNames.map(c => ({ label: c, text: c })),
      clarify: true,
      narratable: false
    })
  }
  const unresolvedClass = findUnresolvedClass(q, s)
  const failureDraft = (/** @type {any} */ guide, extra = {}) => {
    const pageSuggest = pickSuggest(/** @type {any} */ (options.suggest)).slice(0, 1)
    const guideSuggest = guide.code === FAILURE_CODES.unparsed && pageSuggest.length
      ? []
      : pickSuggest(guide.suggest).slice(0, 1)
    return assembleAnswer('help', '我没完全接住', {
      lines: guide.lines,
      suggest: guideSuggest.length ? guideSuggest : pageSuggest,
      // 失败引导最多只留一个下一步；显式关闭通用清单回填，避免又长出一排按钮。
      suppressSuggest: true,
      clarify: looksVagueQuestion(q) || guide.code === FAILURE_CODES.missingContext,
      narratable: false,
      tierGap: guide.code === FAILURE_CODES.capabilityGap,
      failureGuide: guide,
      ...extra
    })
  }
  if (/读取失败|模型没|模型还没|模型卡|模型好没好|卡住|没回答|重新试|接口失败/.test(q)) {
    const code = /模型|加载|卡住/.test(q) ? FAILURE_CODES.modelNotReady : FAILURE_CODES.toolFailed
    return failureDraft(buildFailureGuide({
      code,
      question: q,
      store: s,
      context: options.context || {}
    }), { tierGap: false })
  }
  if (unresolvedClass && classTok.length === 0) {
    return failureDraft(buildFailureGuide({
      code: FAILURE_CODES.classNotFound,
      question: q,
      store: s
    }))
  }
  // 筛条件从**用户原话**里抽，与命中哪个意图无关 —— 先抽再分发。
  // 抽不出来的项一律为 null（宁可按全量答，也不猜一个条件出来）。
  const baseFilters = options.filters || extractQueryFilters(q, { students: s.students || [], now })
  // 1b：状态 / 等级条件（"未完成的任务 / 高危的心理记录 / 校级的荣誉"）。
  // 全域词表抽**一个**最长命中；某个域用不用得上由 FILTER_SPECS.dims 裁，
  // 用不上的会在回答里明说（filterNotesFor），不会静默忽略。
  const statusF = extractStatusFilter(q, STATUS_WORDS)
  const filters0 = statusF ? { ...baseFilters, status: statusF } : baseFilters
  // 输出形态（排名/分组/趋势/对比）同样从原话里抽，抽不到就是 null ——
  // 没有形态词的老问法因此**逐字不变**（见 answerShape.withShape）。
  // classTokens 一并传下去：对比要的是**两个**班，而筛条件只取第一个。
  // now 同理 —— 环比/同比的两个区间要按"现在是几月"才能算出来
  const rawShape = options.shape !== undefined
    ? options.shape
    : parseShape(q, { classTokens: classTok, now })
  // 档位门控（批次二 · ai.advancedQuery）：排名 / 人均 / 分组 / 趋势 / 对比这一整套
  // 「换个视角看同一批数据」属于标准版起的功能。门控放在**引擎入口**，不放各 build 里 ——
  // 形态是一层视角，关掉它就该整个退回概览（也就是这一批之前那个答案），
  // 而不是留下半截形态。`options.features` 不传 = 全都放开（单测、评测集走的正是
  // 这一条，所以没有一处老测试会因为这次改动变红），传了才判。
  const advancedOff = !!(options.features && options.features.advancedQuery === false)
  const shape = advancedOff ? null : rawShape
  const shapeBlocked = advancedOff && !!rawShape
  /** 形态被档位挡下时补一句 —— 不能默默少掉一层视角（见 shapeGateNote） */
  const gate = (/** @type {any} */ draft) => (shapeBlocked && draft
    ? { ...draft, lines: [...(draft.lines || []), shapeGateNote()] }
    : draft)
  const opts = {
    // 这里原本放着 `maskNames: false` 之类的默认值 —— 已经没有"隐私开关"这回事了
    // （姓名一律不脱敏，数据纯本机），留着这样一个**没人读的字段**只会让后来的人
    // 以为"开关还在、只是默认关着"，从而把它重新接回界面。删掉。
    // 旧调用仍可传 options.maskNames，它不会报错，也不会改变任何行为。
    suggest: null,
    ...options,
    // 模块导出等意图需要读原文来识别目标模块
    question: q,
    // 对比的两侧和筛条件抢同一个维度时，维度让给对比（见 reconcileFilters）
    filters: reconcilePerCapitaFilters(shape, reconcileFilters(shape, filters0)),
    shape,
    now,
    // 记录 → 班级 / 性别 的查表函数。在这里建好一次、随 opts 带下去，
    // 而不是让每个 build 函数各建一份（13 个域就是 13 遍全表扫描）
    lookup: options.lookup || studentLookup(s),
    // 人均形态的分母对照（见 rosterFor）。放在这里建一次，随 opts 带下去 ——
    // 每个 build 各建一份就是每个域扫一遍全表名册
    roster: options.roster || rosterFor(s.students || [], filters0)
  }

  // ── ① 学生信息 / 关联记录查询：按姓名直接取数，优先级最高 ──
  // 两种形状都是**有意**的：string（全名）与 `{fuzzy, names}`（「张*」，names 是候选）。
  // 后者照样往下传 —— resolveStudentMatches 认它，`tests/answer.test.js` 里
  // 「模糊写法「张*」也能匹配到学生」钉的就是这条路。
  // （我一度想把它归一成「只有字符串才算抽到名」，那条用例当场红了 —— 幸好跑了全量。）
  let student = extractStudentName(q, s.students || [])
  // 模块 D：不写全名的问法（「杨同学最近怎么样」）。全名/`马*` 已由上面命中，
  // 到这里还没命中说明原句没有全名 —— 再按姓氏自动找一找。
  if (!student) {
    const fuzzy = fuzzyStudentMatch(q, s.students || [])
    if (fuzzy && fuzzy.names.length === 1) {
      // 同姓只有一位：当全名用，正常进学生分支
      student = fuzzy.names[0]
    } else if (fuzzy && fuzzy.names.length > 1) {
      // 同姓多人：**不猜**，把候选人列成可点的问法让用户选 —— 这正是
      // "澄清追问"该有的形状：不是甩一份"我能答什么"，而是把答案收窄到这件事上。
      return assembleAnswer('help', '我能回答什么', buildHelp(
        fuzzy.names.map(n => ({ label: `查 ${n} 的情况`, text: `${n}的情况怎么样` })),
        true
      ))
    }
  }
  if (student) {
    if (/原始问卷|原始测评|问卷原件|贷款编号|助学贷款编号|身份证照片|家庭收入明细/.test(q)) {
      return failureDraft(buildFailureGuide({
        code: FAILURE_CODES.capabilityGap,
        question: q,
        store: s,
        context: options.context || {}
      }))
    }
    const info = buildStudentInfoAnswer(q, student, s)
    const fields = matchedStudentFields(q)
    // 字段与业务域同时命中（如「马娜的成绩和宿舍」）→ 合并成一份，两个都答
    const records = /** @type {any} */ (buildStudentRecordsAnswer(q, student, s, { skipDomains: fields }))
    if (records && records.lines.length > 1 && records.lines.slice(1).every((/** @type {any} */ line) => /暂无记录/.test(line))) {
      const guide = buildFailureGuide({
        code: FAILURE_CODES.dataEmpty,
        question: q,
        store: s,
        context: options.context || {}
      })
      const baseLines = /** @type {any[]} */ (records.lines || [])
      const nextLines = [...baseLines, '', guide.alternative].filter(Boolean)
      records.lines = /** @type {any} */ (nextLines)
      records.failureGuide = guide
    }
    const who = [{ id: 'studentInfo', title: '学生信息' }]
    // 按姓名取数这条路不吃班级/时间条件（"张伟上个月的谈话"仍会列出全部谈话）。
    // 这一点**必须说出来** —— 否则用户看到"筛选条件没生效"无从判断是没筛还是筛完一样
    const wrap = (/** @type {any} */ d) => withFilterLines(d, who, opts)
    // 2.6：学生类回答的追问围绕「这个人」展开（他的成绩/记录/宿舍）
    //
    // ⚠️ 这里原先是 `studentFollowUps(student.name)` —— 而 student 的两种形状
    // （string / {fuzzy,names}）**都没有** `.name`，所以传进去的一直是 undefined：
    // 追问清单常年是空的，且不报任何错。类型检查把这一行逼了出来。
    // 按形状各取所需：全名直接用；模糊且**只有一位候选**就用那一位
    // （与上面「同姓只有一位当全名用」同一个口径）；多候选不猜 ——
    // 追问要围绕「某个人」才有意义。
    const stuName = typeof student === 'string'
      ? student
      : (student.names && student.names.length === 1 ? student.names[0] : '')
    const stuSuggest = studentFollowUps(stuName)
    if (info && records) return assembleAnswer('studentMixed', '学生信息与记录', { ...gate(wrap(mergeStudentDrafts(info, records))), suggest: stuSuggest })
    if (info) return assembleAnswer('studentInfo', '学生信息', { ...gate(wrap(info)), suggest: stuSuggest })
    if (records) return assembleAnswer('studentRecords', '学生记录', { ...gate(wrap(records)), suggest: stuSuggest })
    return assembleAnswer('studentInfo', '学生信息', { ...wrap(buildStudentInfoAnswer(q, student, s, { force: true })), suggest: stuSuggest })
  }
  const miss = detectMissingStudent(q, opts.filters)
  if (miss) {
    return assembleAnswer('studentInfo', '学生信息', {
      ...miss,
      failureGuide: buildFailureGuide({
        code: FAILURE_CODES.studentNotFound,
        question: q,
        store: s,
        context: options.context || {}
      })
    })
  }

  // ── ② 制度问答（批次七 · 7D 起分三层，顺序即优先级）──
  //    ① 政策库：用户自己传进来的原件，引得出条文就带出处答（出处可点开原页）；
  //    ② 人工录入的制度条目（ai/policy.js）：政策库没讲到的照旧兜底 ——
  //       一个空政策库不能把「学业预警标准是什么」从正确答案变成"没找到文件"；
  //    ③ 空态：明显在问政策、两边都答不了 → 说清"库里没有、去传一份"，
  //       不再让「保研条件」掉进毕业去向统计（那张落实率表答的不是这个问题）。
  //    三层都排在统计意图之前：问"黄色预警的标准"要的是制度条文，不是成绩统计。
  const policyCtx = { classTokens: classTok }
  const fromLibrary = buildPolicyLibraryAnswer(q, s, policyCtx)
  if (fromLibrary) return assembleAnswer(fromLibrary.id, fromLibrary.title, fromLibrary.draft)
  const policy = buildPolicyAnswer(q, s, policyCtx)
  if (policy) return assembleAnswer(policy.id, policy.title, policy.draft)
  const policyMiss = buildPolicyMissAnswer(q, s, policyCtx)
  if (policyMiss) return assembleAnswer(policyMiss.id, policyMiss.title, policyMiss.draft)

  const testMatch = (/** @type {any} */ i, /** @type {any} */ qq) => typeof i.match === 'function'
    ? i.match(qq, s.students || [])
    : i.match.test(qq)
  const specific = INTENTS.filter(i => testMatch(i, q) && !i.broad)
  const broad = INTENTS.filter(i => testMatch(i, q) && i.broad)
  const hits = specific.length ? specific : broad

  if (!hits.length) {
    // 指代不明（「他的家庭怎么样」「那位同学的宿舍」没带姓名）：
    // 先反问"你说的他是谁"，不甩能力清单 —— 用户要的是"对上号"，
    // 不是一份他能答什么的说明书。
    const personMatch = q.match(/(他|她|它|这位|那位|这个人|这学生|那学生|那谁|这位同学|那位同学)/)
    if (personMatch && !extractStudentName(q, s.students || [])) {
      return assembleAnswer('help', '我能回答什么', buildClarifyPerson(personMatch[1], /** @type {any} */ (opts.suggest)))
    }
    // v2.7.1 · B2：兜底不再背能力清单，而是先复述用户问的对象/主题，
    // 再说明缺什么，只给一个最接近的下一步。
    const topicHit = /成绩|分数|考勤|缺勤|谈话|预警|待办|宿舍|请假|处分|评优|荣誉|奖学金|竞赛|家长|心理|就业|困难|资助|电话|宿舍|学号|身份证/.test(q)
    const failureCode = topicHit || extractStudentName(q, s.students || [])
      ? FAILURE_CODES.capabilityGap
      : FAILURE_CODES.unparsed
    const guide = buildFailureGuide({
      code: failureCode,
      question: q,
      store: s,
      context: opts.context || {},
      missing: failureCode === FAILURE_CODES.unparsed ? 'question' : [],
      reason: failureCode === FAILURE_CODES.unparsed && !looksVagueQuestion(q)
        ? '这件事不在本机工作台的数据范围里。'
        : ''
    })
    return failureDraft(guide, { tierGap: true })
  }

  const uncovered = findUncoveredClauses(q, (/** @type {any} */ clause) => INTENTS.some((/** @type {any} */ i) => testMatch(i, clause)))
  const parts = hits.map(intent => ({ intent, draft: runIntent(intent, s, opts) }))
  const primary = parts[0].intent
  const title = parts.length === 1
    ? primary.title
    : parts.map(p => p.intent.title).join(' · ')
  const mergeTo = (/** @type {any} */ draft) => {
    // 条件交代在最前、"没采用"在最后；形态说不清的栏目的说明再往后挂一行
    const merged = withFilterLines(draft, parts.map(p => p.intent), opts)
    const sNotes = shapeNoteLines(parts.map(p => p.intent), opts)
    const tail = uncovered.length
      ? [`另外，${uncovered.map(c => `「${c}」`).join('、')}这部分我没找到对应数据，先答了上面能答的。`]
      : []
    const lines = [...merged.lines, ...sNotes, ...tail]
    return { ...merged, lines }
  }
  return assembleAnswer(primary.id, title, {
    ...gate(mergeTo(mergeDrafts(parts))),
    // 真实足迹（第 1 期）：合并作答时把各栏目的足迹按顺序拼起来 ——
    // "想了哪几步"要能看出这一句其实答了好几件事。只有一个栏目时就是它自己那串。
    steps: parts.flatMap(p => (Array.isArray(p.draft.steps) ? p.draft.steps : [])),
    ids: parts.map(p => p.intent.id),
    // 2.6：按命中的域给 2~3 条延伸问法，让对话能继续而不是重新开一题
    suggest: followUpsFor(parts.map(p => p.intent.id), q, { memory: readMemory(s.settings) })
  })
}

/** 供界面展示"我能答什么"用（帮助意图的静态文本） */
export function helpText() {
  return assembleAnswer('help', '我能回答什么', buildHelp()).text
}
