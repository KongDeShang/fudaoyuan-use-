/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 口径登记表（**唯一真源**）
 *
 * 这个文件回答的问题只有一个：**这个数字是怎么算出来的？**
 * 每个可计算指标都登记它的集合、公式、分母，以及"与别处口径是否一致"。
 *
 * ── 为什么需要它 ──────────────────────────────────────────────────
 * 项目里同一个业务数字在多个地方各算一遍，靠"大家记得改"维持一致。
 * 成绩及格率曾在 `answer.js` 与 `Scores.vue` 里各写一套 —— 一边按得分率、
 * 一边按绝对分，两边都能自圆其说，用户拿两个页面的数字一对就蒙了。
 * 这两条已在 10-03 第 1 刀统一，划掉的记录留在下方 CONVERGED。
 *
 * 更关键的是：AI 助手一旦要"让本地模型写查询"，模型推不出"分母要排除未填满分的
 * 记录"这种业务约定。**两处不一致会被放大成无穷多**。所以先把口径写在这里，
 * 它同时是：① 模型写查询后的校验依据；② 给人看的口径说明书。
 *
 * ── 三条铁律 ──────────────────────────────────────────────────────
 * 1. **只登记，不改变**。这个文件不改任何数字。发现两处不一致，登记进
 *    DIVERGENCES 并写清两侧算法与影响，**不擅自统一** —— 改口径是业务决策。
 *    统一之后把条目移进 CONVERGED 并写明判给哪一边、依据是什么。
 * 2. **字段表不在这里重抄**。记录域字段直接取自 `recordEditorFields.js`，
 *    学生关联键取自 `studentDataHealth.js` 的 STUDENT_COLLECTIONS —— 两张表
 *    都已是各自领域的唯一来源，抄一份必然漂移。这里只补它们没有的（学生 / 任务）。
 * 3. **拿不准就不登记**。没有登记的口径，宁可让上层说"这个算不出来"，
 *    也不要在这里编一个看起来合理的公式。
 */

import { RECORD_EDITOR_FIELDS } from '../utils/recordEditorFields'
import { STUDENT_COLLECTIONS } from '../utils/studentDataHealth'

/* ────────────────────────────── 集合 ────────────────────────────── */

/**
 * 学生档案：store.students 的元素。字段取自 `utils/normalize.js`
 * 的 normalizeStudent（那是学生对象的唯一构造口）。
 */
const STUDENT_FIELDS = [
  { key: 'name', label: '姓名', type: 'input' },
  { key: 'studentNo', label: '学号', type: 'input' },
  { key: 'gender', label: '性别', type: 'select', options: ['男', '女'] },
  { key: 'class', label: '班级', type: 'input' },
  { key: 'major', label: '专业', type: 'input' },
  { key: 'grade', label: '年级', type: 'input' },
  // G-7：电话/宿舍/籍贯都足以定位到具体学生，与身份证同一档：
  // 不进模型可用的查询 schema，也不参与统计。
  { key: 'phone', label: '联系电话', type: 'input', sensitive: true },
  { key: 'idCard', label: '身份证号', type: 'input', sensitive: true },
  { key: 'status', label: '学籍状态', type: 'input' },
  { key: 'eduYears', label: '学制年限', type: 'number' },
  { key: 'dorm', label: '宿舍', type: 'input', sensitive: true },
  { key: 'nativePlace', label: '籍贯', type: 'input', sensitive: true },
  { key: 'politicalStatus', label: '政治面貌', type: 'input' },
  { key: 'graduateSchool', label: '毕业学校', type: 'input' }
]

/** 工作任务：store.tasks 的元素（字段取自 Tasks.vue 的表单与列表列） */
const TASK_FIELDS = [
  { key: 'title', label: '标题', type: 'input' },
  { key: 'status', label: '状态', type: 'select', options: ['todo', 'doing', 'done'] },
  { key: 'priority', label: '优先级', type: 'select', options: ['P0', 'P1', 'P2', 'P3'] },
  { key: 'dueDate', label: '截止日期', type: 'date' },
  { key: 'assignee', label: '负责人', type: 'input' }
]

/**
 * 记录上的**学生关联键**。
 *
 * 为什么 `recordEditorFields.js` 里没有它：那张表是**档案抽屉**的字段表 ——
 * 抽屉打开时"这条记录属于谁"已经定了，没道理再放一个学生选择器。只有各栏目页
 * 独立新增/编辑时才需要，所以由各 View 自己在 formFields 前面拼一行
 * `{ key: 'studentName', type: 'student', idKey: 'studentId' }`
 * （Attendance.vue / Scores.vue / Talks.vue… 共 17 个页面，Comp.vue 拼两处）。
 * 两边各自都对，但**查询**要的是记录上真实存在的键 —— 少了它，
 * "每个学生几门不及格"这类最自然的问法会被校验层判成"没有这个字段"。
 *
 * 只登记 `studentName`，**不登记 `studentId`**：后者是内部主键，用它分组只会
 * 输出一屏 id；且它在存量数据里可能缺（见 studentDataHealth 的体检/回填），
 * 名字还可能是旧的下划线写法。姓名列的键名才是稳定的那个。
 */
const STUDENT_LINK_FIELDS = [
  { key: 'studentName', label: '学生', type: 'input' }
]

/** 哪些集合挂到学生名下 —— 取自 studentDataHealth，不在这里另立一份 */
const LINKED_COLLECTIONS = new Set(STUDENT_COLLECTIONS.map(c => c.key))

/**
 * 可查询的集合登记表。
 * `fields` 有值 = 字段已知，可用于校验（3.4 的 schema 校验只认这里列出的字段）；
 * `fields: null` = **字段未登记**，校验层遇到它就拒绝，而不是猜。
 */
/** @type {Record<string, any>} */
export const COLLECTIONS = {
  students: { label: '学生档案', route: '/students', fields: STUDENT_FIELDS },
  tasks: { label: '工作任务', route: '/tasks', fields: TASK_FIELDS },
  courses: {
    label: '课程主数据',
    route: '/scores?tab=course',
    fields: [
      { key: 'name', label: '课程名称' },
      { key: 'code', label: '课程代码' },
      { key: 'term', label: '学期' },
      { key: 'classNames', label: '覆盖班级' },
      { key: 'credit', label: '学分' },
      { key: 'assessmentMethod', label: '考核方式' },
      { key: 'gradeMode', label: '成绩构成' },
      { key: 'usualWeight', label: '平时占比' },
      { key: 'finalWeight', label: '期末占比' },
      { key: 'fullScore', label: '满分' },
      { key: 'status', label: '状态' },
      { key: 'notes', label: '备注' }
    ]
  }
}

// 记录域：字段直接引用 recordEditorFields，不重抄
for (const [key, def] of Object.entries(RECORD_EDITOR_FIELDS)) {
  const editorFields = def.fields || []
  // 挂到学生名下的域，可查询字段 = 编辑器字段 + 学生关联键。
  // `editorFields` 单独留一份**同一个数组对象**：编辑器仍是它唯一的读者，
  // 而校验层读 `fields`。两份都按引用给出，谁也不抄谁。
  const fields = LINKED_COLLECTIONS.has(key)
    ? [...editorFields, ...STUDENT_LINK_FIELDS]
    : editorFields
  COLLECTIONS[key] = { label: def.title || key, route: null, editorFields, fields, viaEditor: true }
}
// 这些域在 store 上有集合、但此前没有登记字段 —— v2.4（1.3.2）补上：
// 字段一律取自**对应页面/规范化器的真实字段**（Tasks.vue 日程、班会/政策/竞赛/课程表
// 各 View、Alumni.vue 毕业生归档），不靠猜。有字段 = 模型查询/校验可以放心用；
// 不再返回 `fields: null`（null 会让校验层一律拒绝，等于这些栏目对 AI 永远是黑盒）。
const UNREGISTERED_FIELDS = {
  timetable: [
    { key: 'className', label: '班级' }, { key: 'term', label: '学期' },
    { key: 'course', label: '课程' }, { key: 'teacher', label: '教师' },
    { key: 'location', label: '地点' }, { key: 'dayOfWeek', label: '星期' },
    { key: 'period', label: '节次' }, { key: 'weeks', label: '周次' },
    { key: 'credit', label: '学分' },
    { key: 'notes', label: '备注' }
  ],
  meeting: [
    { key: 'title', label: '主题' }, { key: 'date', label: '日期' },
    { key: 'type', label: '类型' }, { key: 'class', label: '班级' },
    { key: 'host', label: '主持' }, { key: 'content', label: '内容' },
    { key: 'attend', label: '参会' }, { key: 'notes', label: '备注' }
  ],
  policy: [
    { key: 'title', label: '标题' }, { key: 'category', label: '分类' },
    { key: 'status', label: '状态' }, { key: 'issuer', label: '发文单位' },
    { key: 'docNo', label: '文号' }, { key: 'date', label: '日期' },
    { key: 'effectiveDate', label: '生效日期' }, { key: 'tags', label: '标签' },
    { key: 'sourceUrl', label: '来源' }, { key: 'summary', label: '摘要' }
  ],
  comp: [
    { key: 'name', label: '竞赛名称' }, { key: 'compClass', label: '类别' },
    { key: 'level', label: '级别' }, { key: 'organizer', label: '主办方' },
    { key: 'date', label: '日期' }, { key: 'status', label: '状态' },
    { key: 'url', label: '链接' }, { key: 'notes', label: '备注' },
    { key: 'studentName', label: '学生姓名' }, { key: 'authorOrder', label: '作者排序' }
  ],
  // 日程（Tasks.vue 日程表 tab 的真实字段，见该文件 scheduleFields）
  node: [
    { key: 'title', label: '日程名称' }, { key: 'category', label: '分类' },
    { key: 'startDate', label: '开始日期' }, { key: 'endDate', label: '结束日期' },
    { key: 'notes', label: '备注' }
  ],
  // 毕业生（Alumni.vue 真实字段：一名毕业生 = 一条记录）
  alumni: [
    { key: 'name', label: '姓名' }, { key: 'class', label: '毕业班级' },
    { key: 'graduateBatch', label: '届别' }, { key: 'graduatedAt', label: '毕业时间' }
  ]
}
for (const [key, fields] of Object.entries(UNREGISTERED_FIELDS)) {
  if (!COLLECTIONS[key]) COLLECTIONS[key] = { label: key, route: null, fields }
  else COLLECTIONS[key].fields = fields
}

/**
 * 派生集合：不在 store 上，每次问都由规则现算（`derived: true`）。
 * 标出来是因为"取数"这一步对两者不一样 —— 拿 store.alerts 会得到 undefined，
 * 而它看起来又像是个普通集合名。
 */
COLLECTIONS.alerts = { label: '规则告警', route: '/', derived: true, fields: null }

/** 取一个集合的字段定义；未登记返回 null（调用方据此拒绝，不要猜） */
/** @param {any} collection */
export function fieldsOf(collection) {
  const c = COLLECTIONS[collection]
  return c && Array.isArray(c.fields) ? c.fields : null
}

/** 集合名是否合法 */
/** @param {any} collection */
export function isKnownCollection(collection) {
  return Object.prototype.hasOwnProperty.call(COLLECTIONS, collection)
}

/**
 * 字段名是否合法。字段未登记的集合一律返回 false ——
 * "没法确认它合法"和"它不合法"在这里必须给出同样的保守答案。
 */
/**
 * @param {any} collection
 * @param {any} field
 */
export function isKnownField(collection, field) {
  const fields = fieldsOf(collection)
  if (!fields) return false
  return fields.some((/** @type {any} */ f) => f.key === field)
}

/**
 * 可查询的操作原语名 —— `utils/ai/query.js` 导出的**全部 9 个**函数。
 *
 * 注意别把这表的作用搞混：真正拦模型的是 `modelQuery.js` 里的 `OPS`
 * （count / groupCount / topN / sum / avg / trend，是**另一种**更窄的 DSL 动词表），
 * 而这张表登记的是底下的原语工具箱，只被 `queryContract()` 拿去做展示与自检。
 *
 * 它之前缺登记 `sumBy` / `avgBy` / `rate`，理由是"数值小工具不构成查询语句" ——
 * 这个理由对 `rate` 勉强成立，对前两个不成立：`OPS.sum` / `OPS.avg` 两条查询
 * **就是**落在 `Q.sumBy` / `Q.avgBy` 上的（modelQuery.js 的 runModelQuery）。
 * 拿"是否构成查询语句"当取舍标准，等于给同一件事留两套说法，日后只会继续漂移。
 * 所以改成**可机械核对**的判据：与 query.js 的函数导出逐一相等，测试直接拿模块比对。
 */
export const OPERATIONS = [
  'sumBy', 'avgBy', 'rate',
  'filterBy', 'groupBy', 'topN',
  'compare', 'joinStudent', 'trend',
  // 批次二加的第七个原语：把记录按学生分组后既给排行榜、也给人均口径，
  // 两处用同一个分母（见 query.js 里 queryByStudent 的文件注释）
  'queryByStudent'
]

/* ────────────────────────────── 指标口径 ────────────────────────────── */

/**
 * 指标登记表。
 *
 * 字段含义：
 *   collection 取数的集合（store 上的键）
 *   value      量纲与精度（"百分数 / 整数"、"人数"）
 *   formula    公式，尽量写成能照着核对的形式
 *   denominator **分母怎么写** —— 口径分叉十次有九次出在这里，所以单列一项
 *   note       容易踩的地方
 */
/** @type {Record<string, any>} */
export const METRICS = {
  /* ── 成绩 ── */
  scoreAvgRate: {
    label: '平均得分率',
    collection: 'scores',
    value: '百分数，一位小数',
    formula: 'sum(score / fullScore) / N × 100（缺 fullScore 时按 100 计）',
    denominator: 'N = **有分数**的记录数；没填分数的记录（「重修中」、缺考）不进分母',
    note: '10-03 起缺满分的记录**不再剔除**，按百分制 100 计 —— 导入的成绩表常常'
      + '只有分数不开满分，剔除会让 AI 少报一大截，成绩页那边一直是按 100 算的。'
      + '结论里写明"其中 N 条未填满分"以便核对。'
      + '另注意：没填分数的记录旧写法按 0 分算（`s.score || 0`），会凭空造出不及格；现已排除。'
  },
  scorePassRate: {
    label: '及格率',
    collection: 'scores',
    value: '百分数，整数',
    formula: 'count(score / fullScore >= 0.6) / N × 100',
    denominator: 'N = 有分数的记录数，缺 fullScore 的按 100 计（与 scoreAvgRate 同一批记录）',
    note: '及格线 0.6 定义在 utils/scoreStats.js 的 PASS_RATIO，此处不复述数字。'
      + '10-03 第 1 刀起，成绩页/AI/档案抽屉/学业预警四处都走同一个 aggregateRates，'
      + '不再有"一边按得分率、一边按绝对分"的差别（原分叉已移入 CONVERGED）。'
  },
  scoreExcellentRate: {
    label: '优秀率',
    collection: 'scores',
    value: '百分数，整数',
    formula: 'count(score / fullScore >= 0.85) / N × 100',
    denominator: 'N = 有分数的记录数，缺 fullScore 的按 100 计（同 scoreAvgRate）',
    note: '优秀线 0.85 定义在 utils/scoreStats.js 的 EXCELLENT_RATIO，此处不复述数字。'
      + '与及格率同源（同一批记录、同一个 aggregateRates）。'
  },
  scoreFailed: {
    label: '不及格记录数',
    collection: 'scores',
    value: '条数 / 涉及人数',
    formula: 'count(score / fullScore < 0.6)',
    denominator: '无（计数）；样本与及格率同一批（有分数的记录）',
    note: '涉及人数按 studentName 去重，**不是**记录条数 —— 一个人挂两科只算一人。'
  },
  scoreGpa: {
    label: '平均学分绩点',
    collection: 'scores',
    value: '绩点，三位小数（满绩 4.0）',
    formula: 'Σ(绩点(每科最新已出成绩) × 学分) / Σ学分',
    denominator: 'Σ学分 = 每科**最新已出成绩**那条的学分：优先成绩自带，缺失时按班级+学期+课程匹配课表，都缺才按 1 计；样本是科目数，不是记录条数',
    note: '绩点档次表与「取最新」都在 utils/scoreStats.js，成绩页、档案抽屉、学业预警'
      + '三处读的是同一份 —— 10-03 之前预警自己写了一遍"平均得分率 × 4"的线性公式，'
      + '同一个学生会有两个绩点。'
  },

  /* ── 心理 ── */
  psychCrisis: {
    label: '高危或危机记录数',
    collection: 'psych',
    value: '条数',
    formula: 'count(isPsychCrisis(record))',
    denominator: '无',
    note: '判定在 utils/psych.js，首页 KPI、学生档案、AI 助手共用同一套。姓名一律脱敏。'
  },
  psychWatch: {
    label: '需持续观察记录数',
    collection: 'psych',
    value: '条数',
    formula: 'count(isPsychWatch(record))',
    denominator: '无',
    note: '与 psychCrisis 互斥的判定在 psych.js 里保证。'
  },

  /* ── 考勤 ── */
  attendanceAvgAbsence: {
    label: '平均缺勤占比',
    collection: 'attendance',
    value: '百分数，整数',
    formula: 'mean(monthAbsenceRate)',
    denominator: 'N = 本月有考勤记录的学生数（monthAbsenceRate >= 0 的）',
    note: '**不在这里重算**：口径来自 alertRules.buildContext 的 monthAbsenceRate（缺勤占比）。'
      + '写入方只登记异常（缺勤/请假/迟到），分母是「本月异常条数」而不是「应出勤」，'
      + '所以叫「缺勤占比」而非「出勤率」—— 与答案层 answerBuilders 同一套口径。'
  },
  attendanceHighAbsence: {
    label: '缺勤占比高于 20% 的学生数',
    collection: 'attendance',
    value: '人数',
    formula: 'count(monthAbsenceRate > 20)',
    denominator: '同 attendanceAvgAbsence 的分母（仅本月有记录者）'
  },
  attendanceAbsent3: {
    label: '连续缺勤 3 次及以上人数',
    collection: 'attendance',
    value: '人数',
    formula: 'count(consecutiveAbsent >= 3)',
    denominator: '无',
    note: 'consecutiveAbsent 由 alertRules.buildContext 给出。'
  },

  /* ── 谈话 ── */
  talksTotal: {
    label: '谈话记录总数',
    collection: 'talks',
    value: '条数',
    formula: 'count(*)',
    denominator: '无'
  },
  talksUniqueStudents: {
    label: '谈话覆盖学生数',
    collection: 'talks',
    value: '人数',
    formula: 'count(distinct studentName)',
    denominator: '无',
    note: '按姓名去重 —— 同一个人谈三次算一人。'
  },
  talksThisMonth: {
    label: '本月谈话人次',
    collection: 'talks',
    value: '条数',
    formula: 'count(date 的 YYYY-MM === 本月)',
    denominator: '无'
  },
  talksPendingFollowUp: {
    label: '待回访条数',
    collection: 'talks',
    value: '条数',
    formula: 'count(followUp && !followUpDone)',
    denominator: '无',
    note: '逾期回访是它的子集：followUpDate < 今天且未完成。'
  },

  /* ── 任务 ── */
  tasksByStatus: {
    label: '任务状态分布',
    collection: 'tasks',
    value: '条数',
    formula: '按 status 分组计数（todo / doing / done）',
    denominator: '无'
  },
  tasksOverdue: {
    label: '逾期任务数',
    collection: 'tasks',
    value: '条数',
    formula: 'count(isTaskOverdue(task))',
    denominator: '无',
    note: '**不在这里写判定**：口径来自 utils/taskStats.js，与任务页顶部统计、'
      + '首页「今日待办」的高亮是同一个函数。已完成的任务不参与，即使日期已过。'
  },

  /* ── 重点关注 / 预警 / 告警 ── */
  focusByLevel: {
    label: '重点关注分级人数',
    collection: 'focus',
    value: '人数',
    formula: '按 level 分组计数（L1 / L2 / L3）',
    denominator: '无',
    note: 'level 取值来自 recordEditorFields 的 FOCUS_LEVEL。'
  },
  warnhelpByStatus: {
    label: '学业预警状态分布',
    collection: 'warnhelp',
    value: '条数',
    formula: '按 status 分组计数（预警中 / 已帮扶 / 已解除）',
    denominator: '无'
  },
  alertCounts: {
    label: '规则告警条数',
    collection: 'alerts',
    value: '条数（按 severity 分严重 / 警告 / 提示）',
    formula: 'alertRules.scanAlerts(store) 后按 severity 计数（原始值为 critical / warning / info）',
    denominator: '无',
    note: '不在这里复述规则原文 —— 规则文案由告警面板负责，复述必然与其分叉。'
  },

  /* ── 就业 ── */
  graduateRate: {
    label: '就业落实率',
    collection: 'graduate',
    value: '百分数，整数',
    formula: 'employmentStats(list).rate',
    denominator: 'N = 毕业生就业登记的**全部**记录数',
    note: '**不在这里写判定**：口径来自 utils/graduateStats.js，与就业页顶部那四个数'
      + '是同一个函数。页面标签叫「就业率」、AI 答句说「落实率」，同一个数的两个叫法，'
      + '属术语裁决项（见问题清单），本次未动。'
  }
}

/** 取指标口径；未登记返回 null（上层据此说"算不出来"，不要猜） */
/** @param {any} id */
export function metricOf(id) {
  return METRICS[id] || null
}

/** 某个集合相关指标的口径文本，供设置页 / 帮助文档展示 */
/** @param {any} collection */
export function calibersOf(collection) {
  return Object.entries(METRICS)
    .filter(([, m]) => m.collection === collection)
    .map(([id, m]) => ({ id, ...m }))
}

/**
 * 拼一段人类可读的口径说明（含分母那一行 —— 它才是真正容易错的地方）。
 * @returns {string} 未登记指标返回空串
 */
/** @param {any} id */
export function describeCaliber(id) {
  const m = metricOf(id)
  if (!m) return ''
  const parts = [`${m.label} = ${m.formula}`]
  if (m.denominator) parts.push(`分母：${m.denominator}`)
  if (m.note) parts.push(m.note)
  return parts.join('　')
}

/* ────────────────────────── 取数范围（筛条件）登记 ────────────────────────── */

/**
 * 筛条件是"口径"的一部分：口径不只是"怎么算"，还包括**算的是哪一批**。
 * 同一个"及格率"，全量与某一个班是两个数，而且两个都"对" —— 所以
 * "哪个栏目能按什么筛"必须和公式一样有登记处。
 *
 * 这里**不重抄**那张表，直接引用 `answerFilters.js` 的 `FILTER_SPECS`（同一个对象，
 * 测试用的是 `toBe` 而不是 `toEqual`）。理由与 COLLECTIONS 引用
 * `recordEditorFields` 的字段数组相同：抄一份必然漂移，而漂移的表现是
 * "某个栏目开始无视班级条件了"，屏幕上完全看不出来。
 */
import { FILTER_SPECS } from '../utils/ai/answerFilters'

export { FILTER_SPECS as FILTER_CAPABILITIES }

/**
 * 筛条件用的时间词怎么理解。
 *
 * 这一节是**新引入的约定**（系统原先没有"学期""最近 N 天"这类口径），
 * 所以必须写下来：不写的话，下一个改 `parseTimeRange` 的人会按自己的直觉
 * 决定"九月"算哪一年，而改了之后**没有任何页面会变红**。
 *
 * `settled` 记的是这次定下来的理由，不是"标准答案" —— 要改可以，改的时候
 * 把 `rule` 一起改，并按这批的惯例在提交信息里写清为什么旧行为是错的。
 */
export const TIME_CONVENTIONS = [
  {
    key: 'dateComp',
    rule: '一律按 YYYY-MM-DD 字符串比大小，且只比前 10 位（带时间的记录按当天算）',
    settled: '与 utils/taskStats.js 同一约定。走 Date 比大小会在跨时区时错一天'
      + '（new Date("2026-10-02") 按 UTC 解析），而记录里本来就是字符串。'
  },
  {
    key: 'inclusive',
    rule: '范围是**闭区间**，两头都算（本月 = 01 到月末）',
    settled: '「本月」的口语意思包含当天和月末，取半开区间会让月末当天的记录凭空消失。'
  },
  {
    key: 'bareMonth',
    rule: '只写月份不写年份时取"最近的那个该月"：已经过了取今年，还没到取去年，并在回显里标出「去年」',
    settled: '十月说"九月"指刚过去的九月。按自然年理解会把"十二月"答成还没到的那个月，'
      + '结果永远是空。回显端点 + 「去年」二字，用户才能核对 AI 是不是跨年了。'
  },
  {
    key: 'term',
    rule: '秋季学期 = 9/1 ~ 次年 1/31，春季学期 = 2/1 ~ 8/31；'
      + '「上/下学期」按**相对于现在**算，不按自然年',
    settled: '国内高校通行切法。十月说"上学期"指当年 2–8 月（刚过去的春季学期），'
      + '按自然年切会算成去年春天 —— 差整整一个学期，而且两边的说法都"看起来对"。'
  },
  {
    key: 'week',
    rule: '本周从周一起算到周日；上周 = 本周整体前移 7 天',
    settled: '教务语境里"这周"就是周一到周日。从周日切会把同一周的记录劈成两半。'
  },
  {
    key: 'unreadable',
    rule: '日期读不出来的记录在时间筛选下一律**不匹配**',
    settled: '筛选是把范围缩小的动作。读不懂就放行等于把范围放大回全量，'
      + '用户看到的是"加了条件但数没变"，比报错更难发现。'
      + '（斜杠日期 2026/1/1 也落在这一类，根因在导入侧不做规范化，见问题清单。）'
  },
  {
    key: 'scopedMonth',
    rule: '考勤与本月总结的口径**天生是本月**，用户说"本月"算用上、说别的时间范围则明说"没采用"',
    settled: '这两处的数字是按月算出来的（buildContext 的 monthAttendanceRate），'
      + '改成任意区间要重算口径，属另一次施工。所以既不假装筛过，也不据此报警。'
  }
]

/**
 * **输出形态**（排名 / 人均 / 分组 / 趋势 / 对比）也是口径的一部分。
 *
 * 与筛条件同一条理由，而且是同一件事的另一半：筛条件决定"算的是哪一批"，
 * 形态决定"这批数字按什么切、切完摆哪几个出来"。同一个"加权平均分"，
 * 全年级一个数、按班分组是八个、按人排名是一百个 —— 三个都"对"，
 * 所以"哪个栏目答得了哪种切法"必须和公式一样有登记处。
 *
 * 同样**不重抄**那张表：直接引用 `answerShape.js` 的 `SHAPE_SPECS`
 * （同一个对象，测试用 `toBe`）。
 */
import { SHAPE_SPECS } from '../utils/ai/answerShape'

export { SHAPE_SPECS as SHAPE_CAPABILITIES }

/**
 * 形态层的约定（3b 这一批新引入的）。写法与 `TIME_CONVENTIONS` 一致：
 * `rule` 是定下来的规矩，`settled` 是这次为什么这么定。
 *
 * 为什么这些必须写下来：它们**每一条都会让屏幕上的数字变样**，而不写下来时
 * 改动的表现可能是"某个栏目开始把 0 分排进榜里""趋势少了一个月"——
 * 看起来都像正常输出。改可以，改的时候 `rule` 一起改，并在提交信息里写清
 * 旧行为错在哪。
 */
export const SHAPE_CONVENTIONS = [
  {
    key: 'priority',
    rule: '一条问句同时含多种形态词时，按「对比（两侧齐）→ 排名 → 人均 → 分组 → 趋势」取一个',
    settled: '「各班成绩排名」既是分组也是排名，正确答案是**按班级排名** —— '
      + '所以排名形态带一个 byGroup，而不是让两种形态各答一半。'
      + '对比排在最前是因为两侧都点名了（"一班和二班哪个好"），那是问句的核心。'
      + '人均排在排名之后：一句里既有人均又有排名词（"人均挂科最多的几个"）时，'
      + '用户要的是**那个榜**，人均只是榜的口径。'
  },
  {
    key: 'noShapeNoChange',
    rule: '问句里没有形态词时**逐字照旧答概览**，不加任何形态行',
    settled: '页面上多一行没有来源的"按某某分组"，比少一行更让人不信任。'
      + '这条有测试钉着（老问法的输出与 3b 之前逐字相同）。'
  },
  {
    key: 'unsupportedSpoken',
    rule: '栏目答不了这个形态时：保留概览，并在末尾点名是哪个栏目、为什么',
    settled: '静默降级在屏幕上和"答对了"长得一模一样 —— 用户问「各班成绩排名」，'
      + '收到一段概览而没有一个字解释，他会以为那八个班的排名数字就在里面。'
      + '（与 3a 的「没用上的筛条件必须报出来」同一条理由。）'
  },
  {
    key: 'rankDenominator',
    rule: '按人排名的分母是**有记录的人**；0 值度量（挂科数、缺勤次数）在降序榜排除'
      + '并写明排掉几个、在升序榜保留；按条数排的升序榜要注明分母',
    settled: '「谁挂科最多」的榜上列一排"0 门"像在说他们也在挂科；'
      + '而「谁谈话最少」要的恰恰是"一次都没谈过"的人 —— 他们没有任何记录，'
      + '**根本不在榜上**。补零要拿名册改分母（从"有记录的学生"变成"在册学生"），'
      + '属改口径，已记在问题清单等裁决；在此之前至少把话说清楚。'
  },
  {
    key: 'perCapitaDenominator',
    rule: '人均（"每人平均几门不及格"）的分母是**有符合条件记录的学生数**，'
      + '不是有记录的学生数也不是在册人数；传了名册就把缺口写出来'
      + '（"在册 N 人中另有 M 人没有符合条件的记录"）；写不出分母时宁可不说这一句，'
      + '绝不拿在册人数当分母',
    settled: '这类问法原来一路落到概览，回一句"平均得分率 52.0%"—— 数字全对、'
      + '语气确定，答的却是**另一件事**（那是每门课的平均，不是每人几门），'
      + '屏幕上没有任何一处能让人察觉。「平均每人 0.2 门」在"40 人只有 5 人有记录"'
      + '和"40 人都有记录"时是完全不同的两句话，而屏幕上长得一模一样。'
      + '反向的一条同样重要：只有**可累加**的量（条数、不及格门数、缺勤次数）'
      + '才摊得了 —— 把各人的平均分加起来除以人数，得到的数谁都不是。'
  },
  {
    key: 'perCapitaYieldsStatus',
    rule: '人均形态下，**与度量同名**的状态条件要让出去'
      + '（"每人平均几门不及格"里的"不及格"是量，不是筛条件）；'
      + '别的状态词（补考、重修、已认定…）不让',
    settled: '不让的话，行集先被砍成"不及格的那几条"，分母跟着从"全班"缩成'
      + '"挂了科的那几个人"—— 算出来的是"挂科的人平均挂几门"，'
      + '恒 ≥ 1，看着特别合理，而它和"全班每人平均几门"是两个不同的问题。'
      + '这与 compare 让出班级/性别是同一套办法（reconcileFilters）。'
  },
  {
    key: 'trendBuckets',
    rule: '桶数：问句给了"近 N 个月/周/天"就用 N（夹在 1–24），否则按月 6、按周 8、按天 14；'
      + '**空桶保留**；窗口内没有记录与记录没填日期是两种"零"，要分开说',
    settled: '空桶保留是因为"这个月 0 次"本身就是结论（可能正是不想看到的那种）。'
      + '两种零分开说，是因为后者用户会以为库里没有数据 —— 其实数据在，只是没日期可切。'
  },
  {
    key: 'rankCount',
    rule: '「前 N 名」的 N 按用户说的给，**不夹到某个常数**（没说 N 时默认 5）；'
      + '要的比能排的多时，在首行下面写明"能排的共 M 名，已全部列出"。'
      + '**两条路同一个口径**：确定性层（queryShape/answerShape）与模型查询层'
      + '（modelQuery 的 `topN.limit`）都不设固定上界',
    settled: '这里原来夹在 50：问「前100名」和「前150名」都只拿到 50 行，'
      + '而首行照着 50 印「取前 50 名」—— 改了用户的数、还不说，'
      + '屏幕上没有任何一处能让人察觉（同一处 `TOP100` 还被正则读成 `TOP10`，悄悄少给 10 倍）。'
      + '允许存在的上限只有**库里能排出来的人**这一个，那是事实不是策略，'
      + '所以由答案自己说出来，而不是在这里用一个魔数替用户决定。'
      + '同一个 50 还在 modelQuery 的校验里挡着另一条路（超过 50 判"参数不合法"），'
      + '改的一处等于只改了一半 —— 这类"同一个阈值散在多处"的事，改完要两处一起搜。'
  },
  {
    key: 'cardRows',
    rule: '卡片**带全部行**，截由视图自己截：聊天框一条气泡只画前 12 条（并在下面写'
      + '"完整数字见上面的文字"，那句里不放任何数字），**报告页全画**；'
      + '会话落盘的行数上限 2000 只为兜住手工改过的磁盘数据，不是替用户决定看多少条',
    settled: '这里原来在**数据层**截到 12：两处视图拿到的是同一份 12 条，于是报告页里'
      + '那张标题写着「取前 100 名」的图也只画 12 根柱子 —— 而报告页存在的理由就是"看全"'
      + '（htmlReport 的使用说明、htmlReport.test.js 的用例名里都写着这句），'
      + '自己的承诺和自己的输出对不上，屏幕上没有任何一处能察觉少了 88 条。'
      + '同一个数还挡在会话落盘那一层（sanitizeCards 截到 50）：重新打开会话后报告页'
      + '又变成 50 根柱子 —— 与 rankCount 同一类"同一个阈值散在多处"，改一处等于改一半。'
  },
  {
    key: 'compareMissing',
    rule: '对比时一侧没有数据就写"没有可用数据，算不出差距"，**不当 0**；'
      + '差值只在条数类度量上给百分比；百分数之间的差说"个百分点"',
    settled: '把缺的一侧当 0 会得出"涨了 100%"这种编出来的结论。'
      + '分数之间的差说成"高了 18.4%"会让人去猜分母是谁（对方的分？满分？），'
      + '而条数的差说"多 50%"没有歧义。'
  },
  {
    key: 'metricReuse',
    rule: '形态层**不定义任何新口径**：加权平均分、得分率、不及格记录数、出勤率、'
      + '落实率一律调用页面在用的那个函数（scoreStats / graduateStats / alertRules）',
    settled: '同一个数字在页面上和助手嘴里不一样，用户会先怀疑数据坏了。'
      + '⚠️ 其中「加权平均分」是**两步**：先按人算（computeScoreStats 是**给一个学生**'
      + '用的，按科目取最新 —— 把整组记录丢进去会把跨学生的同科目并成一条，'
      + '算出来的"班级平均分"其实是某个学生的成绩），再对人均分取简单平均 —— '
      + '与 Scores.vue 的 academicClassCards 逐字一致。'
  },
  {
    key: 'enumLabels',
    rule: '输出前把内部枚举翻成界面上的中文（任务状态 todo/doing/done → 待办/进行中/已完成）',
    settled: '用户在任何一个界面上都没见过 `doing` 这个词，直接分组会让他以为'
      + '系统里多出一种状态。枚举名表放栏目侧（taskStats.TASK_STATUS_LABELS），'
      + '与表单选项同处 —— 两张表目前没有强制绑定，已记入「栏目页字段枚举统一」。'
  },
  {
    key: 'reconcile',
    rule: '对比的两侧与筛条件抢同一个维度时，**维度让给对比**（class / gender 让出去）',
    settled: '不加这一步会出很难发现的错：「一班和二班哪个好」里筛条件抽的是第一个班，'
      + '数据先被筛成"只有一班"，对比再找二班时那是空的 —— '
      + '结论会变成"二班没有数据"，而用户明明两个班都点名了。'
  }
]

/* ────────────────────────────── 已知口径分叉 ────────────────────────────── */

/**
 * **还没收敛的口径分叉** —— 10-03 第 1 刀之后**已经是空数组**。
 *
 * 空的意思是"没有已知分叉"，不是"没检查过"。要重新往这里塞东西，必须同时
 * 写清 `ai` / `page` 两侧各自的算法与 `impact`，测试会挡住只加不写说明的情况。
 *
 * 保留这个数组（而不是删掉整个概念）是因为真正的防线在下一节：已经统一过的
 * 口径要留一条 CONVERGED 记录，写明当时**判给哪一边、为什么**。否则下次有人
 * 发现两处写法不同时，无从判断该往哪边收，很容易又各写一套。
 */
/** @type {any[]} */
export const DIVERGENCES = []

/**
 * **已收敛的口径分叉**（"唯一清单可逐条划掉"里划掉的那些）。
 *
 * 每条记两件事：`was` 收敛前的两边差在哪，`now` 现在统一到哪一边、依据是什么。
 */
export const CONVERGED = [
  {
    id: 'scorePassRate',
    name: '及格率',
    resolved: '2026-10-03 第 1 刀',
    was: 'AI（answer.js）分母是**有分数**的记录、及格按得分率 ≥ 0.6；'
      + '成绩页（Scores.vue）分母是学期内**全部**记录（没填分数的按 0 分参与）、及格按绝对分 ≥ 60。'
      + '差在两点：满分不是 100 的考试两边给出的及格率不同；「重修中」这类空成绩在页面被算成不及格。',
    now: '统一到 utils/scoreStats.js 的 aggregateRates：'
      + '① 分母 = 有分数的记录（没填分数的不进分母，条数单独回传，界面写明"另有 N 条未出成绩未计入"）；'
      + '② 及格线 = PASS_RATIO（得分率 0.6），不看绝对分。'
      + '成绩页、AI、档案抽屉三处都调它，不再各自 filter().length。'
  },
  {
    id: 'scoreExcellentRate',
    name: '优秀率',
    resolved: '2026-10-03 第 1 刀',
    was: 'AI 按得分率 ≥ 0.85 判；成绩页按绝对分 ≥ 85 判，两边的分母也跟各自及格率走。',
    now: '统一到 aggregateRates 的 excellentRate，优秀线取 EXCELLENT_RATIO（得分率 0.85），'
      + '与及格率同一批记录、同一个函数 —— 两者不可能再对不上。'
  },
  {
    // 这一条收敛在 scoreAvgRate 的分母上（及格率/优秀率随之一起对齐），
    // 所以 id 指回指标本身，不另造一个指标名。
    id: 'scoreAvgRate',
    name: '没填满分的记录算不算分母',
    resolved: '2026-10-03 B3',
    was: 'AI 侧把没填满分的记录**整条剔除**，成绩页按百分制 100 计入。'
      + '导入的成绩表常常只有分数不开满分，于是 AI 少报一大截。',
    now: '两边都按 100 计（`fullScoreOf()` 一处定义）。结论里写明"其中 N 条未填满分，按百分制 100 计"以便核对。'
  },
  {
    // 这一条不是"两边算出来不一样"，而是"两边各写了一支同样的算式"。
    // 之所以也收进 CONVERGED：它的**风险**与已分叉的口径是同一类（同一份数据
    // 有两个出口），只是还没发作。今天两边算出的数完全一致，所以任何测试都不会红。
    id: 'graduateRate',
    name: '就业落实率（页面标签叫「就业率」）',
    resolved: '2026-10-03 第 1 刀补',
    was: '两边算式**一模一样但各写了一遍**：Graduate.vue 是四个各自 filter 的 computed，'
      + 'ai/answer.js 的 buildGraduate 照抄了同样四行（注释写着"口径同 Graduate.vue:95-102"）。'
      + '抄写本身没抄错，所以两边算出同一个数、没有任何测试会红 —— '
      + '这正是它危险的地方：改一处漏一处之后，**两边看起来都还是对的**。',
    now: '统一到 utils/graduateStats.js 的 employmentStats(list)：'
      + '「落实」判据是"状态**不是**待就业、也不是未就业"（黑名单，原样保留 —— '
      + '空状态与将来新增的取值都算落实，改成白名单属业务决策）；'
      + 'rate 为整数百分数、空表返回 0 而不是 NaN。'
      + '就业页顶部四个数、AI 的「落实情况」都调它。'
  },
  {
    id: 'tasksOverdue',
    name: '任务逾期判定',
    resolved: '2026-10-03 第 1 刀补',
    was: '三个实现，两种比较方式。首页 useDashboard.js 与任务页 Tasks.vue 都用 '
      + '`YYYY-MM-DD` **字符串比大小**，AI 的 buildTasks / buildSummary 用 `dates.isOverdue`'
      + '（`new Date(a) < new Date(b)`，**Date 比大小**）。'
      + '截止日全是零填充时两者恒等，所以长期没被发现；'
      + '一旦不是（导入的表格常常写 `2026/10/5`，`utils/normalize/task.js` 原样透传、不做格式化）'
      + '就分叉：页面说逾期 3 条、AI 说 5 条，用户无从判断该信谁。',
    now: '统一到 utils/taskStats.js 的 isTaskOverdue(task)：**取页面那一份，字符串比大小**。'
      + '理由是三处里两处已经是它（把多数派写下来，不是发明新规则），'
      + '且 Date 比大小有真问题 —— `new Date(\'2026-10-02\')` 按 **UTC** 解析，'
      + '东八区是当天 08:00、西五区是前一天 19:00，同一个截止日在不同时区判成不同的天。'
      + '⚠️ 遗留：`2026/10/5` 这类斜杠日期在字符串比较下**永远判成不逾期**，'
      + '这是导入数据的格式问题，已记入问题清单待裁决，本次未顺手改 —— '
      + '在裁决之前，页面与 AI 至少是**一致地错**。'
  }
]

/** 某个指标是否存在**尚未收敛**的口径分叉 */
/** @param {any} id */
export function divergenceOf(id) {
  return DIVERGENCES.find(d => d.id === id) || null
}

/** 某个指标的分叉是否已经收敛过（收敛记录里有它的 id） */
/** @param {any} id */
export function convergedOf(id) {
  return CONVERGED.find(d => d.id === id) || null
}
