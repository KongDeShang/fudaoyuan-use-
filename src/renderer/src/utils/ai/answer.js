/**
 * 教育工作台 - 确定性层（规则引擎算数字）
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

import { extractNumbers } from './narrateValidators'
import { DOMAINS, termsToRegex } from './entities'
import { toDateStr } from '../dates'
import { isTaskOverdue, taskOverview } from '../taskStats'
import { buildContext, scanAlerts } from '../alertRules'
import { isPsychCrisis, isPsychWatch } from '../psych'
import { STUDENT_COLLECTIONS } from '../studentDataHealth'
import { RECORD_EDITOR_FIELDS } from '../recordEditorFields'
import { buildDataHealth } from './dataHealth'
import { buildAlertPanel } from './alertPanel'
import { buildLogs } from './logsPanel'
import { buildDrafts } from './draftsPanel'
import { buildModuleExport, extractModuleId } from './moduleExport'
import { toNum, isPassing, hasFullScore, aggregateRates } from '../scoreStats'
import { employmentStats } from '../graduateStats'
import { DEFAULT_QUICK_ASKS } from './pageContext'
import {
  extractQueryFilters, hasAnyFilter, describeFilters,
  studentLookup, applyRowFilters, rowMatches, classTokens, inRange,
  extractGender, extractStudentFilters, studentMatches,
  extractStatusFilter
} from './queryFilters'
import { parseShape } from './queryShape'
// 输出形态（排名/分组/趋势/对比）的能力表与渲染全在 answerShape.js ——
// 这里只留一行 `withShape(域, 筛过的行, opts, 概览)` 把概览换掉，
// 免得二十多个 build 函数里各写一段排名逻辑（那正是这一批要消灭的重复）
import { withShape, shapeNoteLines, reconcileFilters } from './answerShape'
// 制度问答（任务 5）：学业预警/补考/重修/免修免听/体育保健课/网络课程/贫困认定
// 是"政策事实"，规则层直接给权威答案，不交给模型编造
import { buildPolicyAnswer } from './policy'

export const ANSWER_CONTRACT_VERSION = 1

/* ────────────────────────────── 公共小工具 ────────────────────────────── */

/** 姓名脱敏：保留姓氏，其余打码。单字姓名不处理（打码后无法辨认）。 */
export function maskName(name) {
  const s = String(name || '')
  if (s.length <= 1) return s
  return s[0] + '*'.repeat(s.length - 1)
}

// 心理口径已提到 utils/psych.js（首页 KPI、学生档案、AI 页共用一套）。
// 这里继续 re-export，保持 `from './ai/answer'` 的老引用可用。
export { isPsychCrisis, isPsychWatch } from '../psych'

/** 拼一段人话：把非空项用「、」连起来 */
function joinNames(list) {
  return list.filter(Boolean).join('、')
}

/** 取前 n 个人名，多出来的用「等 N 人」收尾（隐私开关已删除，一律显示全名） */
function nameList(records, getName, opts, max = 5) {
  const names = records.map(r => String(getName(r) || '')).filter(Boolean)
  if (names.length <= max) return joinNames(names)
  return `${joinNames(names.slice(0, max))} 等 ${names.length} 人`
}

/* ────────────────────────────── 契约装配 ────────────────────────────── */

/**
 * 由 lines 装配最终答案。text / plain / numbers 三者由同一组 lines 派生，
 * 数字集合天然一致（见文件头说明）。
 *
 * 导出是给**同契约的其它产出方**用的（当前是 3.4 的本地模型查询）：它必须走
 * 同一个装配口，才能让 text/plain/numbers 的派生、以及
 * `narratable = 显式值 !== false && !containsNames` 这条闸门与规则层一字不差。
 * 另起一份装配，就等于在"带姓名的结论不许进叙述层"这条铁律上开一个洞。
 */
export function assembleAnswer(id, title, draft) {
  const lines = (draft.lines || []).map(s => String(s || '').trim().replace(/[。；;]+$/, '')).filter(Boolean)
  const plain = lines.join('；')
  const containsNames = !!draft.containsNames
  return {
    id,
    // 「接下来可以问什么」的可点选项（当前只有兜底回答带）。放在答案上而不是让界面
    // 自己猜：兜底那一句"我答不了"和"那你能答什么"必须来自同一处，否则界面给的按钮
    // 与正文说的能力是两份各自演化的清单。
    // 只在 lines 之外单独成一列 —— 它不进 text/plain，**不参与数字白名单**：
    // 这些是问法不是结论，用户点下去之后才由 answerQuestion 现算。
    suggest: pickSuggest(draft.suggest),
    // 这句问法是"没头没尾"（"我该怎么办"）还是"跑题"（"今天天气"）。
    // 界面据此换兜底块的引导语；两句话该说的话不一样，答案层比界面更清楚是哪一种。
    clarify: !!draft.clarify,
    // 命中的全部意图。合并作答时 `id` 只是第一个，光看它分不清"这一句答了几件事"——
    // 评测集和"答了哪几个域"的展示都要这个。缺省时退回 [id]，保持单意图的老样子。
    ids: Array.isArray(draft.ids) && draft.ids.length ? draft.ids : [id],
    title,
    text: lines.join('\n'),
    plain,
    numbers: extractNumbers(plain),
    refs: draft.refs || [],
    // 结构化卡片（3c-2）：与 lines 是**同一批数字的两种摆法**，不是第二份数据。
    // 单意图最多一张；合并作答时按栏目顺序排开。放在这里而不是让界面从 text 里
    // 反解数字 —— 反解会引入第二套解析规则，和图上的数就此分成两份。
    cards: Array.isArray(draft.cards) ? draft.cards : [],
    // 这一份是按哪种视角答的（'rank'|'group'|'trend'|'compare'），概览是 null。
    // 界面据此把"换个视角"的按钮里**当前这个**去掉（3c-3）—— 不写在这里的话
    // 界面只能从权威结论那段文字里猜，而猜错的表现是"按钮点了没反应"。
    shapeMode: draft.shapeMode || null,
    // 显式 false 优先；带了真实姓名的结论一律不送叙述层（理由见文件头）
    narratable: draft.narratable !== false && !containsNames,
    // 单独暴露"结论里有没有真实姓名"：界面要靠它决定回退文案该说
    // "含姓名，不送本地模型" 还是干脆不吭声。narratable 为假有两种原因，
    // 只给一个布尔值界面就分不清了。
    containsNames,
    isEmpty: !!draft.isEmpty
  }
}

/* ────────────────────────── 筛条件：能力表 + 应用 + 回显 ────────────────────────── */

/**
 * **每个意图支持哪些筛选维度，以及维度落在记录的哪个字段上。**
 *
 * 这张表是这批改动的核心，它同时解决两件事：
 *
 * ① **能不能筛**。不在表里 = 该意图不支持任何筛选。旧行为是"不支持也照样答全量，
 *    且一个字都不提" —— 用户问"三班的成绩"，拿到的是全年级的成绩，而回答里
 *    既没有"三班"也没有"全年级"，看不出被忽略了。
 *
 * ② **凭哪个字段筛**。班级 / 性别不在记录上，要经由 `studentName` 去学生档案里查
 *    （`studentLookup`）；时间则各域字段名不同（`date` / `dueDate` / `leaveDate`…），
 *    写错一个就是把整批记录筛空。所以字段名必须**逐域显式写下来**，
 *    而不是按"名字像日期就算"猜。
 *
 * dims 里没写的维度、和表里没有的意图，一律走"条件用不上"的明说路径（见
 * `filterNotesFor`），不会静默降级成全量。
 *
 * scoped: 'month' 表示**这个意图的口径本来就是本月**（考勤、工作总结按本月统计），
 * 用户说"本月"时它不需要再筛一遍 —— 那不是"没答"，是"已经答的就是这个"。
 * 不这么标的话，一句"本月考勤怎么样"会多出"⚠️时间条件没用上"的假警告。
 */
export const FILTER_SPECS = {
  // ── 记录域：班级 / 性别走 studentName → 学生档案，时间走各自的日期字段 ──
  scores: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    // 状态：不及格 / 及格按分数现算；补考 / 重修按考试类型或状态字段
    statusMatch: (r, v) => v === '不及格'
      ? (Number.isFinite(toNum(r.score)) && toNum(r.score) < 60)
      : v === '及格'
        ? (Number.isFinite(toNum(r.score)) && toNum(r.score) >= 60)
        : v === '重修'
          ? (r.examType === '重修' || r.status === '重修中' || r.status === '重修')
          : v === '补考'
            ? r.examType === '补考'
            : (r.status === v || r.examType === v || r.type === v)
  },
  talks: { dims: ['class', 'gender', 'range'], nameField: 'studentName', dateField: 'date' },
  psych: {
    // 状态筛不做：buildPsych 的"高危或危机"是统一统计口径（isPsychCrisis 两套 schema 都认），
    // 状态条件会把它砍成半截（只筛'危机'就把'高危'漏了）
    dims: ['class', 'gender', 'range'], nameField: 'studentName', dateField: 'date'
  },
  warnhelp: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    statusMatch: (r, v) => r.status === v
  },
  graduate: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'signDate',
    // '待就业' 归入未签约/未落实，避免用户问"没签的"拿到 0 条
    statusMatch: (r, v) => {
      if (v === '未签约' || v === '未落实') return r.status === '未签约' || r.status === '待就业' || r.plan === '未签约' || r.plan === '待就业' || r.plan === '未落实'
      if (v === '已签约' || v === '已落实') return r.status === '已签约' || r.status === '已落实' || r.plan === '已签约' || r.plan === '已落实'
      return r.status === v || r.plan === v
    }
  },
  focus: { dims: ['class', 'gender'], nameField: 'studentName' },   // 重点学生没有日期字段
  tasks: {
    dims: ['range', 'status'], dateField: 'dueDate',               // 任务不挂学生，无法按班级筛
    // 未完成 = todo + doing；逾期 = 过了截止日且还没 done
    statusMatch: (r, v, ctx) => {
      if (v === '未完成') return r.status === 'todo' || r.status === 'doing'
      if (v === '进行中') return r.status === 'doing'
      if (v === '已完成') return r.status === 'done'
      if (v === '逾期') {
        if (!r.dueDate || r.status === 'done') return false
        const now = (ctx && ctx.now) || new Date()
        return String(r.dueDate).slice(0, 10) < toDateStr(now)
      }
      return r.status === v
    }
  },
  // ── 只报条数的域（口径未登记）。日期字段按各自的真实字段名写 ──
  stay: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'startDate',
    // 记录没有 status 字段时按 endDate 判当前状态：没截止日 = 正在校外住
    statusMatch: (r, v) => {
      if (v === '校外住宿中') return r.status === '校外住宿中' || r.endDate === '' || r.endDate === undefined || r.endDate === null
      if (v === '已回校') return r.status === '已回校' || (r.endDate && r.endDate !== '')
      return r.status === v
    }
  },
  leave: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'leaveDate',
    statusMatch: (r, v) => r.status === v || r.type === v || r.plan === v
  },
  pcontact: { dims: ['class', 'gender', 'range'], nameField: 'studentName', dateField: 'date' },
  discipline: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    // '已上交'/'未上交' 走改过报告字段（reportStatus）；其余按处分类型 / 生效状态
    statusMatch: (r, v) => {
      if (v === '已上交') return r.reportStatus === '已按时上交' || r.reportStatus === '已上交' || r.status === '已上交'
      if (v === '未上交') return r.reportStatus === '待上交' || r.reportStatus === '逾期未交' || r.reportStatus === '未上交'
      return r.type === v || r.status === v
    }
  },
  honor: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    // 等级（校级/院级…）与称号（三好学生…）都算"状态"：title/type/subtype/level 任一命中即可
    statusMatch: (r, v) => r.level === v || r.title === v || r.type === v || r.subtype === v
  },
  finance: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    // 认定状态（已认定/未认定）与困难等级（A等/B等/C等、特别困难…）都算
    statusMatch: (r, v) => r.status === v || r.level === v || r.type === v || r.basis === v || (r.reason && String(r.reason).includes(v))
  },
  party: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    statusMatch: (r, v) => r.stage === v
  },
  org: { dims: ['class', 'gender', 'range'], nameField: 'studentName', dateField: 'startDate' },
  safety: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    statusMatch: (r, v) => r.type === v || (v === '宿舍矛盾' && r.type === '舍友矛盾')
  },
  dorm: { dims: ['range'], dateField: 'date' },                     // 宿舍记录按房间组织，不挂学生
  comp: {
    dims: ['range', 'status'], dateField: 'date',
    // 等级（国家级/省级/校级）直接命中 level；老数据只写 award（'省级三等奖'）时按包含匹配
    statusMatch: (r, v) => r.level === v || (r.award && String(r.award).includes(v))
  },
  // 班会记录自带 class 字段（记录属于哪个班），不必去学生档案查
  meeting: {
    dims: ['class', 'range', 'status'], classField: 'class', dateField: 'date',
    statusMatch: (r, v) => r.type === v || r.kind === v
  },
  // 操作日志（模块 5）：时间范围在 buildLogs 内按本地日期过滤（timestamp 是 ISO）
  logs: { dims: ['range'] },
  alumni: { dims: [] },
  // ── 口径本来就是本月的两个 ──
  attendance: {
    // 状态筛不做：'缺勤率/迟到情况'是统计口径词，名单问法由默认统计覆盖
    dims: ['class', 'gender'], nameField: 'studentName', scoped: 'month'
  },
  summary: { dims: [], scoped: 'month' },
  // 工作简报（任务 4）：多域合成，按时间范围过滤（班级/性别简报不拆，明说未采用）
  brief: { dims: ['range'] },
  // 告警由规则引擎现算，按班级筛要改规则层的取数，不在本次范围
  alerts: { dims: [] },
  overview: { dims: [] },
  // 学生档案筛选：班级/性别 + 学生属性（籍贯/民族/政治面貌/宿舍/关注/贫困/职务）。
  // 注意这里用 `student` 维度而不是把每个属性拆成一行 —— 学生属性成组出现，
  // 一条就是一组（见 queryFilters.extractStudentFilters）
  students: { dims: ['class', 'gender', 'student'], nameField: 'name', rowUnit: '人' }
}

/**
 * 1b：状态 / 等级条件词表（全域合并一张）。
 *
 * 语义值即筛条件值（传给 FILTER_SPECS[域].statusMatch 的第二个参数）。
 * 放一张表的原因：同一句话只可能想要一种状态，抽到哪个域由各域能力表裁；
 * 域不认识就说"没用上"，不会静默忽略（见 filterNotesFor）。
 *
 * 长词必须胜过短词（'国家奖学金' > '国家级'），取最长命中。
 * 已按语义雷区收敛过：'出勤'（出勤率更常见）、'正常'（"情况正常吗"）、
 * '其他'（"其他学生"）不进表；'团员'/'党员'由学生档案政治面貌答（1a）。
 */
const STATUS_WORDS = {
  // 任务：'逾期'不进表 —— buildTasks 的逾期是统计指标（"已逾期 N 项"），
  // 误当筛条件会把总数也筛成 1，破坏既有契约
  未完成: '未完成', 进行中: '进行中', 已完成: '已完成',
  // 心理：等级词不进表 —— buildPsych 自带"高危或危机"统计口径（isPsychCrisis），
  // 「心理危机的学生」按它答两条；'已解除'保留供学业预警用
  已解除: '已解除', 解除: '已解除',
  // 考勤状态词**不进表**：'缺勤率/迟到情况/出勤率'都是统计问法，误当筛条件
  // 会变成 100% 或空结果；考勤的状态名单问法由记录域默认统计覆盖。
  // 贫困：'特别困难/一般困难/重点保障/低保/建档立卡'由 1a 学生属性筛覆盖
  // （queryFilters 的贫困等级词表），不进状态表以免「一般困难的学生」双条件噪音
  已认定: '已认定', 未认定: '未认定', 认定: '已认定',
  A等: 'A等', B等: 'B等', C等: 'C等',
  // 荣誉 / 奖学金
  国家级: '国家级', 省级: '省级', 校级: '校级', 院级: '院级',
  国家奖学金: '国家奖学金', 一等奖学金: '一等奖学金', 二等奖学金: '二等奖学金', 单项奖学金: '单项奖学金',
  三好学生: '三好学生', 优秀班干部: '优秀班干部', 优秀团员: '优秀团员', 最美大学生: '最美大学生',
  // 预警
  预警中: '预警中', 已帮扶: '已帮扶',
  // 校外住宿
  校外住宿中: '校外住宿中', 已回校: '已回校', 回校: '已回校',
  // 毕业去向
  已签约: '已签约', 未签约: '未签约', 已落实: '已落实', 未落实: '未落实',
  // 党团阶段
  入党积极分子: '入党积极分子', 发展对象: '发展对象', 预备党员: '预备党员', 正式党员: '正式党员',
  入党申请: '入党申请', 入团积极分子: '入团积极分子', 正式团员: '正式团员',
  // 宿舍安全
  违禁电器: '违禁电器', 宿舍矛盾: '宿舍矛盾', 舍友矛盾: '宿舍矛盾',
  // 假期动向
  离校: '离校', 留校: '留校', 回家: '离校',
  // 处分 / 改过报告
  已上交: '已上交', 未上交: '未上交', 上交了: '已上交', 逾期未交: '未上交',
  // 成绩
  不及格: '不及格', 挂科: '不及格', 补考: '补考', 重修: '重修',
  // 班会
  主题班会: '辅导员主题班会', 团日活动: '团日活动'
}

/** 该域实际能用上哪些条件 —— 能力表裁完的结果；一个都用不上时返回 null */
function activeFiltersFor(domainKey, opts) {
  const spec = FILTER_SPECS[domainKey]
  const f = opts && opts.filters
  if (!spec || !hasAnyFilter(f)) return null
  const dims = spec.dims || []
  const out = {}
  if (f.class && dims.includes('class')) out.class = f.class
  if (f.gender && dims.includes('gender')) out.gender = f.gender
  if (f.range && dims.includes('range')) out.range = f.range
  if (f.student && dims.includes('student')) out.student = f.student
  if (f.status && dims.includes('status')) out.status = f.status
  if (f.negations) out.negations = f.negations
  return Object.keys(out).length ? out : null
}

/**
 * 按条件筛一批记录。**没条件、或该域不支持其中任何一条时原样返回** ——
 * "不支持"由 `filterNotesFor` 明说，不在这里静默处理（否则就成了无声降级）。
 */
function filterRows(rows, domainKey, opts) {
  const active = activeFiltersFor(domainKey, opts)
  if (!active) return rows
  return applyRowFilters(rows, active, FILTER_SPECS[domainKey], opts && opts.lookup, { now: opts && opts.now })
}

/** 某句时间范围是不是就是该域口径本身（例：问"本月"的考勤） */
function isIntrinsicScope(spec, range, opts) {
  if (!spec || spec.scoped !== 'month' || !range) return false
  const now = (opts && opts.now) || new Date()
  const thisMonth = `month:${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  return range.key === thisMonth
}

/**
 * 这批条件在这个意图上**用上了什么、没用上什么**。
 *
 * 没用上的要**明说**，因为"悄悄按全量答"和"老实答全量"在屏幕上长得一模一样，
 * 而前者会让用户以为那就是筛选后的结果 —— 例如他问"三班不及格的有几个"，
 * 拿到的是全年级的数字，比他真正想知道的多好几倍，他却看不出来。
 *
 * @returns {{applied:Array, ignored:Array}} 每项是 {kind, text}
 */
function filterNotesFor(intentId, opts) {
  const f = (opts && opts.filters) || {}
  const spec = FILTER_SPECS[intentId]
  // "用上了没有"只在 activeFiltersFor 里判一次，这里照抄它的结论 ——
  // 判两遍的话，将来给某个域加了维度而这里忘了改，就会出现
  // "数字筛过了、话里却说没筛"的不一致
  const active = activeFiltersFor(intentId, opts) || {}
  const applied = []
  const ignored = []
  const put = (kind, text, ok) => (ok ? applied : ignored).push({ kind, text })

  if (f.class) put('class', `班级 ${f.class}`, !!active.class)
  if (f.gender) put('gender', `性别 ${f.gender}`, !!active.gender)
  if (f.status) put('status', `状态 ${f.status.label}`, !!active.status)
  if (f.range) {
    // 口径本来就是本月的域（考勤 / 工作总结）：用户说"本月"时它答的就是这个，
    // 不该报"条件没用上" —— 那是假警告，比不警告更让人不信任
    put('range', f.range.label, !!active.range || isIntrinsicScope(spec, f.range, opts))
  }
  // 含糊的班级（"1班"同时对应好几个）永远算没用上 —— 它在任何域上都不会被应用
  if (f.ambiguousClass) {
    ignored.push({
      kind: 'ambiguousClass',
      text: `「${f.ambiguousClass.raw}」同时对应 ${f.ambiguousClass.options.join('、')}，说不准是哪个班`
    })
  }
  return { applied, ignored }
}

/** 筛完一条不剩时的说法。**必须与"这个域本来就没数据"区分开** */
function noMatchDraft(label, opts, refs = []) {
  return {
    lines: [`${label}：按「${describeFilters(opts && opts.filters)}」筛完没有记录（该栏目本身是有数据的，是条件筛掉的）`],
    refs,
    isEmpty: true,
    narratable: false
  }
}

/** 这次答的是"筛过的一批"还是"全部" —— 措辞要跟着变（见 buildScores 里的用法） */
function isFiltered(domainKey, opts) {
  return !!activeFiltersFor(domainKey, opts)
}

/** 单条条件的人话（与 describeFilters 同源，但能只取其中一条） */
function conditionText(kind, f) {
  const ng = (k) => (f.negations && f.negations[k] ? '非' : '')
  if (kind === 'class') return `班级 ${ng('class')}${f.class}`
  if (kind === 'gender') return `性别 ${ng('gender')}${f.gender}`
  if (kind === 'status') return `状态 ${f.status.label}`
  return f.range ? f.range.label : ''
}

/**
 * 答案里的两行"条件交代"：
 *   · head —— 这次**确实按哪些条件筛了**，放在第一行。用户说"九月份"，
 *     必须能在回答里看见 2026-09-01 ~ 2026-09-30，否则他无从判断听没听错月份。
 *   · tail —— **哪一条没用上**，以及是哪些栏目没用上。放在最后。
 *
 * 两行都要有，缺一不可：
 *   · 只回显不说没用上 → 用户以为"三班的数字"是全年级筛出来的
 *   · 只说没用上不回显 → 用户以为"九月份"生效了（其实月份解析错了）
 *
 * 一句话问到好几个域时，按**域**列举谁没用上，而不是笼统一句"部分条件未生效" ——
 * 后者用户没法知道该信哪一段。
 */
function filterLinesFor(hits, opts) {
  const f = (opts && opts.filters) || {}
  const kinds = []
  if (f.class) kinds.push('class')
  if (f.gender) kinds.push('gender')
  if (f.status) kinds.push('status')
  if (f.range) kinds.push('range')

  const head = []
  const tail = []

  // 含糊的班级永远用不上（"1班"同时对应好几个），单独说，且要说清是哪几个
  if (f.ambiguousClass) {
    tail.push(`⚠️ 「${f.ambiguousClass.raw}」同时对应 ${f.ambiguousClass.options.join('、')}，`
      + '说不准是哪个班，这次没有按班级筛')
  }
  if (!kinds.length) return { head, tail }

  const usage = kinds.map(k => {
    // 三种栏目要分开：**真筛了**的（数字被条件缩小过）、**口径本来就是它**的
    // （问"本月"的考勤）、和**吃不下**的。
    // 中间那类既不该进第一行也不该报警：它没被缩小，也谈不上"没用上" ——
    // 一律算"用上了"会让"这个月考勤怎么样"这种老问题凭空多出一行回显，
    // 一律算"没用上"又会无中生有一条 ⚠️。两种都是噪音。
    const strict = hits.filter(it => (activeFiltersFor(it.id, opts) || {})[k])
    const silent = hits.filter(it =>
      !strict.includes(it) &&
      filterNotesFor(it.id, opts).applied.some(a => a.kind === k))
    return { k, users: strict, others: hits.filter(it => !strict.includes(it) && !silent.includes(it)) }
  })

  const used = usage.filter(u => u.users.length)
  if (used.length) head.push(`筛选条件：${used.map(u => conditionText(u.k, f)).join(' · ')}`)

  for (const u of usage) {
    if (!u.others.length) continue
    // 全部栏目都没吃下这条时，不要说"某某没用上" —— 那会让读者以为别处生效了；
    // 反过来只有少数几个没用上时，必须**点名**是哪几个，不能笼统一句"部分条件未生效"
    tail.push(u.others.length === hits.length
      ? `⚠️ 「${conditionText(u.k, f)}」没有栏目采用，下面的数字仍是全量`
      : `⚠️ 「${conditionText(u.k, f)}」在${u.others.map(it => `「${it.title}」`).join('、')}里没有采用，那里的数字仍是全量`)
  }
  return { head, tail }
}

/** 把条件交代拼进草稿：回显在最前，未采用的说明在最后 */
function withFilterLines(draft, hits, opts) {
  const { head, tail } = filterLinesFor(hits, opts)
  if (!head.length && !tail.length) return draft
  return {
    ...draft,
    lines: [...head, ...(draft.lines || []), ...tail],
    // 这两行是人写的说明，不是统计结论 —— 但它们在 text 里，数字白名单由
    // assembleAnswer 从 lines 现derive，所以不必另外处理
    isEmpty: !!draft.isEmpty
  }
}

/* ────────────────────────────── 各意图实现 ────────────────────────────── */

/**
 * 成绩分布
 *
 * 口径取自成绩页（Scores.vue 的 academicPct / scoreStats.fullScoreOf）：**缺满分按 100 分制算**。
 *
 * 这里原来是"只统计填了满分的记录，没填的整条剔除"，与成绩页正好相反 ——
 * 同一份数据，成绩页把没填满分的记录按 100 分算进去，AI 却把它们全丢掉，
 * 于是两个页面报出两个得分率，而用户无从知道差在哪。
 *
 * 选"按 100 计"而不是"整条剔除"，是因为导入的学生成绩表**常常只填分数不填
 * 满分**（满分那一列大部分学校根本不导出）：整条剔除会让 AI 少报一大截，
 * 而百分制本来就是缺省约定。结论里写明"其中 N 条未填满分"，用户能自己核对。
 *
 * 及格线仍走 scoreStats 的 PASS_RATIO（得分率 60%），不在这里复述 0.6。
 */
function buildScores(store, opts) {
  const refs = [{ label: '成绩管理', route: '/scores' }]
  const all = store.scores || []
  if (!all.length) {
    return { lines: ['暂无成绩数据，请先到「成绩管理」录入成绩'], refs, isEmpty: true, narratable: false }
  }
  // 筛条件在**最前面**生效：下面每一句（总条数、得分率、不及格名单）说的都是筛后的这批。
  // 旧行为是"条件抽出来了但不理它"，一句"三班的成绩"答出全年级的数
  const scores = filterRows(all, 'scores', opts)
  if (!scores.length) return noMatchDraft('成绩', opts, refs)
  // 样本 = 有分数的记录。**没填分数**的（「重修中」、缺考）不进分母：
  // 旧写法用 `s.score || 0` 把它们当 0 分算，等于凭空制造不及格。
  const scored = scores.filter(s => Number.isFinite(toNum(s?.score)))
  if (!scored.length) {
    return {
      lines: [`已录入 ${scores.length} 条成绩，但都没有填写分数，算不出得分率`, '到「成绩管理」补上分数即可'],
      refs,
      narratable: false
    }
  }
  const missingFull = scored.filter(s => !hasFullScore(s)).length
  // 三个率（平均得分率 / 及格率 / 优秀率）一律取自 scoreStats.aggregateRates，
  // 与成绩页同源。旧写法在这里内联了一遍：优秀线硬编码 `scoreRatio(s) >= 0.85`，
  // 成绩页那边却是按绝对分 ≥ 85 判的 —— 满分不是 100 的考试两边给出不同的优秀率。
  const { avgRate, passRate, excellentRate, failed: failedCount } = aggregateRates(scored)
  const failedNames = new Set(
    scored.filter(s => isPassing(s) === false).map(s => s.studentName).filter(Boolean)
  )

  const lines = [
    // 「已录入」是全库口径的说法，筛过之后必须换词 —— 否则"筛选条件：班级 X"
    // 下面跟着"已录入 5286 条成绩"，用户会以为这个班有一万多条
    `${isFiltered('scores', opts) ? '符合条件的有' : '已录入'} ${scores.length} 条成绩，`
      + `得分率按其中 ${scored.length} 条有分数的记录计算`
      + (missingFull ? `（${missingFull} 条未填满分，按百分制 100 计）` : ''),
    `平均得分率 ${avgRate.toFixed(1)}%`,
    `及格率 ${passRate}%，优秀率 ${excellentRate}%`
  ]
  if (failedCount) {
    lines.push(`不及格 ${failedCount} 条，涉及 ${failedNames.size} 名学生`)
  } else {
    lines.push('没有不及格记录')
  }
  // 问句里说了排名/分组/趋势/对比就用那一种视角，否则原样返回上面的概览。
  // 用的是**筛过的** scores（不是 all）—— 形态是"换个视角看同一批数据"
  return withShape('scores', scores, opts, { lines, refs, narratable: true })
}

/**
 * 心理摸排（高危 / 危机）
 *
 * 这里**不走隐私开关**：心理记录的姓名一律脱敏，即使界面关掉了「隐私模式」。
 * 理由是这一页输出的姓氏列表本身就是敏感信息，而 AI 助手页不是心理摸排页
 * —— 要看全名请去「心理摸排」，那里的权限语境才对。
 * 相应地 narratable 恒为 false。
 */
function buildPsych(store, opts) {
  const raw = store.psych || []
  const refs = [{ label: '心理摸排', route: '/psych' }]
  if (!raw.length) {
    return { lines: ['暂无心理摸排记录，请先到「心理摸排」录入'], refs, isEmpty: true, narratable: false }
  }
  const all = filterRows(raw, 'psych', opts)
  if (!all.length) return noMatchDraft('心理摸排', opts, refs)
  const crisis = all.filter(isPsychCrisis)
  const watch = all.filter(isPsychWatch)
  const lines = [`心理摸排共 ${all.length} 条记录`]
  if (crisis.length) {
    lines.push(`其中 ${crisis.length} 条处于高危或危机状态：${nameList(crisis, p => p.studentName, {}, 8)}`)
    lines.push('建议尽快安排一对一谈话并评估是否需要转介')
  } else {
    lines.push('当前没有处于高危或危机状态的记录')
  }
  if (watch.length) lines.push(`另有 ${watch.length} 条需要持续观察`)
  return withShape('psych', all, opts, {
    lines,
    refs,
    // 隐私开关已删除：心理记录同样显示全名（数据纯本机，不脱敏不加密）
    containsNames: crisis.length > 0,
    narratable: false
  })
}

/**
 * 考勤
 * 口径**全部来自 alertRules.buildContext**（:313-323），不自己数 attendance，
 * 否则一旦 buildContext 调整，告警和图上的数字就会分叉。
 */
function buildAttendance(store, opts) {
  const allCtxs = buildContext(store)
  const refs = [{ label: '考勤管理', route: '/attendance' }]
  const trackedAll = allCtxs.filter(c => c.monthAttendanceRate >= 0)
  if (!trackedAll.length) {
    return { lines: ['本月还没有考勤记录，请先到「考勤管理」录入'], refs, isEmpty: true, narratable: false }
  }
  // buildContext 算的是**每个学生**的本月出勤率，所以按班级/性别筛它，
  // 是"把已经算好的结果按人挑一遍"，不会动到任何口径（不是重算一遍出勤率）。
  // 但时间维度筛不了：这个意图的口径天生就是"本月"（见 FILTER_SPECS.scoped），
  // 用户说"上个月的考勤"时不会静默按本月答，会走"条件用不上"的明说路径。
  const active = activeFiltersFor('attendance', opts)
  const ctxs = active
    ? allCtxs.filter(c => rowMatches({ studentName: c.name }, active, FILTER_SPECS.attendance, opts && opts.lookup))
    : allCtxs
  // 两个"空"要分开：筛完一个学生都不剩（说清是条件筛掉的），
  // 和筛剩下的这批人**本月一条考勤都没有**（那才是"本月还没有考勤记录"）
  if (!ctxs.length) return noMatchDraft('考勤', opts, refs)
  const tracked = ctxs.filter(c => c.monthAttendanceRate >= 0)
  if (!tracked.length) {
    return { lines: ['本月还没有考勤记录，请先到「考勤管理」录入'], refs, isEmpty: true, narratable: false }
  }
  const avg = Math.round(tracked.reduce((acc, c) => acc + c.monthAttendanceRate, 0) / tracked.length)
  const absent3 = ctxs.filter(c => c.consecutiveAbsent >= 3)
  const low = ctxs.filter(c => c.monthAttendanceRate >= 0 && c.monthAttendanceRate < 80)

  const lines = [
    `本月有考勤记录的学生 ${tracked.length} 名，平均出勤率 ${avg}%`,
    `出勤率低于 80% 的有 ${low.length} 名`
  ]
  if (absent3.length) {
    lines.push(`连续缺勤 3 次及以上的有 ${absent3.length} 名：${nameList(absent3, c => c.name, opts, 8)}`)
  } else {
    lines.push('没有连续缺勤 3 次及以上的学生')
  }
  // 形态吃的是 ctxs（每个学生一条），不是考勤记录 —— 出勤率这个口径在
  // buildContext 里，这里只按班级/性别/排名把已经算好的结果重排一遍
  return withShape('attendance', ctxs, opts, { lines, refs, containsNames: absent3.length > 0, narratable: false })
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
function buildGraduate(store, opts) {
  const raw = store.graduate || []
  const refs = [{ label: '毕业生就业', route: '/graduate' }]
  if (!raw.length) {
    return { lines: ['暂无毕业生就业数据'], refs, isEmpty: true, narratable: false }
  }
  const list = filterRows(raw, 'graduate', opts)
  if (!list.length) return noMatchDraft('就业去向', opts, refs)
  const { total, signed, pending, employed, rate } = employmentStats(list)
  const lines = [
    `就业去向共登记 ${total} 人`,
    `已签约 ${signed} 人，落实去向 ${employed} 人，落实率 ${rate}%`,
    `待就业 ${pending} 人`
  ]
  if (pending) lines.push('建议对待就业的学生逐个摸排意向')
  return withShape('graduate', list, opts, { lines, refs, narratable: true })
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
function buildTasks(store, opts) {
  const raw = store.tasks || []
  const refs = [{ label: '工作任务', route: '/tasks' }]
  if (!raw.length) {
    return { lines: ['暂无工作任务'], refs, isEmpty: true, narratable: false }
  }
  // 只支持按时间筛（任务不挂学生）。筛的是 dueDate ——「这周到期的任务」是这么读的
  const tasks = filterRows(raw, 'tasks', opts)
  if (!tasks.length) return noMatchDraft('工作任务', opts, refs)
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
  // 刻意不带任务标题：标题里常常写着学生姓名，一带就等于把名单送进了叙述层
  return withShape('tasks', tasks, opts, { lines, refs, narratable: true })
}

/** 谈话与回访：口径同 Talks.vue:149-156 */
function buildTalks(store, opts) {
  const raw = store.talks || []
  const refs = [{ label: '谈心谈话', route: '/talks' }]
  if (!raw.length) {
    return { lines: ['暂无谈话记录，请先到「谈心谈话」录入'], refs, isEmpty: true, narratable: false }
  }
  const talks = filterRows(raw, 'talks', opts)
  if (!talks.length) return noMatchDraft('谈心谈话', opts, refs)
  const thisMonth = toDateStr().slice(0, 7)
  const month = talks.filter(t => (t.date || '').startsWith(thisMonth)).length
  const pending = talks.filter(t => t.followUp && !t.followUpDone)
  const overdue = pending.filter(t => t.followUpDate && t.followUpDate < toDateStr())
  const unique = new Set(talks.map(t => t.studentName).filter(Boolean)).size
  const lines = [
    `共 ${talks.length} 条谈话记录，覆盖 ${unique} 名学生`,
    `本月完成 ${month} 人次`
  ]
  if (pending.length) {
    lines.push(`待回访 ${pending.length} 条，其中已逾回访日期 ${overdue.length} 条`)
  } else {
    lines.push('没有待回访的记录')
  }
  return withShape('talks', talks, opts, { lines, refs, narratable: true })
}

/**
 * 重点学生：L1/L2/L3 口径同 Focus.vue:84-86
 * （那里的 level 字段与表单一致，没有心理那种 schema 分裂）
 * 姓名跟随隐私开关 —— 与 Ai.vue 原有行为一致。
 */
function buildFocus(store, opts) {
  const raw = store.focus || []
  const refs = [{ label: '重点学生', route: '/focus' }, { label: '学生档案', route: '/students' }]
  if (!raw.length) {
    return { lines: ['当前没有重点关注的记录'], refs, isEmpty: true, narratable: false }
  }
  const all = filterRows(raw, 'focus', opts)
  if (!all.length) return noMatchDraft('重点关注', opts, refs)
  const byLevel = lv => all.filter(f => f.level === lv)
  const l1 = byLevel('L1'), l2 = byLevel('L2'), l3 = byLevel('L3')
  const lines = [`重点关注共 ${all.length} 人：一级 ${l1.length} 人，二级 ${l2.length} 人，三级 ${l3.length} 人`]
  if (l1.length) {
    lines.push(`一级关注：${nameList(l1, f => f.studentName, opts, 8)}`)
    lines.push('建议及时安排谈话')
  }
  return withShape('focus', all, opts, { lines, refs, containsNames: l1.length > 0, narratable: false })
}

/** 学业预警：口径同 Warnhelp.vue:96-98，姓名跟随隐私开关 */
function buildWarnhelp(store, opts) {
  const raw = store.warnhelp || []
  const refs = [{ label: '学业预警', route: '/warnhelp' }]
  if (!raw.length) {
    return { lines: ['暂无学业预警记录'], refs, isEmpty: true, narratable: false }
  }
  const all = filterRows(raw, 'warnhelp', opts)
  if (!all.length) return noMatchDraft('学业预警', opts, refs)
  const active = all.filter(w => w.status === '预警中')
  const helped = all.filter(w => w.status === '已帮扶').length
  const resolved = all.filter(w => w.status === '已解除').length
  const lines = [
    `学业预警共 ${all.length} 条`,
    `预警中 ${active.length} 条，已帮扶 ${helped} 条，已解除 ${resolved} 条`
  ]
  if (active.length) {
    lines.push(`预警中学生：${nameList(active, w => w.studentName, opts, 8)}`)
  }
  return withShape('warnhelp', all, opts, { lines, refs, containsNames: active.length > 0, narratable: false })
}

/**
 * 规则告警：直接吃 scanAlerts 的结果，只汇总数量与最高等级，不复述规则原文
 * （规则原文由告警面板负责展示；这里复述会立刻和那边的措辞分叉）。
 */
function buildAlerts(store) {
  const alerts = scanAlerts(store)
  const refs = [{ label: '学生档案', route: '/students' }]
  if (!alerts.length) {
    return { lines: ['当前没有触发任何预警规则'], refs, isEmpty: true, narratable: false }
  }
  const bySev = sev => alerts.filter(a => a.severity === sev)
  const critical = bySev('critical'), warning = bySev('warning'), info = bySev('info')
  const lines = [
    `预警规则共触发 ${alerts.length} 条：严重 ${critical.length} 条，警告 ${warning.length} 条，提示 ${info.length} 条`
  ]
  if (critical.length) {
    lines.push(`严重级别涉及 ${new Set(critical.map(a => a.studentName).filter(Boolean)).size} 名学生`)
    lines.push(`规则：${[...new Set(critical.map(a => a.ruleName))].join('、')}`)
  }
  return { lines, refs, narratable: true }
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
function buildBrief(store, opts) {
  const students = store.students || []
  const refs = [{ label: '学生档案', route: '/students' }, { label: '工作任务', route: '/tasks' }]
  if (!students.length) {
    return { lines: ['还没有学生档案数据，请先到「学生档案」录入或导入'], refs, isEmpty: true, narratable: false }
  }
  const range = (opts && opts.filters && opts.filters.range) || defaultMonthRange()
  const rangeLabel = (range && range.label) || '本月'
  const inR = (r) => inRange(recordDateStr(r), range)
  const talks = (store.talks || []).filter(inR)
  const attendanceAll = (store.attendance || []).filter(inR)
  // 考勤异常只计三种异常类型 —— fixture 里可能有"出勤"占位记录，不能算进异常
  const attendance = attendanceAll.filter(a => ['请假', '缺勤', '迟到'].includes(a.type || a.status))
  const tasks = store.tasks || []
  const done = tasks.filter(t => t.status === 'done').length
  const overdue = tasks.filter(isTaskOverdue)
  const warnActive = (store.warnhelp || []).filter(w => w.status === '预警中')
  const focusL1 = (store.focus || []).filter(f => f.level === 'L1')
  const pc = (store.pcontact || []).filter(inR)
  const dis = (store.discipline || []).filter(inR)
  const hon = (store.honor || []).filter(inR)
  const attTypeCount = (k) => attendance.filter(a => (a.type || a.status) === k).length
  const classes = new Set(students.map(s => s.class).filter(Boolean)).size
  const covered = new Set(talks.map(t => t.studentName).filter(Boolean)).size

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

/** 记录日期：date 优先，考勤兼容 startDate，截前 10 位后按字符串比大小 */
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
function buildSummary(store) {
  const students = store.students || []
  const ctxs = buildContext(store)
  const thisMonth = toDateStr().slice(0, 7)
  const talks = (store.talks || []).filter(t => (t.date || '').startsWith(thisMonth))
  const talkStudents = new Set(talks.map(t => t.studentName).filter(Boolean))
  const tasks = store.tasks || []
  const overdue = tasks.filter(isTaskOverdue)   // 同 taskStats.js，与任务页/首页一致
  const warnActive = (store.warnhelp || []).filter(w => w.status === '预警中')
  const focusL1 = (store.focus || []).filter(f => f.level === 'L1')
  const crisis = (store.psych || []).filter(isPsychCrisis)
  const notTalked = ctxs.filter(c => c.daysSinceLastTalk >= 30)

  const lines = [
    `本月工作概况：在册学生 ${students.length} 名`,
    `本月完成谈话 ${talks.length} 人次，覆盖 ${talkStudents.size} 名学生`
  ]
  if (notTalked.length) lines.push(`另有 ${notTalked.length} 名学生超过 30 天没有谈话记录`)
  lines.push(`工作任务 ${tasks.length} 项，其中未完成 ${tasks.filter(t => t.status !== 'done').length} 项，逾期 ${overdue.length} 项`)
  lines.push(`学业预警中 ${warnActive.length} 条，一级重点关注 ${focusL1.length} 人，心理高危或危机 ${crisis.length} 人`)
  return { lines, refs: [{ label: '工作任务', route: '/tasks' }], narratable: true }
}

/** 班级概况：最泛的一类问法 */
function buildOverview(store) {
  const students = store.students || []
  const refs = [{ label: '学生档案', route: '/students' }]
  if (!students.length) {
    return { lines: ['还没有学生档案数据，请先到「学生档案」录入或导入'], refs, isEmpty: true, narratable: false }
  }
  const classes = new Set(students.map(s => s.class).filter(Boolean))
  const focus = (store.focus || []).filter(f => f.level && f.level !== 'L0')
  const pending = (store.tasks || []).filter(t => t.status !== 'done')
  const lines = [
    `当前在册学生 ${students.length} 名，分布在 ${classes.size} 个班级`
  ]
  if (focus.length) lines.push(`重点关注 ${focus.length} 人`)
  lines.push(`待办工作任务 ${pending.length} 项，谈话记录 ${(store.talks || []).length} 条`)
  return { lines, refs, narratable: true }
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
function isStudentFilterQuery(question, students = []) {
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
function buildStudents(store, opts) {
  const refs = [{ label: '学生档案', route: '/students' }]
  const students = store.students || []
  if (!students.length) {
    return { lines: ['还没有学生档案数据，请先到「学生档案」录入或导入'], refs, isEmpty: true, narratable: false }
  }
  const f = opts.filters || {}
  const matched = students.filter(s => studentMatches(s, f, store))
  if (!matched.length) {
    return noMatchDraft('学生', opts, refs)
  }
  // 名单 ≤10 个全列，更多只列前 10 再收尾
  const shown = matched.slice(0, 10).map(s => s && s.name).filter(Boolean).join('、')
  const more = matched.length > 10 ? `，另有 ${matched.length - 10} 人` : ''
  // 回显只看学生档案**支持**的维度（班级/性别/学生属性）：status 这类记录域
  // 条件不混进来 —— 否则「正式党员」会回显成「状态 正式党员 · 政治面貌 党员」，
  // 学生名单却根本没按状态筛过，比不显示更误导
  const cond = describeFilters(activeFiltersFor('students', opts)) || '在册'
  const lines = [
    `符合「${cond}」的学生有 ${matched.length} 名`,
    `${shown}${more}`
  ]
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
function makeCountBuilder(domainKey) {
  return function buildDomainCount(store, opts) {
    const def = DOMAINS[domainKey]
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
    const names = new Set(rows.map(r => r && r.studentName).filter(Boolean))
    if (names.size) lines.push(`涉及 ${names.size} 名学生`)
    return withShape(domainKey, rows, opts, { lines, refs, narratable: true })
  }
}

/* ────────────────────────── 学生信息与记录查询（按姓名直接取数） ────────────────────────── */

/** 学生档案字段 → 问题里的说法（同义词）。key 对应 student 对象字段。顺序即展示顺序。 */
const STUDENT_INFO_WORDS = {
  phone: ['电话', '手机', '联系方式', '手机号', '号码', '联系电话', '联系号码'],
  idCard: ['身份证', '身份证号', '身份证号码'],
  studentNo: ['学号'],
  dorm: ['宿舍', '寝室', '公寓', '住在', '住哪', '住在哪', '住哪里'],
  homeAddr: ['家庭住址', '家庭地址', '住址', '地址', '家在哪', '家在哪里', '家在哪儿'],
  hometown: ['籍贯', '家乡', '老家'],
  birthday: ['生日', '出生日期', '出生年月', '多大', '年龄', '几岁'],
  nation: ['民族'],
  gender: ['性别', '男的女的', '是男是女', '男生女生'],
  class: ['班级', '几班', '哪个班', '什么班', '在哪个班'],
  major: ['专业', '什么专业'],
  department: ['学院', '什么学院'],
  politicalStatus: ['政治面貌', '政治状态'],
  email: ['邮箱', '电子邮件'],
  qq: ['QQ', 'qq'],
  hukou: ['户口', '户籍', '户口在哪', '户籍在哪'],
  emergency: ['紧急联系人', '家长电话', '联系人', '家属电话', '监护人'],
  family: ['家庭情况', '家庭成员', '家庭', '家人', '家里'],
  notes: ['备注', '情况备注']
}

const STUDENT_FIELD_LABELS = {
  phone: '电话', idCard: '身份证号', studentNo: '学号', dorm: '宿舍',
  homeAddr: '家庭住址', hometown: '籍贯', birthday: '生日', nation: '民族',
  gender: '性别', class: '班级', major: '专业', department: '学院',
  politicalStatus: '政治面貌', email: '邮箱', qq: 'QQ', hukou: '户籍',
  emergency: '紧急联系人', family: '家庭情况', notes: '备注'
}

/** 由出生日期算周岁（格式 YYYY-MM-DD / YYYY-M-D），算不出返回 null */
function calcAge(birthday) {
  const m = String(birthday || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (!m) return null
  const b = new Date(+m[1], +m[2] - 1, +m[3])
  if (Number.isNaN(b.getTime())) return null
  const now = new Date()
  let age = now.getFullYear() - b.getFullYear()
  const beforeBirthday =
    now.getMonth() < b.getMonth() ||
    (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())
  if (beforeBirthday) age -= 1
  return age
}

/**
 * 从问题里提取学生姓名：**最长全名优先**（"张伟的处分" 不会先被 "伟的" 截走），
 * 找不到全名时支持「马*」这类模糊写法，返回同姓学生名单。
 * @returns {string | {fuzzy:string,names:string[]} | null}
 */
function extractStudentName(question, students) {
  const q = String(question || '')
  if (!students || !students.length || !q) return null
  const names = [...new Set(students.map(s => String(s.name || '')).filter(Boolean))]
  if (!names.length) return null
  const sorted = names.slice().sort((a, b) => b.length - a.length)
  for (const n of sorted) {
    if (q.includes(n)) return n
  }
  const m = q.match(/([\u4e00-\u9fa5])[*＊]/)
  if (m) {
    const same = names.filter(n => n.startsWith(m[1]))
    if (same.length) return { fuzzy: m[1], names: same }
  }
  return null
}

/** 按姓名匹配 resolve 出学生记录（支持重名：全部返回） */
function resolveStudentMatches(studentMatch, store) {
  const students = store.students || []
  if (typeof studentMatch === 'string') {
    return students.filter(s => String(s.name) === studentMatch)
  }
  return students.filter(s => studentMatch.names.includes(String(s.name)))
}

/** 命中问题的学生档案字段（多个字段词可同时命中，如「电话以及身份证号」） */
function matchedStudentFields(question) {
  const q = String(question || '')
  const hits = []
  for (const [key, words] of Object.entries(STUDENT_INFO_WORDS)) {
    if (words.some(w => q.includes(w))) hits.push(key)
  }
  return hits
}

/** 把学生档案某字段渲染成人话（宿舍 / 紧急联系人 / 家庭情况需要拼装） */
function renderStudentField(student, key) {
  const s = student || {}
  switch (key) {
    case 'dorm':
      return [s.dormBuilding, s.dormRoom].filter(Boolean).join('') || '未登记'
    case 'emergency': {
      const text = [s.emergencyContact, s.emergencyRelation && `（${s.emergencyRelation}）`, s.emergencyPhone].filter(Boolean).join('')
      return text || '未登记'
    }
    case 'family': {
      const fam = s.family
      if (!fam || !Array.isArray(fam.members) || !fam.members.length) return '未登记'
      const members = fam.members.map(m => {
        const bits = [m.role, m.name, m.job && `（${m.job}）`, m.health && m.health !== '无' ? `身体${m.health}` : '', m.note && m.note !== '无' ? `备注：${m.note}` : ''].filter(Boolean)
        return bits.join(' ')
      })
      return `${fam.count || members.length + 1} 口人：${members.join('；')}`
    }
    case 'birthday': {
      const b = s.birthday
      if (!b) return '未登记'
      const age = calcAge(b)
      return `${b}${age != null ? `（${age} 岁）` : ''}`
    }
    default:
      return s[key] || '未登记'
  }
}

/**
 * 学生档案字段查询。
 * 字段词命中才作答（"张伟的电话"）；force=true 时无字段词也给出常用信息（"张伟"）。
 */
function buildStudentInfoAnswer(question, studentMatch, store, options = {}) {
  const students = resolveStudentMatches(studentMatch, store)
  if (!students.length) return null
  const fields = matchedStudentFields(question)
  const force = options.force && !fields.length
  // 没有字段词、也不是 force（只有姓名）：让位给关联记录查询
  if (!force && !fields.length) return null
  const lines = []
  for (const s of students) {
    lines.push(`${s.name} · ${s.class || ''} · ${s.gender || ''}`)
    if (force) {
      for (const k of ['studentNo', 'phone', 'idCard', 'dorm', 'homeAddr', 'politicalStatus', 'nation', 'birthday', 'emergency', 'family']) {
        lines.push(`· ${STUDENT_FIELD_LABELS[k]}：${renderStudentField(s, k)}`)
      }
    } else {
      for (const k of fields) {
        lines.push(`· ${STUDENT_FIELD_LABELS[k]}：${renderStudentField(s, k)}`)
      }
    }
  }
  if (!lines.length) return null
  return {
    lines,
    refs: [{ label: '打开档案', route: '/students' }],
    containsNames: true,
    narratable: false,
    isEmpty: false
  }
}

/** 命中问题的业务域（用 DOMAINS.words，与统计意图同一套词表） */
function matchedRecordDomains(question) {
  const q = String(question || '')
  const hits = []
  for (const [key, def] of Object.entries(DOMAINS)) {
    if (!def || !Array.isArray(def.words)) continue
    if (def.words.some(w => q.includes(w))) hits.push(key)
  }
  return hits
}

/** 把一条记录渲染成一行（取字段表里前几个有值的字段，字段表缺失时兜底取对象自有字段） */
function renderRecordRow(domainKey, record) {
  const def = RECORD_EDITOR_FIELDS[domainKey]
  const fields = def && Array.isArray(def.fields) ? def.fields : null
  const skip = new Set(['id', 'studentName', 'studentId', 'student_id', 'student_name'])
  let picks
  if (fields) {
    picks = fields.filter(f => f && f.key && !skip.has(f.key)).map(f => [f.label || f.key, f.key]).slice(0, 4)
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
function buildStudentRecordsAnswer(question, studentMatch, store, options = {}) {
  const students = resolveStudentMatches(studentMatch, store)
  if (!students.length) return null
  const q = String(question || '')
  const all = /(记录|相关|所有|全部|近况)/.test(q)
  const domains = all
    ? STUDENT_COLLECTIONS.map(c => c.key)
    : matchedRecordDomains(q).filter(k => STUDENT_COLLECTIONS.some(c => c.key === k) && !(options.skipDomains || []).includes(k))
  if (!domains.length) return null

  const lines = []
  const refs = [{ label: '打开档案', route: '/students' }]
  const rowLimit = 8
  for (const s of students) {
    lines.push(`${s.name} · ${s.class || ''} · ${s.gender || ''}`)
    for (const key of domains) {
      const rows = (store[key] || []).filter(r => String(r.studentName || '') === String(s.name))
      const title = (RECORD_EDITOR_FIELDS[key] && RECORD_EDITOR_FIELDS[key].title) || key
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
      const route = DOMAINS[key] && DOMAINS[key].route
      if (route && refs.length < 3) refs.push({ label: title, route })
    }
  }
  return { lines, refs, containsNames: true, narratable: false, isEmpty: false }
}

/**
 * 同时命中档案字段与业务域（如「马娜的成绩和宿舍」）时，把两份草稿合并成一份。
 * records 的首行是姓名标识（info 里已有同一行）—— 去掉，避免姓名在同一个气泡里出现两次。
 */
function mergeStudentDrafts(info, records) {
  const recLines = (records.lines || []).filter((_, i) => i !== 0)
  const refs = []
  const seen = new Set()
  for (const r of [...(info.refs || []), ...(records.refs || [])]) {
    if (!r || !r.route || seen.has(r.route)) continue
    seen.add(r.route)
    refs.push(r)
  }
  return {
    lines: [...(info.lines || []), '', ...recLines],
    refs: refs.slice(0, 3),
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
function detectMissingStudent(question, filters) {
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
  // 是筛条件的词（"本月""女生""九月份""班女生"…）也不是人名。
  // 判据不另立词表，直接用 queryFilters 抽出来的 raw —— 那是"哪些说法算条件"的
  // 同一处真相。另写一份必然漂移，漂移的表现就是某天又冒出
  // 「没有找到叫「本月」的学生档案」这种答非所问。
  const raws = (filters && filters.raw) || []
  if (raws.some(w => w && (name.includes(w) || w.includes(name)))) return null
  const knownWords = new Set(Object.values(DOMAINS).flatMap(d => (d.words || []).map(w => String(w))))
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
 */
function pickSuggest(list) {
  const arr = Array.isArray(list) ? list : []
  return arr
    .filter(q => q && typeof q.label === 'string' && typeof q.text === 'string')
    .map(q => ({ label: q.label, text: q.text }))
}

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
export function looksVagueQuestion(question) {
  return VAGUE_PATTERNS.test(String(question || ''))
}

/**
 * 兜底：**不假装理解**，也不把用户指向不存在的功能。
 *
 * @param {Array<{label:string,text:string}>} [suggest] 可点的后续问法（按当前页面给）。
 *   不传就退回通用清单 —— 兜底是**最需要有出口**的一种回答，让按钮随页面变好，
 *   但绝不能因为"调的人没传"就变成一句光秃秃的"我答不了"。
 * @param {boolean} [clarify] 泛问（而非跑题）时，第一行改成邀请用户说清要问哪件事
 */
function buildHelp(suggest, clarify) {
  return {
    suggest: pickSuggest(suggest).length ? pickSuggest(suggest) : DEFAULT_QUICK_ASKS,
    clarify: !!clarify,
    lines: [
      clarify
        ? '这个问题我暂时还答不了，你是想问哪方面？'
        : '这个问题我暂时还答不了，目前我能直接回答：',
      '学生信息：直接问「马娜的电话/身份证/宿舍/家庭情况/年龄/班级」，或「马娜的处分/谈话/成绩/记录」',
      '成绩：平均得分率、及格率、优秀率',
      '心理：高危或危机记录',
      '考勤：本月出勤率、连续缺勤',
      '谈话：共多少条、几条待回访逾期',
      '重点学生：一级关注名单',
      '待办：未完成与逾期',
      '就业：签约人数与落实率',
      '预警：预警中记录与规则告警',
      '概况与总结：整体数字',
      '其他登记类（宿舍、请假、处分、评优、困难、党团、安全、竞赛、班会等）：有多少条记录',
      '可以一句话问好几件事，比如「成绩和考勤都怎么样」',
      // 这行字原来指着"上面的快捷按钮"，而那几个按钮在欢迎块里、一开口就没了 ——
      // 指的是一处**不存在**的地方。现在它们在输入区上方常驻（且本气泡自己也带一排），
      // 所以改成"下面"。
      '换个问法试试，或者点下面的快捷按钮'
    ],
    refs: [],
    narratable: false
  }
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
  { id: 'students', title: '学生档案筛选', match: (q, students) => isStudentFilterQuery(q, students), build: buildStudents },
  { id: 'scores', title: '成绩分布', match: termsToRegex(DOMAINS.scores.words), build: buildScores },
  { id: 'psych', title: '心理摸排', match: termsToRegex(DOMAINS.psych.words), build: buildPsych },
  { id: 'attendance', title: '考勤情况', match: termsToRegex(DOMAINS.attendance.words), build: buildAttendance },
  { id: 'graduate', title: '毕业去向', match: termsToRegex(DOMAINS.graduate.words), build: buildGraduate },
  { id: 'talks', title: '谈话与回访', match: termsToRegex(DOMAINS.talks.words), build: buildTalks },
  { id: 'tasks', title: '待办任务', match: termsToRegex(DOMAINS.tasks.words), build: buildTasks },
  { id: 'warnhelp', title: '学业预警', match: termsToRegex(DOMAINS.warnhelp.words), build: buildWarnhelp },
  // 预警规则面板（模块 4）：规则的"定义清单" —— 排在 warnhelp / alerts 之前，
  // 「预警规则」里的'预警'与'规则'分别会被那两域截走，面板必须先接
  { id: 'alertpanel', title: '预警规则面板', match: termsToRegex(DOMAINS.alertpanel.words), build: buildAlertPanel },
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
  { id: 'party', title: '党团发展', match: (q, students) => {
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
    build: (store, opts) => buildModuleExport(store, { ...(opts || {}), moduleId: extractModuleId((opts && opts.question) || '') })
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
      const k = `${r && r.route}|${r && r.label}`
      if (seen.has(k)) continue
      seen.add(k)
      refs.push(r)
    }
  }
  // 换了视角的话，是换成了哪一种（3c-3）。多栏目合并时形态是同一个，取第一个
  // 生效的即可 —— 一段都没生效（都答不了这个形态）时是 null，"当前视角"就不算数
  const shaped = parts.find(p => p.draft.shapeMode)
  return {
    lines,
    refs,
    cards,
    shapeMode: shaped ? shaped.draft.shapeMode : null,
    narratable: parts.every(p => p.draft.narratable !== false),
    containsNames: parts.some(p => !!p.draft.containsNames),
    isEmpty: parts.every(p => !!p.draft.isEmpty)
  }
}

/** 跑一个意图，把它算崩的情形包成如实说明（不回退成胡编） */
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
 * @param {Object} store appStore 实例
 * @param {Object} [options]
 * @param {boolean} [options.maskNames=true] 是否对姓名脱敏（对应界面的隐私开关）
 * @param {Array<{label:string,text:string}>} [options.suggest] 落回兜底时给的可点问法，
 *   由调用方按**当前页面**给出（见 utils/ai/pageContext.js）。传空就用通用清单。
 *   这一层不认识路由，也不该认识 —— 路由是界面的事，这里只负责把给它的东西放上去。
 * @returns {ReturnType<typeof assemble>}
 */
export function answerQuestion(question, store, options = {}) {
  const q = String(question || '')
  const s = store || {}
  // 隐私开关已删除：姓名一律不脱敏（数据纯本机）。参数保留仅为兼容旧调用。
  const now = options.now || new Date()
  const classTok = classTokens(q, s.students || [])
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
  const shape = options.shape !== undefined
    ? options.shape
    : parseShape(q, { classTokens: classTok, now })
  const opts = {
    maskNames: false,
    suggest: null,
    ...options,
    // 模块导出等意图需要读原文来识别目标模块
    question: q,
    // 对比的两侧和筛条件抢同一个维度时，维度让给对比（见 reconcileFilters）
    filters: reconcileFilters(shape, filters0),
    shape,
    now,
    // 记录 → 班级 / 性别 的查表函数。在这里建好一次、随 opts 带下去，
    // 而不是让每个 build 函数各建一份（13 个域就是 13 遍全表扫描）
    lookup: options.lookup || studentLookup(s)
  }

  // ── ① 学生信息 / 关联记录查询：按姓名直接取数，优先级最高 ──
  const student = extractStudentName(q, s.students || [])
  if (student) {
    const info = buildStudentInfoAnswer(q, student, s)
    const fields = matchedStudentFields(q)
    // 字段与业务域同时命中（如「马娜的成绩和宿舍」）→ 合并成一份，两个都答
    const records = buildStudentRecordsAnswer(q, student, s, { skipDomains: fields })
    const who = [{ id: 'studentInfo', title: '学生信息' }]
    // 按姓名取数这条路不吃班级/时间条件（"张伟上个月的谈话"仍会列出全部谈话）。
    // 这一点**必须说出来** —— 否则用户看到"筛选条件没生效"无从判断是没筛还是筛完一样
    const wrap = (d) => withFilterLines(d, who, opts)
    if (info && records) return assembleAnswer('studentMixed', '学生信息与记录', wrap(mergeStudentDrafts(info, records)))
    if (info) return assembleAnswer('studentInfo', '学生信息', wrap(info))
    if (records) return assembleAnswer('studentRecords', '学生记录', wrap(records))
    return assembleAnswer('studentInfo', '学生信息', wrap(buildStudentInfoAnswer(q, student, s, { force: true })))
  }
  const miss = detectMissingStudent(q, opts.filters)
  if (miss) return assembleAnswer('studentInfo', '学生信息', miss)

  // ── ② 制度问答：学业预警 / 补考 / 重修 / 免修免听 / 贫困认定等 ──
  //    排在统计意图之前：问"黄色预警的标准"要的是制度条文，不是成绩统计。
  const policy = buildPolicyAnswer(q, s)
  if (policy) return assembleAnswer(policy.id, policy.title, policy.draft)

  const testMatch = (i, qq) => typeof i.match === 'function'
    ? i.match(qq, s.students || [])
    : i.match.test(qq)
  const specific = INTENTS.filter(i => testMatch(i, q) && !i.broad)
  const broad = INTENTS.filter(i => testMatch(i, q) && i.broad)
  const hits = specific.length ? specific : broad

  if (!hits.length) {
    return assembleAnswer('help', '我能回答什么', buildHelp(opts.suggest, looksVagueQuestion(q)))
  }

  const parts = hits.map(intent => ({ intent, draft: runIntent(intent, s, opts) }))
  const primary = parts[0].intent
  const title = parts.length === 1
    ? primary.title
    : parts.map(p => p.intent.title).join(' · ')
  const mergeTo = (draft) => {
    // 条件交代在最前、"没采用"在最后；形态说不清的栏目的说明再往后挂一行
    const merged = withFilterLines(draft, parts.map(p => p.intent), opts)
    const sNotes = shapeNoteLines(parts.map(p => p.intent), opts)
    return sNotes.length ? { ...merged, lines: [...merged.lines, ...sNotes] } : merged
  }
  return assembleAnswer(primary.id, title, {
    ...mergeTo(mergeDrafts(parts)),
    ids: parts.map(p => p.intent.id)
  })
}

/** 供界面展示"我能答什么"用（帮助意图的静态文本） */
export function helpText() {
  return assembleAnswer('help', '我能回答什么', buildHelp()).text
}
