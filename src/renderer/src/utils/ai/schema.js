/**
 * 教育工作台 - 口径登记表（**唯一真源**）
 *
 * 这个文件回答的问题只有一个：**这个数字是怎么算出来的？**
 * 每个可计算指标都登记它的集合、公式、分母，以及"与别处口径是否一致"。
 *
 * ── 为什么需要它 ──────────────────────────────────────────────────
 * 项目里同一个业务数字在多个地方各算一遍，靠"大家记得改"维持一致：
 * 成绩及格率在 `answer.js` 与 `Scores.vue` 里就**已经不一致**（见下方
 * DIVERGENCES）——两边都能自圆其说，用户拿两个页面的数字一对就蒙了。
 *
 * 更关键的是：AI 助手一旦要"让本地模型写查询"，模型推不出"分母要排除未填满分的
 * 记录"这种业务约定。**两处不一致会被放大成无穷多**。所以先把口径写在这里，
 * 它同时是：① 模型写查询后的校验依据；② 给人看的口径说明书。
 *
 * ── 三条铁律 ──────────────────────────────────────────────────────
 * 1. **只登记，不改变**。这个文件不改任何数字。发现两处不一致，登记进
 *    DIVERGENCES 并写明"待业务决定"，**不擅自统一** —— 改口径是业务决策。
 * 2. **字段表不在这里重抄**。记录域字段直接取自 `recordEditorFields.js`，
 *    学生关联键取自 `studentDataHealth.js` 的 STUDENT_COLLECTIONS —— 两张表
 *    都已是各自领域的唯一来源，抄一份必然漂移。这里只补它们没有的（学生 / 任务）。
 * 3. **拿不准就不登记**。没有登记的口径，宁可让上层说"这个算不出来"，
 *    也不要在这里编一个看起来合理的公式。
 */

import { RECORD_EDITOR_FIELDS } from '../recordEditorFields'
import { STUDENT_COLLECTIONS } from '../studentDataHealth'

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
  { key: 'phone', label: '联系电话', type: 'input' },
  { key: 'idCard', label: '身份证号', type: 'input', sensitive: true },
  { key: 'status', label: '学籍状态', type: 'input' },
  { key: 'eduYears', label: '学制年限', type: 'number' },
  { key: 'dorm', label: '宿舍', type: 'input' },
  { key: 'nativePlace', label: '籍贯', type: 'input' },
  { key: 'politicalStatus', label: '政治面貌', type: 'input' }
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
export const COLLECTIONS = {
  students: { label: '学生档案', route: '/students', fields: STUDENT_FIELDS },
  tasks: { label: '工作任务', route: '/tasks', fields: TASK_FIELDS }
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
// 这些域在 store 上有集合、但没有登记字段（也没接编辑器）—— 明确标出来
for (const key of ['timetable', 'meeting', 'comp', 'node', 'alumni', 'policy', 'material', 'learning']) {
  if (!COLLECTIONS[key]) COLLECTIONS[key] = { label: key, route: null, fields: null }
}

/**
 * 派生集合：不在 store 上，每次问都由规则现算（`derived: true`）。
 * 标出来是因为"取数"这一步对两者不一样 —— 拿 store.alerts 会得到 undefined，
 * 而它看起来又像是个普通集合名。
 */
COLLECTIONS.alerts = { label: '规则告警', route: '/', derived: true, fields: null }

/** 取一个集合的字段定义；未登记返回 null（调用方据此拒绝，不要猜） */
export function fieldsOf(collection) {
  const c = COLLECTIONS[collection]
  return c && Array.isArray(c.fields) ? c.fields : null
}

/** 集合名是否合法 */
export function isKnownCollection(collection) {
  return Object.prototype.hasOwnProperty.call(COLLECTIONS, collection)
}

/**
 * 字段名是否合法。字段未登记的集合一律返回 false ——
 * "没法确认它合法"和"它不合法"在这里必须给出同样的保守答案。
 */
export function isKnownField(collection, field) {
  const fields = fieldsOf(collection)
  if (!fields) return false
  return fields.some(f => f.key === field)
}

/** 可查询的操作原语名（与 utils/ai/query.js 的导出保持一致） */
export const OPERATIONS = ['filterBy', 'groupBy', 'topN', 'compare', 'joinStudent', 'trend']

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
      + '与成绩页仍有差别（及格线是否按得分率），余下的部分登记在 DIVERGENCES。'
  },
  scoreExcellentRate: {
    label: '优秀率',
    collection: 'scores',
    value: '百分数，整数',
    formula: 'count(score / fullScore >= 0.85) / N × 100',
    denominator: 'N = 有分数的记录数，缺 fullScore 的按 100 计（同 scoreAvgRate）'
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
    denominator: 'Σ学分 = 每科**最新已出成绩**那条的学分（缺学分按 1 计）；样本是科目数，不是记录条数',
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
  attendanceAvgRate: {
    label: '平均出勤率',
    collection: 'attendance',
    value: '百分数，整数',
    formula: 'mean(monthAttendanceRate)',
    denominator: 'N = 本月有考勤记录的学生数（monthAttendanceRate >= 0 的）',
    note: '**不在这里重算**：口径来自 alertRules.buildContext —— 自己数一遍会立刻和告警规则对不上。'
  },
  attendanceLow: {
    label: '出勤率低于 80% 的学生数',
    collection: 'attendance',
    value: '人数',
    formula: 'count(0 <= monthAttendanceRate < 80)',
    denominator: '同 attendanceAvgRate 的分母（仅本月有记录者）'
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
    formula: 'count(status !== done && isOverdue(dueDate))',
    denominator: '无',
    note: '逾期判定用 utils/dates.isOverdue；已完成的任务不参与，即使日期已过。'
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
    formula: 'count(status !== 待就业 && status !== 未就业) / count(*) × 100',
    denominator: 'N = 毕业生就业登记的**全部**记录数'
  }
}

/** 取指标口径；未登记返回 null（上层据此说"算不出来"，不要猜） */
export function metricOf(id) {
  return METRICS[id] || null
}

/** 某个集合相关指标的口径文本，供设置页 / 帮助文档展示 */
export function calibersOf(collection) {
  return Object.entries(METRICS)
    .filter(([, m]) => m.collection === collection)
    .map(([id, m]) => ({ id, ...m }))
}

/**
 * 拼一段人类可读的口径说明（含分母那一行 —— 它才是真正容易错的地方）。
 * @returns {string} 未登记指标返回空串
 */
export function describeCaliber(id) {
  const m = metricOf(id)
  if (!m) return ''
  const parts = [`${m.label} = ${m.formula}`]
  if (m.denominator) parts.push(`分母：${m.denominator}`)
  if (m.note) parts.push(m.note)
  return parts.join('　')
}

/* ────────────────────────────── 已知口径分叉 ────────────────────────────── */

/**
 * **已登记的口径不一致**。这里只记录事实与影响，**不做统一** ——
 * 改哪一边是业务决策（哪些记录该算分母、及格线是按得分率还是按绝对分），
 * 需要明确拍板后才动。放在这里是为了：① 不让人以为系统里只有一个口径；
 * ② 日后收敛时有个唯一清单可逐条划掉。
 *
 * 已划掉的一条：**"没填满分算不算分母"**。10-03 之前 AI 侧把没填满分的记录
 * 整条剔除、成绩页按 100 计，两边因此差出一截。现在 AI 侧也按 100 计（B3），
 * 这一半差别没有了，剩下的写在下面。
 */
export const DIVERGENCES = [
  {
    id: 'scorePassRate',
    name: '及格率',
    ai: 'answer.js buildScores —— 分母是**有分数**的记录（缺 fullScore 按 100 计），及格判定按得分率 ≥ 0.6',
    page: 'Scores.vue 学业统计 —— 分母是**学期内全部**记录（没填分数的按 0 分参与），及格判定按绝对分 ≥ 60',
    impact: '满分那半已经收敛（见上方说明），剩下的两点差别：'
      + '① 及格线一边按得分率、一边按绝对分 —— 满分不是 100 的考试（导入数据常见）两边给出的及格率不同；'
      + '② 没填分数的记录（「重修中」）页面算作不及格、AI 直接不进分母。'
      + '演示数据满分恒为 100 且没有空分数，所以这两点在演示数据上看不出差别。',
    status: '待业务决定（B3 收敛后剩下的部分）'
  },
  {
    id: 'scoreExcellentRate',
    name: '优秀率',
    ai: 'answer.js —— 分母同及格率（有分数的记录，缺 fullScore 按 100 计），按得分率 ≥ 0.85',
    page: 'Scores.vue —— 分母同其及格率，按绝对分 ≥ 85',
    impact: '同 scorePassRate。',
    status: '待业务决定（B3 收敛后剩下的部分）'
  }
]

/** 某个指标是否存在已知分叉 */
export function divergenceOf(id) {
  return DIVERGENCES.find(d => d.id === id) || null
}
