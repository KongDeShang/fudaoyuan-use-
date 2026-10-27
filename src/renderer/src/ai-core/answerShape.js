/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 输出形态的**能力表 + 渲染**：把同一批记录答成排名 / 分组 / 趋势 / 对比。
 *
 * ── 这一层解决什么 ──────────────────────────────────────────────
 * 3a 之后，问「24安全1班的成绩」不再答全年级了。但**同一批数字，用户要的视角
 * 还不一样**：他问「成绩最好的前 5 名」，收到的却还是"平均得分率 76.9%、及格率
 * 93%"——数字全对，**一个名字都没有**；问「各科成绩怎么样」，收到的还是整体分布。
 * 这不是算错了，是**答了另一件事**，而且看不出来（数字都在、口径也写着）。
 *
 * ── 一个统一的心智模型 ──────────────────────────────────────────
 * 四种形态其实是**同一件事的四种切法**：先按某种方式把记录切成若干"堆"，
 * 再对每堆套同一个度量。
 *
 *   排名  = 按人（或按组）切堆，按度量排序，取前 N
 *   人均  = 按人切堆，把各人的量**加起来除以人数**（"每人平均几门不及格"）
 *   分组  = 按某个字段切堆，逐堆报条数与度量
 *   趋势  = 按时间切堆（桶由 query.trend 生成，**空桶保留**）
 *   对比  = 切成两堆（两个班 / 男女），报两边度量与差值
 *
 * 所以这张能力表只需要声明三件事：**能不能按人切**（nameField）、**有哪些切法**
 * （groupKeys）、**有哪些度量**（metrics）。渲染器是通用的四段，域只管声明。
 *
 * ── 三条硬约定 ──────────────────────────────────────────────────
 * 1. **没说的不许猜**。只有 `opts.shape` 存在（由 queryShape.parseShape 从问句里
 *    抽出来）才走这里；没抽到时**一个字节都不改**，照旧答概览。
 *    页面上多一行没有来源的"按某某分组"，比少一行更让人不信任。
 * 2. **不支持就明说**。域吃不下这个形态时保留概览，并在末尾点名是哪个栏目
 *    （同 3a 的 `filterNotesFor`）——静默降级会让用户以为这就是他要的视角。
 * 3. **度量只许复用已收敛的口径**。加权平均分来自 `computeScoreStats`、
 *    得分率来自 `aggregateRates`、出勤率来自 `alertRules.buildContext`、
 *    落实率来自 `employmentStats` —— 都是页面在用的那一个函数。
 *    这里**不定义任何新口径**，只是把它们换个视角摆出来。
 */

import { groupBy, topN, trend, compare, queryByStudent } from './query'
import { avgOfStudents, aggregateRates, isPassing } from '../utils/scoreStats'
import { employmentStats } from '../utils/graduateStats'
import { TASK_STATUS_LABELS } from '../utils/taskStats'
import { SHAPE_LABELS, momSides } from './queryShape'
// 环比/同比两侧要按日期区间切行 —— 复用筛条件的同一套"值在不在区间里"，
// 免得对比和筛选对"上个月"是哪几天给出两种答案
import { inRange } from './queryFilters'

const round1 = (/** @type {any} */ v) => Math.round(v * 10) / 10

/* ────────────────────────────── 度量 ────────────────────────────── */

/**
 * 一个度量 = 一个标签 + 一个单位 + 一个"给一堆记录算出个数"的函数。
 *
 * `of(rows)` 必须遵守 query.js 的同一条约定：**算不出来返回 null，绝不返回
 * NaN / Infinity**。返回 null 的堆会被排名排除、在分组里写作"算不出" ——
 * 那是实话；返回 0 会被读成"真的是零"。
 *
 * `noneAtZero` 标记"0 表示没有、不是量值"的度量（不及格记录数、连续缺勤次数）。
 * 「谁挂科最多」的榜上列出几名"0 门"的学生，读起来像在说他们也在挂科，
 * 所以降序取前 N 时把它们排除，并在末尾写明排除了多少。
 * **升序时不排除** —— 「谁挂科最少」要的正是这批人。
 * `noneLabel` 是"没有这个度量"时补在"没有"后面的名词 —— 直接用 `label` 会写出
 * 「没有不及格记录数」这种把量名当物名的句子。
 *
 * `isCount` 标记"这个度量就是条数本身"，分组渲染时不必再说两遍（"3 条，记录条数 3"）。
 *
 * `additive` 标记"这个量**可以按人累加**"（条数、不及格门数、缺勤次数）。
 * 只有加法性的量才能摊到人头上算人均 —— 把每个人的平均分再加起来除以人数，
 * 得到的是一个**看着像人均分、其实谁都不是的**数（各人考的科目数不一样时，
 * 它既不等于全班的加权平均分，也不等于任何一个人的分）。所以人均形态只认
 * 带 `additive` 的度量，别的度量在能力判定那一层就被挡掉，不会算出个假数。
 */
const METRIC_LIBRARY = {
  // 加权平均分：口径收在 scoreStats.avgOfStudents 一处 —— 成绩页 academicAvg、
  // 档案抽屉、AI 概览与这里的「加权平均分」读的是同一个函数（同一批数据同一个数）。
  // 那条"不能把整组记录丢进 computeScoreStats"的坑写在函数注释里，改口径只改那一处。
  avg: {
    label: '加权平均分',
    unit: '分',
    of: (/** @type {any} */ rows) => avgOfStudents(rows)
  },
  // 平均得分率：与成绩页、3a 的成绩概览同源（aggregateRates，只算有分数的记录）
  scoreRate: {
    label: '平均得分率',
    unit: '%',
    of: (/** @type {any} */ rows) => {
      const v = aggregateRates(rows).avgRate
      return v === null ? null : round1(v)
    }
  },
  // 不及格记录数：与 Scores.vue 的 academicFailCount 逐字相同的判据
  // （isPassing(r) === false，按得分率 < 60%）。**数的是记录条数，不是科目数** ——
  // 同一科目首考+补考都没过会数成 2。页面上的标签写的是「不及格科目」，
  // 数法也是这个数法，两边数值一致，只是叫法需要统一（已记入问题清单）。
  failCount: {
    label: '不及格记录数',
    noneLabel: '不及格记录',
    unit: '门',
    noneAtZero: true,
    additive: true,
    of: (/** @type {any} */ rows) => rows.filter((/** @type {any} */ r) => isPassing(r) === false).length
  },
  // 本月缺勤占比：记录来自 buildContext 的 ctx（见 buildAttendance），
  // 没本月记录的 ctx 是 -1 —— **不参与平均**，否则"没有记录"会被算成 0%。
  attRate: {
    label: '本月缺勤占比',
    unit: '%',
    of: (/** @type {any} */ rows) => {
      const vals = rows.map((/** @type {any} */ c) => c.monthAbsenceRate).filter((/** @type {any} */ v) => Number.isFinite(v) && v >= 0)
      return vals.length ? round1(vals.reduce((/** @type {any} */ a, /** @type {any} */ b) => a + b, 0) / vals.length) : null
    }
  },
  // 连续缺勤次数：同样来自 buildContext，不自己数考勤记录。
  // 口径沿用 buildContext 那一处（按日期倒序数到第一条非缺勤为止，数的仍是**记录条数**；
  // 「一条请假记录跨多天」的问题另记在问题清单，这里只搬运不改口径）。
  absent: {
    label: '连续缺勤次数',
    noneLabel: '连续缺勤记录',
    unit: '次',
    noneAtZero: true,
    // 可以摊：考勤的行是 buildContext 的 ctx，**每个学生恰好一条**，
    // 所以"各人次数之和 ÷ 人数"就是人均次数。（这是它和 avg/rate 那类度量的
    // 差别 —— 那两类一行里已经是一次平均，再平均一次就是另一回事了。）
    additive: true,
    of: (/** @type {any} */ rows) => {
      const vals = rows.map((/** @type {any} */ c) => c.consecutiveAbsent).filter((/** @type {any} */ v) => Number.isFinite(v))
      return vals.length ? round1(vals.reduce((/** @type {any} */ a, /** @type {any} */ b) => a + b, 0) / vals.length) : null
    }
  },
  // 落实率：与就业页顶部那个数、3a 的「落实情况」同一个函数
  gradRate: {
    label: '落实率',
    unit: '%',
    of: (/** @type {any} */ rows) => (rows.length ? employmentStats(rows).rate : null)
  }
}

/** 条数类度量（各域只是标签/单位不同）。条数天生可以摊到人头上。 */
const countMetric = (/** @type {any} */ label, /** @type {any} */ unit) => ({ label, unit, isCount: true, additive: true, of: (/** @type {any} */ rows) => rows.length })

/* ────────────────────────────── 卡片 ────────────────────────────── */

/**
 * 结构化卡片：**同一批数字换一种摆法**，给眼睛看的那一份。
 *
 * 一行行读「1. 张伟 88.5 分 / 2. 李四 88.2 分 …」是能核对，但看不出形状 ——
 * 「只有 9 月有一根柱子」「两个班差了不到 1 分」这类事在文字里要逐行比才看得出来。
 *
 * ── 三条约定 ──────────────────────────────────────────────────
 * ① **卡片上的数不许自己算**。label/value 直接取渲染文字时用的那两个变量，
 *    连"写出来的那个字符串"（`text`）都在这里用同一个 `fmt` 生成 ——
 *    界面只许把它原样打印，不许自己再格式化一遍。两处渲染同一件事时，最坏的失败
 *    不是画错，而是**画对了却和正文对不上**（差一位小数就够），用户不知道信哪个。
 * ② **只两种形状**：`bars`（几个名字各带一个数：榜 / 分组 / 两侧）和
 *    `trend`（时间轴上的一排柱子）。不做第三种，也不引图表库 ——
 *    echarts 那 1.1 MB 的 chunk 不能进每一条气泡里。
 * ③ **卡片可以少画，不能多画**：卡片带的是**全部**行，谁画得少谁自己截 ——
 *    聊天框一条气泡只画前 `CARD_ROWS_IN_BUBBLE` 条（气泡放不下，下面就着截断
 *    写一句"完整数字见上面的文字"），**报告页全画**（那一页存在的理由就是"看全"）。
 *
 *    这里原来在**数据层**截到 12 条，两处视图拿到的是同一份 12 条：于是
 *    报告页里那张标题写着「取前 100 名」的图也只画 12 根柱子 ——
 *    页面自己承诺"看全"、却和气泡一样只看得到开头，**页面上没有任何一处能
 *    让人察觉少了 88 条**。截多少根柱子是**视图**的事，不该由算数的人替它们决定。
 *    那两句解释性的话里**不放任何数字** —— 卡片是用户能看见的字，凡是用户能
 *    看见的数字都必须在 `plain` 里出现过（见 answer.js 文件头的输出契约）。
 * ④ **卡片要把那一行的每一样都带全**（可选字段 `rank` / `meta` / `metric`）。
 *    正文一行里除了度量值，还可能有三样：名次（`1. 李四 90 分` 的 `1.`）、
 *    样本量（`数据结构：2 条，加权平均分 90 分` 里的 `2 条`）、度量名（同一个
 *    例子里那个「加权平均分」）。卡片只画度量值的话，`answerLayout.displayLines`
 *    **不敢**把那一行从正文里去掉 —— 去掉等于让那样东西在屏幕上消失，而
 *    "少一条的榜单"和"本来就只有四条"长得一模一样，谁看都看不出异常。
 *    于是一段答案被印两遍，正是用户抱怨的那件事。
 *    所以：排名卡片每行带 `rank: i + 1`；分组/对比卡片在**非条数类**度量上带
 *    `meta: 'N 条'`（条数类度量的 `text` 本身就是"2 条"，不必再来一份）；
 *    同理带上 `metric`（度量名，分组卡尤其需要 —— 它的标题里没有）。
 *    **视图负责把这三个字段画出来**；画不出来，就别指望正文能少印一遍。
 *    （这一条与约定的 ③ 是同一件事的两面：卡片能少画，正文就不能替它省。）
 */
const CARD_ROWS_IN_BUBBLE = 12

/** 把一批 {label, value} 原样装进卡片 —— **不截**，截是视图的事（见上面约定 ③） */
/**
 * 形态渲染的结果：**要么**给一份草稿，**要么**说清这个域为什么答不了这个视角。
 *
 * 显式声明它是这一批类型化最要紧的一步：不写出来时，各条 return 被 TS 合成
 * `{ok: boolean, …}`（`true` 被拓宽成 `boolean`），于是每处 return 都对不上
 * `{ok:true, draft} | {ok:false, why}` —— 一处根因、四处报错。
 * @typedef {{ok:true, draft:any} | {ok:false, why:string}} ShapeRenderResult
 */

/** @param {any[]} rows */
function cardRows(rows) {
  return { rows: rows.slice() }
}

/** 一张卡片有多少行（bars 看 rows、trend 看 points）。
 *  导出是因为 answerLayout.js 要拿它和"气泡真画了几行"比对，判断这张卡是不是
 *  被截断了 —— 被截断的卡片不许参与正文去重（`bubbleNote()` 那句「完整数字见
 *  上面的文字」就靠这些文字成立）。这个数字只有一处口径，不要各算各的。 */
/** @param {any} card */
export function cardRowCount(card) {
  return card && card.kind === 'bars' ? (card.rows || []).length : (card.points || []).length
}

/** 聊天框里画哪几行：只画前 CARD_ROWS_IN_BUBBLE 条 */
/** @param {any} card */
export function bubbleBars(card) {
  return (card && card.rows ? card.rows : []).slice(0, CARD_ROWS_IN_BUBBLE)
}

/** 聊天框里画哪几根时间柱：同上 */
/** @param {any} card */
export function bubblePoints(card) {
  return (card && card.points ? card.points : []).slice(0, CARD_ROWS_IN_BUBBLE)
}

/**
 * 气泡被截时下面那句说明（没截就是空串）。
 *
 * 由**视图**在画的时候现算，不再由数据层塞进卡片里 —— 同一张卡片在报告页是
 * 全画的，那句"只画了前面这些"挂在报告页上就是一句假话。
 */
/** @param {any} card */
export function bubbleNote(card) {
  return cardRowCount(card) > CARD_ROWS_IN_BUBBLE
    ? '图中只画了前面这些，完整数字见上面的文字'
    : ''
}

/** 卡片标题与正文第一行同源：去掉行尾那个冒号就是标题，不另写一句 */
const titleOf = (/** @type {any} */ line) => String(line || '').replace(/[：:]\s*$/, '')

/* ────────────────────────── 分组键（切堆的方式） ────────────────────────── */

/**
 * 分组键。`class` / `gender` 在记录上通常不存在，要经 `nameField` 去学生档案里查
 * （与 3a 的 rowMatches 同一条路：记录自带班级字段的优先用记录自己的）。
 */
/** @type {Record<string, {label:string}>} */
const GROUP_KEYS = {
  class: { label: '班级' },
  gender: { label: '性别' },
  subject: { label: '科目' },
  status: { label: '状态' },
  priority: { label: '优先级' },
  level: { label: '关注级别' },
  type: { label: '类型' },
  // 这两个目前**没有任何域**按它们分组（SHAPE_SPECS 里没有），登记在这儿只为
  // 一件事：用户问「成绩按楼栋分组」时，拒绝的话里能写出「楼栋」而不是
  // 「building」。queryShape 认得这两个维度，认出来之后必须有人会说中文。
  building: { label: '楼栋' },
  room: { label: '宿舍' }
}

/** 一堆记录的班级（记录自带 classField 的优先，否则查学生档案） */
/**
 * @param {any} row
 * @param {any} spec
 * @param {any} lookup
 */
function classOf(row, spec, lookup) {
  if (spec.classField && row[spec.classField]) return String(row[spec.classField])
  const name = spec.nameField ? row[spec.nameField] : null
  const stu = name ? lookup(name) : null
  return (stu && stu.class) || null
}

/** 一堆记录的性别（记录上普遍没有这个字段，一律查学生档案） */
/**
 * @param {any} row
 * @param {any} spec
 * @param {any} lookup
 */
function genderOf(row, spec, lookup) {
  const name = spec.nameField ? row[spec.nameField] : null
  const stu = name ? lookup(name) : null
  return (stu && stu.gender) || null
}

/** 某个分组键的取值函数；返回 null 的会归入「（未填）」（与 query.groupBy 一致） */
/**
 * @param {any} key
 * @param {any} spec
 * @param {any} lookup
 */
function accessorOf(key, spec, lookup) {
  switch (key) {
    case 'class': return (/** @type {any} */ row) => classOf(row, spec, lookup)
    case 'gender': return (/** @type {any} */ row) => genderOf(row, spec, lookup)
    case 'subject': return (/** @type {any} */ row) => row.subject || row.course || null
    case 'status': return (/** @type {any} */ row) => row.status || null
    case 'priority': return (/** @type {any} */ row) => row.priority || null
    case 'level': return (/** @type {any} */ row) => row.level || null
    case 'type': return (/** @type {any} */ row) => row.type || null
    default: return () => null
  }
}

/* ────────────────────────── 能力表 ────────────────────────── */

/**
 * **每个域支持哪些输出形态、按什么切、用哪些度量。**
 *
 * 只有登记在这里的域才答得出排名/分组/趋势/对比；没登记的（往届毕业生、本月总结、
 * 班级概况、规则告警）保持概览，并在末尾明说"不支持" —— 尤其是 alerts：
 * 告警是规则引擎现算的，按班级排名要改规则层的取数，不在这一批。
 *
 * 为什么逐域显式写下来而不从 FILTER_SPECS 推：维度名相近但**记录的形状不同**
 * （考勤的行是 buildContext 的 ctx、班会的行自带 class 字段、任务根本不挂学生），
 * 推出来的规则迟早会在某个域上悄悄错位。写清楚多花十行，猜错一次要查半天。
 */
/** @type {Record<string, any>} */
export const SHAPE_SPECS = {
  // ── 学生档案筛选：分组视角（按班级/性别），不做排名（每人就一条，排不出名）──
  students: {
    shapes: ['group'],
    nameField: 'name', studentRank: false, rowUnit: '人',
    groupKeys: ['class', 'gender'], defaultGroupKey: 'class',
    metrics: { count: countMetric('在册人数', '人') },
    defaultMetric: 'count'
  },
  // ── 成绩：四种形态齐全，度量也最全（平均分 / 得分率 / 不及格数）──
  scores: {
    shapes: ['rank', 'percapita', 'group', 'trend', 'compare'],
    nameField: 'studentName', studentRank: true, dateField: 'date', rowUnit: '条',
    groupKeys: ['subject', 'class', 'gender'], defaultGroupKey: 'subject',
    metrics: {
      avg: METRIC_LIBRARY.avg,
      rate: METRIC_LIBRARY.scoreRate,
      failCount: METRIC_LIBRARY.failCount,
      count: countMetric('成绩条数', '条')
    },
    defaultMetric: 'avg'
  },
  talks: {
    shapes: ['rank', 'percapita', 'group', 'trend', 'compare'],
    nameField: 'studentName', studentRank: true, dateField: 'date', rowUnit: '条',
    groupKeys: ['class', 'gender'], defaultGroupKey: 'class',
    metrics: { count: countMetric('谈话次数', '次') },
    defaultMetric: 'count'
  },
  // 考勤的行是 buildContext 的 ctx（每个学生一条），不是考勤记录本身 ——
  // 所以 nameField 是 'name'，也没有"记录条数"这个度量（那会变成"人次数"，
  // 而 buildContext 算的是本月出勤率，两回事）。没有日期字段 → 不做趋势。
  attendance: {
    shapes: ['rank', 'percapita', 'group', 'compare'],
    nameField: 'name', studentRank: true, rowUnit: '人',
    groupKeys: ['class', 'gender'], defaultGroupKey: 'class',
    metrics: { rate: METRIC_LIBRARY.attRate, absent: METRIC_LIBRARY.absent },
    defaultMetric: 'rate'
  },
  tasks: {
    shapes: ['group', 'trend'],
    dateField: 'dueDate', rowUnit: '项',
    groupKeys: ['status', 'priority'], defaultGroupKey: 'status',
    // 状态存的是 todo/doing/done，直接分组会报出英文枚举 —— 界面上从没出现过
    // 这些词（见 taskStats.TASK_STATUS_LABELS）
    groupLabels: { status: TASK_STATUS_LABELS },
    metrics: { count: countMetric('任务数', '项') },
    defaultMetric: 'count'
  },
  // 就业：按人排不了名（每人只有"落实/未落实"两态），得按班级排落实率才有意义
  graduate: {
    shapes: ['rank', 'group', 'compare'],
    nameField: 'studentName', studentRank: false, rowUnit: '人',
    groupKeys: ['class', 'status'], defaultGroupKey: 'class',
    metrics: { rate: METRIC_LIBRARY.gradRate, count: countMetric('登记人数', '人') },
    defaultMetric: 'rate'
  },
  // 心理**不做按等级分组**：记录里 level 与 riskLevel 两套 schema 并存
  // （示例数据写 level:'危机'、表单写 riskLevel:'高危'），分组会分成两个半拉子
  // 的组。schema 分裂是已登记的未修项，在它收敛之前不在这里制造第二处混乱。
  psych: {
    shapes: ['percapita', 'group', 'trend'],
    nameField: 'studentName', rowUnit: '条', dateField: 'date',
    groupKeys: ['class'], defaultGroupKey: 'class',
    metrics: { count: countMetric('记录条数', '条') },
    defaultMetric: 'count'
  },
  focus: {
    shapes: ['percapita', 'group', 'trend'],
    nameField: 'studentName', rowUnit: '条', dateField: 'date',
    groupKeys: ['level', 'class'], defaultGroupKey: 'level',
    metrics: { count: countMetric('记录条数', '条') },
    defaultMetric: 'count'
  },
  warnhelp: {
    shapes: ['percapita', 'group', 'trend'],
    nameField: 'studentName', rowUnit: '条', dateField: 'date',
    groupKeys: ['status', 'class'], defaultGroupKey: 'status',
    metrics: { count: countMetric('记录条数', '条') },
    defaultMetric: 'count'
  }
}

/**
 * 只报条数的那些域（口径未登记）。它们的行形状一致（记录带 studentName + 日期），
 * 所以能给的形态也一致 —— 但日期字段名各域不同，仍逐域写明（与 FILTER_SPECS 同）。
 */
const COUNT_DOMAINS = {
  stay: { dateField: 'startDate', groupKeys: ['class', 'gender'] },
  leave: { dateField: 'leaveDate', groupKeys: ['class', 'gender'] },
  pcontact: { dateField: 'date', groupKeys: ['class', 'gender'] },
  discipline: { dateField: 'date', groupKeys: ['class', 'gender'] },
  honor: { dateField: 'date', groupKeys: ['class', 'gender'] },
  finance: { dateField: 'date', groupKeys: ['class', 'gender'] },
  party: { dateField: 'date', groupKeys: ['class', 'gender'] },
  org: { dateField: 'startDate', groupKeys: ['class', 'gender'] },
  safety: { dateField: 'date', groupKeys: ['class', 'gender'] },
  comp: { dateField: 'date', groupKeys: ['class', 'gender'] }
}
for (const [key, def] of Object.entries(COUNT_DOMAINS)) {
  SHAPE_SPECS[key] = {
    shapes: ['rank', 'percapita', 'group', 'trend', 'compare'],
    nameField: 'studentName', studentRank: true, dateField: def.dateField, rowUnit: '条',
    groupKeys: def.groupKeys, defaultGroupKey: 'class',
    metrics: { count: countMetric('记录条数', '条') },
    defaultMetric: 'count'
  }
}
// 宿舍记录按房间组织（FILTER_SPECS.dorm 连班级都不支持）→ 只做趋势
SHAPE_SPECS.dorm = {
  shapes: ['trend'],
  dateField: 'date', rowUnit: '条',
  groupKeys: [], defaultGroupKey: null,
  metrics: { count: countMetric('记录条数', '条') },
  defaultMetric: 'count'
}
// 班会记录自带 class 字段（属于哪个班），且不挂学生 → 只能按班级分组 / 按日期看趋势
SHAPE_SPECS.meeting = {
  shapes: ['group', 'trend'],
  classField: 'class', dateField: 'date', rowUnit: '次',
  groupKeys: ['class'], defaultGroupKey: 'class',
  metrics: { count: countMetric('班会次数', '次') },
  defaultMetric: 'count'
}

/* ────────────────────────── 能力判定（不看数据） ────────────────────────── */

/**
 * 这个域能不能答出这个形态。**只看能力表，不看记录** —— 所以回显与警告
 * （`shapeNoteLines`）和真正渲染（`renderShape`）读的是同一个结论，
 * 不会出现"数字按排名答了、末尾却说排名做不了"。
 *
 * 返回 `{ok:boolean, why?:string}` 而**不是**「真/假两个形状的联合」：
 * 这一版的 TS 不对 JSDoc 声明的联合做判别收窄（`if (!r.ok) r.why` 会报
 * 「{ok:true} 上没有 why」），于是三处调用点都得手写兜底。
 * 写成带可选字段的单一形状，取值处就只需处理"没有 why"这一种情况 ——
 * 而那种情况本来就该有兜底文案，不该把 undefined 印到界面上。
 *
 * @returns {{ok:boolean, why?:string}} why 是写给用户看的一句话
 */
/**
 * @param {any} domainKey
 * @param {any} shape
 */
export function shapeSupportOf(domainKey, shape) {
  const spec = SHAPE_SPECS[domainKey]
  if (!shape || !shape.mode) return { ok: false, why: '没听出要看的是哪种视角' }
  if (!spec) return { ok: false, why: `这类数据暂时还不支持${/** @type {any} */ (SHAPE_LABELS)[shape.mode]}` }
  if (!spec.shapes.includes(shape.mode)) {
    return { ok: false, why: `不支持${/** @type {any} */ (SHAPE_LABELS)[shape.mode]}，只能答概览` }
  }
  if (shape.mode === 'rank') {
    if (shape.byGroup) {
      if (!(spec.groupKeys || []).includes(shape.byGroup)) {
        return { ok: false, why: `不支持按「${(GROUP_KEYS[shape.byGroup] || {}).label || shape.byGroup}」排名` }
      }
    } else if (spec.studentRank !== true) {
      // 例：就业登记，每人只有"落实/未落实"，按人排名毫无意义
      return { ok: false, why: '这类数据按人排不了名，得按班级分组才排得出' }
    }
  }
  if (shape.mode === 'percapita') {
    // 按组的人均（「各班人均挂科」）分母是每个班各自的人数，现在这套只按全体学生摊；
    // 先说"不做"而不是拿全班人数去除，后者算出来的数是**看起来完全正常的假数**
    if (shape.byGroup) {
      const g = (GROUP_KEYS[shape.byGroup] || {}).label || shape.byGroup
      return { ok: false, why: `人均目前只能按全体学生算，按「${g}」的人均还没做` }
    }
    if (!spec.nameField) return { ok: false, why: '这类数据没有学生字段，摊不到人头上' }
    const m = perCapitaMetricOf(spec, shape)
    if (!m) {
      const named = shape.metric && spec.metrics[shape.metric]
      return {
        ok: false,
        // 点名了一个"平均出来的"度量（平均分/得分率/出勤率）时说清为什么摊不了：
        // 各人考的科目数不一样，把各人的平均分加起来除以人数，得到的数
        // 既不是全班加权平均分也不是任何一个人的分 —— 它谁都不是。
        why: named
          ? `${named.label}是平均出来的量，摊到人头上没有意义（各人的记录数不同，加起来除以人数不代表任何人），换「每人几门不及格」这类问法可以`
          : '这类数据没有可以摊到人头上的量'
      }
    }
  }
  if (shape.mode === 'group' && !(spec.groupKeys || []).length) {
    return { ok: false, why: '这类数据没有可用的分组维度' }
  }
  if (shape.mode === 'trend' && !spec.dateField) {
    return { ok: false, why: '这类数据没有日期字段，画不出趋势' }
  }
  if (shape.mode === 'compare') {
    if (!shape.sides || shape.sides.length < 2) {
      // 环比/同比认出来了但说不清是哪两段：说的是**问题本身**缺什么，
      // 而不是"这个功能没做"——两种说法对用户的下一步完全不同
      if (shape.rangeCompare) {
        return { ok: false, why: shape.rangeWhy || '没说清跟哪个时间段比，请把两个时间段都写出来（比如「本月和上个月」）' }
      }
      return { ok: false, why: '没听出要对比哪两方，请把两方都写出来（比如「24安全1班和24材料1班」或「男生和女生」）' }
    }
    // 时间段对比要求有日期字段 —— 考勤的行是"每人这个月一条"，天生单月，
    // 拿它比"本月 vs 上月"只会两边一样（见 SHAPE_SPECS.attendance 的说明）
    if (shape.sides.every((/** @type {any} */ s) => s.kind === 'range') && !spec.dateField) {
      return { ok: false, why: '这类数据没有日期字段，比不了两个时间段' }
    }
  }
  return { ok: true }
}

/* ─────────────────── 「换个视角」的候选（3c-3）───────────────────
 *
 * 答完一问之后，同一批数字还能怎么看，由**能力表**说了算 ——
 * 不是界面另写一份"成绩能看排名、心理不能"的清单（两份清单必然分叉：
 * 加一个域、少一个形态，总有一处漏掉）。
 *
 * 每个候选带一个**完整的 shape 对象**（含该形态的全部默认参数），界面拿到就能
 * 直接喂回 answerQuestion，不需要知道 rank 要 topN、trend 要几个桶。
 * 默认值与 parseShape 的默认值同源：都是"用户没写参数时"的那一套。
 *
 * 三个刻意的限制：
 *   ① **当前这个视角不再给一遍**（点了等于原样重问，还会以为界面没反应）；
 *   ② 只在**单一栏目**的答案上给（多意图时 shape 会套到每一个命中栏目上 ——
 *      「换个视角」不该把用户没问的那一段也改掉，见问题清单里登记的那条）；
 *   ③ 对比只给**一种**口味：有日期字段就给环比（「和上个月比」，3c-1 刚建的
 *      能力，此前只有把两个时间段都打出来才够得着），否则给男女对比。
 *      两种都给会让按钮排变长，而它们在这批里是等价的"看两边"。
 *
 * @param {string} domainKey
 * @param {string|null} current 当前已经在看的形态（answer.shapeMode），不再列出来
 * @param {Date} [now] 环比的两侧要按"现在是几月"算
 */
/**
 * @param {any} domainKey
 * @param {any} current
 * @param {any} now
 */
export function shapeLenses(domainKey, current = null, now = new Date()) {
  const spec = SHAPE_SPECS[domainKey]
  if (!spec) return []
  const out = []
  for (const mode of spec.shapes || []) {
    if (mode === current) continue
    const lens = lensOf(spec, mode, now)
    if (lens) out.push(lens)
  }
  return out
}

/** 单个形态的默认 lens。构造不出可用的参数就返回 null（宁可少一个按钮，不给个点了没用的） */
/**
 * @param {any} spec
 * @param {any} mode
 * @param {any} now
 */
function lensOf(spec, mode, now) {
  if (mode === 'rank') {
    // 按人排不了名的域（就业登记：每人只有落实/未落实）→ 改成在**组之间**排
    const byGroup = spec.studentRank === true ? null : spec.defaultGroupKey
    if (!byGroup && spec.studentRank !== true) return null
    const scope = byGroup ? `按${(GROUP_KEYS[byGroup] || {}).label || byGroup}` : '按人'
    return { mode, label: `${scope}排名`, shape: { mode, n: 5, dir: 'desc', byGroup, metric: null } }
  }
  if (mode === 'percapita') {
    const m = perCapitaMetricOf(spec, { metric: null })
    if (!m) return null
    return { mode, label: `人均${m.label}`, shape: { mode, metric: null } }
  }
  if (mode === 'group') {
    const key = spec.defaultGroupKey
    if (!key) return null
    const label = (GROUP_KEYS[key] || {}).label || key
    return { mode, label: `按${label}分组`, shape: { mode, key, metric: null } }
  }
  if (mode === 'trend') {
    if (!spec.dateField) return null
    return { mode, label: '看近半年趋势', shape: { mode, unit: 'month', buckets: 6, metric: null } }
  }
  if (mode === 'compare') {
    if (spec.dateField) {
      const sides = momSides(now)
      // 两侧由各自的日期区间切出来，与筛条件无关（reconcileFilters 会让出 range）
      if (sides) return { mode, label: '和上个月比', shape: { mode, sides, metric: null } }
    }
    if ((spec.groupKeys || []).includes('gender')) {
      return {
        mode,
        label: '男生和女生比',
        shape: {
          mode,
          sides: [
            { kind: 'gender', value: '男', raw: '男生', label: '男生' },
            { kind: 'gender', value: '女', raw: '女生', label: '女生' }
          ],
          metric: null
        }
      }
    }
    return null
  }
  return null
}

/* ────────────────────────────── 渲染 ────────────────────────────── */

/** 度量值的写法：`78.5%` / `88.5 分` / `3 门`；算不出来时说"算不出"，不写 0 */
/**
 * @param {any} v
 * @param {any} unit
 */
function fmt(v, unit) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '算不出'
  return unit === '%' ? `${round1(v)}%` : `${round1(v)} ${unit}`
}

/** 差值单位：百分数之间的差说"个百分点"（说成"高了 7.3%"会被理解成增长了 7.3%） */
/**
 * @param {any} abs
 * @param {any} unit
 */
function fmtDelta(abs, unit) {
  return unit === '%' ? `${round1(abs)} 个百分点` : `${round1(abs)} ${unit}`
}

/** 问句点名的度量若这个域有，就用它；否则用该域的默认度量 */
/**
 * @param {any} spec
 * @param {any} shape
 */
function pickMetric(spec, shape) {
  const key = shape && shape.metric
  if (key && spec.metrics[key]) return { key, ...spec.metrics[key] }
  return { key: spec.defaultMetric, ...spec.metrics[spec.defaultMetric] }
}

/**
 * 人均形态要用哪个度量。
 *
 * 与 `pickMetric` 的**唯一区别**：点名的那个度量存在但不可累加时**返回 null**
 * （让能力判定如实拒绝），而不是退回默认度量。退回默认度量正是这一批要修的病：
 * 用户问「人均平均分」，收到的却是一份"每人几门不及格"的榜 ——
 * 屏幕上是一个完整、确定、却答非所问的答案。
 */
/**
 * @param {any} spec
 * @param {any} shape
 */
function perCapitaMetricOf(spec, shape) {
  const key = shape && shape.metric
  const metrics = spec.metrics || {}
  if (key && metrics[key]) return metrics[key].additive ? { key, ...metrics[key] } : null
  const def = metrics[spec.defaultMetric]
  if (def && def.additive) return { key: spec.defaultMetric, ...def }
  for (const [k, m] of Object.entries(metrics)) if (m.additive) return { key: k, ...m }
  return null
}

/** 切堆：用 query.groupBy（键为空归「（未填）」，与别处一致），再转成 {label, rows} */
/**
 * @param {any[]} rows
 * @param {any} keyOf
 */
function bucketize(rows, keyOf) {
  return groupBy(rows, keyOf).map(g => ({ label: g.key, rows: g.items }))
}

/** 切堆后的稳定排序：条数降序，同条数保持 groupBy 的键顺序（不依赖中文排序规则） */
/**
 * @param {any} a
 * @param {any} b
 */
function byCountDesc(a, b) {
  return b.rows.length - a.rows.length
}

/** 排名 ── 按人（或按组）切堆，按度量排序取前 N */
/** @returns {ShapeRenderResult} */
/**
 * @param {any} spec
 * @param {any} rows
 * @param {any} shape
 * @param {any} ctx
 * @returns {ShapeRenderResult}
 */
function renderRank(spec, rows, shape, ctx) {
  const metric = pickMetric(spec, shape)
  let sets
  let scope
  if (shape.byGroup) {
    const key = shape.byGroup
    sets = bucketize(rows, accessorOf(key, spec, ctx.lookup))
    scope = GROUP_KEYS[key].label
  } else {
    if (!spec.nameField) return { ok: false, why: '这类数据按人排不了名' }
    sets = bucketize(rows, (/** @type {any} */ row) => row[spec.nameField])
    scope = '学生'
  }

  // 按人榜的名字要带班级（全局要求：凡出现学生姓名就带班级标识）。
  // 记录自带 classField 的优先，否则经 lookup 去学生档案查；查不到就只写名字。
  const labelOf = (/** @type {any} */ s) => {
    if (scope !== '学生') return s.label
    const first = s.rows[0]
    const cls = spec.classField && first && first[spec.classField]
      ? String(first[spec.classField])
      : (ctx.lookup(s.label) || {}).class || null
    return cls ? `${s.label}（${cls}）` : s.label
  }
  const scored = sets.map(s => ({ label: labelOf(s), value: metric.of(s.rows) }))
  // 算不出的（该堆没有可用数据）一律不列 —— 排进去只能写"算不出"，占着名次反而误导。
  // 0 表示"没有"的度量在**降序**榜上同理要排掉（见 METRIC_LIBRARY 里 noneAtZero）；
  // 升序榜保留 —— 「谁挂科最少」要的正是这批人。
  const unusable = scored.filter(x => x.value === null)
  const zeroSkipped = scored.filter(x =>
    x.value === 0 && metric.noneAtZero && shape.dir !== 'asc')
  const usable = scored.filter(x => !unusable.includes(x) && !zeroSkipped.includes(x))
  const top = topN(usable, 'value', shape.n, shape.dir)

  const hi = metric.unit === '%' || metric.unit === '分' ? ['从高到低', '从低到高'] : ['从多到少', '从少到多']
  // 量词跟着 scope 走：按人写「前 5 名」，按组写「前 5 个班级」。
  // 组也写"名"的话，"按班级…取前 5 名"会被读成 5 个**学生** —— 而这一榜上
  // 根本没有学生；下面的缺口说明又写"能排的班级共 2 **个**"，同一个答案里
  // 两个量词对不上，读的人会先去怀疑数字。
  const rankPhrase = scope === '学生' ? `前 ${shape.n} 名` : `前 ${shape.n} 个${scope}`
  const lines = [`按${scope}的${metric.label}排名（取${rankPhrase}，${shape.dir === 'asc' ? hi[1] : hi[0]}）：`]
  // 上面那句里的数字是**用户要的名次**，不是列出来的行数。要的比能排的多时必须写一句，
  // 否则屏幕上就是"说好 1000 名、只给了 240 行" —— 用户无从判断是数据不够，
  // 还是又被谁悄悄截断了（改之前正是被 `Math.min(50, n)` 悄悄截掉，还照着 50 印首行）。
  // 这句只解释**缺口**：因"算不出/没有该指标"被排掉的，下面另有专门的说明，不在这里重复。
  if (top.length && top.length < shape.n) {
    lines.push(scope === '学生'
      ? `（能排的学生共 ${usable.length} 名，已全部列出）`
      : `（能排的${scope}共 ${usable.length} 个，已全部列出）`)
  }
  if (!top.length) {
    lines.push('没有算得出这个指标的记录，排不了名')
  } else {
    top.forEach((/** @type {any} */ r, /** @type {any} */ i) => lines.push(`${i + 1}. ${r.item.label} ${fmt(r.value, metric.unit)}`))
  }
  const unitWord = scope === '学生' ? '名学生' : '组'
  if (zeroSkipped.length) {
    lines.push(`（另有 ${zeroSkipped.length} ${unitWord}没有${metric.noneLabel || metric.label}，未列入）`)
  }
  if (unusable.length) {
    lines.push(`（另有 ${unusable.length} ${unitWord}算不出${metric.label}，未列入）`)
  }
  // 按人排"条数"的**升序**榜有个陷阱：一次记录都没有的学生根本不在榜上，
  // 所以"最少"说的是"有记录的人里最少"，不是"全班最少"。数一下全班谁最少
  // 要拿学生名册去补零，那是改口径（分母从"有记录的学生"变成"在册学生"），
  // 已记在问题清单等裁决；在裁决之前至少把话说明白，不能让用户以为看的是全班。
  if (scope === '学生' && metric.isCount && shape.dir === 'asc') {
    lines.push('（只统计有记录的学生；一次记录都没有的学生不在其中，这里的「最少」是这批人里的最少）')
  }
  const bars = cardRows(top.map((/** @type {any} */ r, /** @type {any} */ i) => ({
    // `rank` 就是正文那一行的行首序号（`${i + 1}. `）。卡片画出来之后，
    // 正文里那几行才有可能被安全地去掉（见 §卡片 约定 ④）。
    label: r.item.label, value: r.value, text: fmt(r.value, metric.unit), rank: i + 1
  })))
  return {
    ok: true,
    draft: {
      lines,
      cards: bars.rows.length
        ? [{ kind: 'bars', title: titleOf(lines[0]), unit: metric.unit, rows: bars.rows }]
        : [],
      // 按人排名会带出真实姓名 → 不许送叙述层（见 answer.js 文件头：姓名密集文本
      // 过不了 normalizeNarrated 的清洗规则）。按班级排名没有姓名，可以送。
      containsNames: scope === '学生',
      narratable: scope !== '学生'
    }
  }
}

/**
 * 人均 ── 把这批记录摊到人头上，报"平均每人多少"。
 *
 * 这一形态存在的理由：它的问法里**没有一个排名词**，所以在它之前，
 * 「每人平均几门不及格」一路落到概览，回一句"平均得分率 52.0%" ——
 * 数字全对、语气确定，答的却是另一件事（那是每门课的平均，不是每人几门）。
 * 屏幕上没有任何一处能让人察觉，这比答不上来更坏。
 *
 * ── 三条必须写出来的话 ────────────────────────────────────────────
 * ① **分母是谁**：有记录的学生数，不是在册人数。传了名册就把差多少也说出来 ——
 *    "平均每人 0.2 门"在"40 人里只有 5 人有成绩记录"时和"40 人都有记录"时
 *    是完全不同的两句话，而屏幕上长得一模一样。
 * ② **合计除以人数**：让人能自己核一遍这个平均数是怎么来的。
 * ③ **两端各是多少**：平均是 0.2 不代表人人都少，可能是"两个 4 门 + 一大堆 0 门"。
 *    不给这一句，用户会把这个平均数当成每个人的实际情况。
 *
 * 刻意**不画卡片**：这里的主语是一个标量（人均），不是一批可以排排坐的行；
 * 要给分布就直接问「谁挂科最多」，那才是排名形态该答的问题。
 */
/** @returns {ShapeRenderResult} */
/**
 * @param {any} spec
 * @param {any} rows
 * @param {any} shape
 * @param {any} ctx
 * @returns {ShapeRenderResult}
 */
function renderPerCapita(spec, rows, shape, ctx) {
  const metric = perCapitaMetricOf(spec, shape)
  if (!metric) return { ok: false, why: '这类数据没有可以摊到人头上的量' }
  const q = queryByStudent(rows, {
    key: spec.nameField,
    metric: (/** @type {any} */ items) => metric.of(items),
    dir: 'desc',
    roster: ctx.roster || null,
    classOf: (/** @type {any} */ name) => (ctx.lookup(name) || {}).class || null
  })
  if (!q.count) {
    return {
      ok: true,
      draft: {
        lines: [`没有可用的记录，算不出${metric.label}的人均`],
        cards: [],
        containsNames: false,
        narratable: false
      }
    }
  }
  const lines = [`${metric.label}人均：平均每人 ${fmt(q.avg, metric.unit)}`]
  lines.push(`（按 ${q.count} 名有记录的学生算：合计 ${fmt(q.total, metric.unit)} ÷ ${q.count} 人）`)
  if (q.missing) {
    // 只在**确实有缺口**时说，且把在册总数也报出来 ——
    // 只说"另有 35 人未计入"而不知道一共多少人，用户没法判断这个分母偏成什么样
    // "没有符合条件的记录"而不是"没有任何记录"：上面刚刚可能筛过状态（问"不及格"
    // 时），这些人有记录，只是没有**符合条件**的。两种说法差着一整批人。
    lines.push(`（在册 ${q.rosterSize} 人中另有 ${q.missing} 人没有符合条件的记录，未计入分母）`)
  }
  const first = q.rows[0]
  const last = q.rows[q.rows.length - 1]
  // 只有两端确实不一样时才说 —— "最多的张伟 0 门，最少的张伟 0 门"是句废话，
  // 而且它会让人以为榜上只有一个人
  const spread = q.count > 1 && first.value !== last.value
  if (spread) {
    lines.push(`（最多的 ${first.name} ${fmt(first.value, metric.unit)}，最少的 ${last.name} ${fmt(last.value, metric.unit)}）`)
  }
  // 题面里出现了姓名 → 不许送叙述层（与 renderRank 同一条：姓名密集文本过不了清洗规则）。
  // 判据跟着**上面那一句到底写没写**走，不是"人多不多"—— 写成后者的话，
  // 一个没人名的答案会被挡在叙述层外面（平白少了一道润色）。
  return { ok: true, draft: { lines, cards: [], containsNames: spread, narratable: !spread } }
}

/** 分组 ── 按字段切堆，逐堆报条数与度量 */
/** @returns {ShapeRenderResult} */
/**
 * @param {any} spec
 * @param {any} rows
 * @param {any} shape
 * @param {any} ctx
 * @returns {ShapeRenderResult}
 */
function renderGroup(spec, rows, shape, ctx) {
  const keys = spec.groupKeys || []
  if (!keys.length) return { ok: false, why: '这类数据没有可用的分组维度' }
  // 说的维度和这个域对不上时退回该域的默认维度（例：「成绩按性别分组」域支持，
  // 但「请假按科目分组」域没有科目 —— 退回班级，并在标题里写明是按什么分的）
  const key = keys.includes(shape.key) ? shape.key : spec.defaultGroupKey
  if (!keys.includes(key)) return { ok: false, why: `不支持按「${GROUP_KEYS[key]?.label || key}」分组` }
  const metric = pickMetric(spec, shape)
  // 有枚举名表的键（任务状态）先把英文值翻成界面上的中文，别把内部枚举摆到用户面前
  const labelMap = (spec.groupLabels && spec.groupLabels[key]) || null
  const sets = bucketize(rows, accessorOf(key, spec, ctx.lookup)).sort(byCountDesc)

  const maxShown = 12
  const shown = sets.slice(0, maxShown)
  const lines = [`按${GROUP_KEYS[key].label}分组（共 ${sets.length} 组，按条数降序）：`]
  // 卡片与文字**同一次取值**：下面那个循环用的 name/v 就是卡片行用的那两个变量
  const pairs = []
  for (const s of shown) {
    const name = labelMap ? (labelMap[s.label] || s.label) : s.label
    const v = metric.of(s.rows)
    const count = `${s.rows.length} ${spec.rowUnit}`
    // `meta` 是**样本量**那一截。它不是装饰：`大学英语（二）：1 条，平均分 52 分`
    // 里那个"1 条"决定了那个 52 值不值得看 —— 卡片只画 52 而不说只有一条记录，
    // 就是在拿一个不可信的均值当结论。条数类度量的 text 本身就是这个数，不重复带。
    pairs.push(metric.isCount
      ? { label: name, value: v, text: fmt(v, metric.unit) }
      : { label: name, value: v, text: fmt(v, metric.unit), meta: count })
    lines.push(metric.isCount
      ? `${name}：${s.rows.length} ${metric.unit}`
      : `${name}：${count}，${metric.label} ${fmt(v, metric.unit)}`)
  }
  if (sets.length > shown.length) {
    lines.push(`…等 ${sets.length} 组，完整分布请到对应栏目页查看`)
  }
  const bars = cardRows(pairs)
  return {
    ok: true,
    draft: {
      lines,
      cards: bars.rows.length
        ? [{
            kind: 'bars', title: titleOf(lines[0]), unit: metric.unit, rows: bars.rows,
            // 标题（= 首行）里只有「按什么分组」，没有说柱子上的数是**什么**。
            // 正文那几行里写着「加权平均分 90 分」，卡片一旦把正文顶掉，
            // 一根只写「78.5 分」的柱子就没人知道是什么了 —— 所以度量名要跟着卡片走。
            ...(metric.isCount ? {} : { metric: metric.label })
          }]
        : [],
      containsNames: false,
      narratable: true
    }
  }
}

/** 趋势 ── 按时间切堆。桶由 query.trend 生成，**空桶保留**（"这个月 0 次"必须看得见） */
/** @returns {ShapeRenderResult} */
/**
 * @param {any} spec
 * @param {any} rows
 * @param {any} shape
 * @param {any} ctx
 * @returns {ShapeRenderResult}
 */
function renderTrend(spec, rows, shape, ctx) {
  if (!spec.dateField) return { ok: false, why: '这类数据没有日期字段，画不出趋势' }
  const unit = shape.unit || 'month'
  const unitName = unit === 'week' ? '周' : unit === 'day' ? '天' : '月'
  const buckets = trend(rows, spec.dateField, { buckets: shape.buckets, unit, now: ctx.now })
  const total = buckets.reduce((acc, b) => acc + b.count, 0)
  const metric = pickMetric(spec, shape)
  // 量词统一走一处：条数类度量的单位（次 / 项 / 条）比域的通用量词更贴切，
  // 混用会在同一段里出现「1 次」和「0 条」两种说法（谈话趋势原来就是这样）
  const rowUnit = metric.isCount ? metric.unit : spec.rowUnit
  const lines = [`近 ${buckets.length} 个${unitName}的趋势（${buckets[0].label} ~ ${buckets[buckets.length - 1].label}）：共 ${total} ${rowUnit}`]

  if (!total) {
    // 两种"零"要分开：窗口里确实没有记录，和**这些记录压根没填日期**（那趋势
    // 就无从谈起）。后者不说清的话，用户会以为系统里没有数据 —— 其实数据在，
    // 只是没有日期字段可切。
    const dated = rows.filter((/** @type {any} */ r) => r && r[spec.dateField]).length
    lines.push(dated
      ? `这 ${buckets.length} 个${unitName}里没有记录`
      : `这 ${rows.length} ${rowUnit}记录都没有填日期，切不出时间轴`)
    return { ok: true, draft: { lines, containsNames: false, narratable: true } }
  }

  for (const b of buckets) {
    // 空桶只报"0"，不报度量 —— 否则每个没数据的月份后面都挂一句
    // "加权平均分 算不出"，六行里五行是这句，真正的信息被冲掉
    if (!b.count) {
      lines.push(`${b.label}：0 ${rowUnit}`)
      continue
    }
    lines.push(metric.isCount
      ? `${b.label}：${b.count} ${metric.unit}`
      : `${b.label}：${b.count} ${spec.rowUnit}，${metric.label} ${fmt(metric.of(b.items), metric.unit)}`)
  }
  const trendCard = {
    kind: 'trend',
    title: titleOf(lines[0]),
    unit: rowUnit,
    // 全部桶都进卡片（截不截由视图定，见 §卡片 约定 ③）
    points: buckets.map(b => ({ label: b.label, value: b.count, text: fmt(b.count, rowUnit) }))
  }
  return { ok: true, draft: { lines, cards: [trendCard], containsNames: false, narratable: true } }
}

/** 一侧的行集：按班级或性别挑出来（与 3a 的筛同一套字段位置） */
/**
 * @param {any} side
 * @param {any} rows
 * @param {any} spec
 * @param {any} lookup
 */
function sideRows(side, rows, spec, lookup) {
  if (side.kind === 'class') return rows.filter((/** @type {any} */ r) => classOf(r, spec, lookup) === side.value)
  if (side.kind === 'gender') return rows.filter((/** @type {any} */ r) => genderOf(r, spec, lookup) === side.value)
  // 环比/同比：两侧由**各自的日期区间**切出来，与筛条件无关
  // （让出 range 筛条件见 reconcileFilters）。日期字段从 spec 取，
  // 没登记的域由 shapeSupportOf 先挡掉，走不到这里。
  if (side.kind === 'range') {
    return rows.filter((/** @type {any} */ r) => r && inRange(r[spec.dateField], { start: side.from, end: side.to }))
  }
  return []
}

/** 对比 ── 切成两堆，报两边度量与差值 */
/** @returns {ShapeRenderResult} */
/**
 * @param {any} spec
 * @param {any} rows
 * @param {any} shape
 * @param {any} ctx
 * @returns {ShapeRenderResult}
 */
function renderCompare(spec, rows, shape, ctx) {
  const sides = shape.sides || []
  if (sides.length < 2) {
    // 联合类型上不能直接取 .why（{ok:true} 那一支没有这个字段），先收窄。
    // 兜一句固定文案：走到这里一定是要说"为什么不行"，`why` 不能是 undefined，
    // 否则界面上会原样打出一个 undefined。
    const support = shapeSupportOf('scores', shape)
    return { ok: false, why: support.why || '对比需要两侧的数据' }
  }
  const metric = pickMetric(spec, shape)
  // 空侧的取值：**条数类度量是 0，其余是 null**。
  // 差别不在数学上而在"我们知不知道自己数的是什么"——条数是**数出来**的，
  // 一侧没有记录就是确确实实的 0 条；而平均分/得分率/出勤率没有记录就是
  // 算不出来（这一条见下面 c.dir === 'na' 那段）。
  // 不分这两种会写出一句自相矛盾的话：「24安全1班：0 条，记录条数 算不出」——
  // 同一行前半句说"0 条"、后半句说"算不出"，用户只能理解为系统坏了。
  const pair = sides.slice(0, 2).map((/** @type {any} */ s) => {
    const sub = sideRows(s, rows, spec, ctx.lookup)
    // 环比/同比的两侧光有名字（"本月""上个月"）不够 —— 用户没法核对
    // "上个月"到底指哪几天，所以把区间带上；班级/性别没有这一项。
    // 直接并进 label 而不是另起一列，是因为下面差值那句要复用同一个名字。
    const label = s.label || s.raw || s.value
    return {
      label: s.kind === 'range' ? `${label}（${s.span}）` : label,
      rows: sub,
      value: sub.length ? metric.of(sub) : (metric.isCount ? 0 : null)
    }
  })
  const lines = [`${pair[0].label} 与 ${pair[1].label} 对比（${metric.label}）：`]
  for (const p of pair) {
    // 条数类度量不必说两遍（"2 条，谈话次数 2 次"）——与分组/趋势同一处约定
    lines.push(metric.isCount
      ? `${p.label}：${p.rows.length} ${metric.unit}`
      : `${p.label}：${p.rows.length} ${spec.rowUnit}，${metric.label} ${fmt(p.value, metric.unit)}`)
  }
  const c = compare(pair[0].value, pair[1].value)
  if (!c) {
    lines.push('两边都没有可用的数据，算不出差距')
  } else if (c.dir === 'na') {
    // 缺的一侧**不当 0**（把"没有记录"算成 0 会得出"涨了 100%"这种编出来的结论）
    const missing = c.a === null ? pair[0].label : pair[1].label
    lines.push(`${missing} 没有可用数据，算不出差距`)
  } else if (c.dir === 'flat') {
    lines.push(`两边的${metric.label}相同`)
  } else {
    const word = metric.unit === '%' || metric.unit === '分'
      ? (c.dir === 'up' ? '高' : '低')
      : (c.dir === 'up' ? '多' : '少')
    // 百分比差值只在**条数类**度量上给：说"一班比二班多 5 条（多 50%）"有用；
    // 说"平均分高 16.7 分（高 18.4%）"里的 18.4% 是相对于对方分数的，
    // 分数不是"能涨百分之几"的量，写出来只会让人多算一遍还得猜分母是谁。
    const pct = metric.isCount && c.pct !== null
      ? `（${word} ${Math.abs(round1(c.pct))}%）`
      : ''
    lines.push(`${pair[0].label} 比 ${pair[1].label} ${word} ${fmtDelta(Math.abs(c.abs ?? 0), metric.unit)}${pct}`)
  }
  // 卡片上的两根柱子与「差值」那一句都取自同一处：值直接用 pair 里的 value，
  // 差值直接复制刚 push 的那一行 —— 卡片里**不重算**任何东西
  return {
    ok: true,
    draft: {
      lines,
      cards: [{
        kind: 'bars',
        title: titleOf(lines[0]),
        unit: metric.unit,
        // 标题里虽然已经写了「对比（加权平均分）」，但**单张卡片时标题会被藏起来**
        // （它与首行逐字相同，见 answerLayout 的 cardTitleRedundant）——
        // 那时屏幕上就只剩首行那个「加权平均分」，柱子本身没有说明。带上不亏。
        ...(metric.isCount ? {} : { metric: metric.label }),
        rows: pair.map((/** @type {any} */ p) => ({
          label: p.label,
          value: p.value,
          // 与上面那一行文字逐字相同（条数类写"2 条"，其余写度量值）——
          // 卡片与正文从同一个语句里取字符串，就不存在"两处各格式化一次"的分叉
          text: metric.isCount ? `${p.rows.length} ${metric.unit}` : fmt(p.value, metric.unit),
          // 非条数类度量时，正文那一行还有一个样本量（见 §卡片 约定 ④）
          ...(metric.isCount ? {} : { meta: `${p.rows.length} ${spec.rowUnit}` })
        })),
        note: '',
        delta: lines[lines.length - 1]
      }],
      containsNames: false,
      narratable: true
    }
  }
}

/**
 * 把一批记录按形态渲染成草稿。
 *
 * @param {string} domainKey 域键（与 FILTER_SPECS / DOMAINS 同一套键）
 * @param {Array<any>} rows **已经筛过**的那批记录 —— 形态是"换个视角看同一批数据"，
 *   绝不能在这里重新取全量（那会把 3a 的筛选效果抹掉）
 * @param {any} shape queryShape.parseShape 的结果
 * @param {any} opts 需要 lookup / now
 * @returns {ShapeRenderResult}
 */
export function renderShape(domainKey, rows, shape, opts = {}) {
  const support = shapeSupportOf(domainKey, shape)
  if (!support.ok) return { ok: false, why: support.why || '这个视角在这里用不了' }
  const spec = SHAPE_SPECS[domainKey]
  const ctx = {
    lookup: opts.lookup || (() => null),
    now: opts.now || new Date(),
    // 人均形态的分母对照（见 answer.js 的 rosterFor）。没传就是"不知道在册多少人"，
    // 那时只会少说一句缺口，不会把分母算错
    roster: opts.roster || null
  }
  if (shape.mode === 'rank') return renderRank(spec, rows, shape, ctx)
  if (shape.mode === 'percapita') return renderPerCapita(spec, rows, shape, ctx)
  if (shape.mode === 'group') return renderGroup(spec, rows, shape, ctx)
  if (shape.mode === 'trend') return renderTrend(spec, rows, shape, ctx)
  if (shape.mode === 'compare') return renderCompare(spec, rows, shape, ctx)
  return { ok: false, why: '没听出要看的是哪种视角' }
}

/**
 * 把形态套进概览草稿。**没抽到形态、或这个域答不了这个形态时原样返回概览** ——
 * 所以没提排名/分组/趋势/对比的老问法，输出与这一批之前**逐字相同**。
 *
 * @param {any} overview 原来的概览草稿（lines/refs/narratable…）
 */
/**
 * @param {any} domainKey
 * @param {any} rows
 * @param {any} opts
 * @param {any} overview
 */
export function withShape(domainKey, rows, opts, overview) {
  const shape = opts && opts.shape
  if (!shape || !Array.isArray(rows) || !rows.length) return overview
  const r = renderShape(domainKey, rows, shape, opts)
  if (!r || !r.ok) return overview
  return {
    ...overview,
    lines: r.draft.lines,
    // 卡片**整份顶掉**概览的卡片，不是追加：形态生效时概览那几行已经不在了，
    // 它的卡片留着就会出现"图上画的数在正文里找不到"（见 §卡片 约定 ①）
    cards: r.draft.cards || [],
    // 这一份是**按哪种视角**答的（3c-3）。刻意写在"真的换了视角"这一支上：
    // 形态没生效时不算数（否则界面会以为在按排名看，把"按人排名"那个按钮藏掉，
    // 而屏幕上是概览）。也刻意只记 mode，不记整个 shape —— 界面要判断的只有
    // "当前是哪种视角"，参数由 shapeLenses 重新生成。
    shapeMode: shape.mode,
    containsNames: !!r.draft.containsNames,
    narratable: r.draft.narratable !== false,
    isEmpty: false
  }
}

/**
 * 没能按形态作答的那些栏目，末尾要说一句。
 *
 * 与 3a 的 `filterNotesFor` 同一条理由：静默降级在屏幕上和"答对了"长得一模一样
 * —— 用户问「各班成绩排名」，如果他收到的是一段概览而**没有一个字说明为什么**，
 * 他会以为那 8 个班的排名数字就在里面（其实一个班名都没有）。
 *
 * @param {Array<{id:string,title:string}>} hits 本次命中的栏目
 */
/**
 * @param {any} hits
 * @param {any} opts
 */
export function shapeNoteLines(hits, opts) {
  const shape = opts && opts.shape
  if (!shape || !Array.isArray(hits) || !hits.length) return []
  const notes = []
  for (const it of hits) {
    const s = shapeSupportOf(it.id, shape)
    if (!s.ok) notes.push({ title: it.title, why: s.why || '这个视角在这里用不了' })
  }
  if (!notes.length) return []
  // 所有栏目都说同样的话时合并成一句：这种情形的根因在**问题本身**
  // （比如没说清跟谁对比），逐个栏目复述只会显得像十件事都坏了
  const uniq = [...new Set(notes.map(n => n.why))]
  if (notes.length === hits.length && uniq.length === 1) {
    return [`⚠️ ${uniq[0]}，上面答的是各栏目的概览`]
  }
  return notes.map(n => `⚠️ 「${n.title}」${n.why}，那一段答的是概览`)
}

/**
 * 对比的两侧与筛条件**抢同一个维度**时，把维度让给对比。
 *
 * 不加这一步会出一个很难发现的错：「一班和二班的成绩哪个好」里，筛条件抽到的是
 * **第一个班**（`extractClassFilter` 取 tokens[0]），于是数据先被筛成"只有一班"，
 * 对比再想找二班时那是**空的** —— 结论会变成"二班没有数据"，而用户明明两个班都点名了。
 * 男女对比同理。所以：对比的两侧是哪一类维度，就把筛条件里那一类**让出去**
 * （回显里由对比那一段自己交代是哪两方）。
 */
/**
 * @param {any} shape
 * @param {any} filters
 */
export function reconcileFilters(shape, filters) {
  const sides = (shape && shape.mode === 'compare' && shape.sides) || null
  if (!sides || sides.length < 2 || !filters) return filters
  const out = { ...filters }
  if (sides.every((/** @type {any} */ s) => s.kind === 'class')) out.class = null
  if (sides.every((/** @type {any} */ s) => s.kind === 'gender')) out.gender = null
  // 环比/同比同理，而且这里更隐蔽：「本月和上个月比」的筛条件抽到的是**本月**，
  // 数据先被筛成本月 → "上个月"那一侧恒定是 0 条 → 结论变成"上个月没有记录"，
  // 而库里明明有。差值是 -100%，看起来像个真结论。
  if (sides.every((/** @type {any} */ s) => s.kind === 'range')) out.range = null
  return out
}

/**
 * 人均形态下，与**度量同名**的状态条件也要让出去。
 *
 * 这一条比对比那一条隐蔽得多，而且后果是"给出一个看着完全合理的错数"：
 * 「每人平均几门不及格」里的"不及格"说的是**数的是哪一门量**（数的是不及格的门数），
 * 不是一个筛记录的条件。把它当成筛条件，行集先被砍成不及格的那几条，
 * 于是分母从"全班"缩成"挂了科的那几个人"—— 算出来的是"挂科的人平均挂几门"
 * （每个挂科的人至少 1 门，所以这个数**永远 ≥ 1**），而它和"全班每人平均几门"
 * 是两个完全不同的问题，屏幕上却只差一个数字。
 *
 * 只在状态值就是"不及格"时让 —— 它一定同时是 METRIC_HINTS 里的 failCount，
 * 也就是被数的那个量本身。别的状态词（补考/重修/已认定…）筛的是记录，
 * 让出去反而会把用户点的名丢掉。
 */
/**
 * @param {any} shape
 * @param {any} filters
 */
export function reconcilePerCapitaFilters(shape, filters) {
  if (!shape || shape.mode !== 'percapita' || !filters || !filters.status) return filters
  if (filters.status.value !== '不及格') return filters
  return { ...filters, status: null }
}
