/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 确定性层的筛条件：能力表 + 应用 + 回显
 *
 * FILTER_SPECS（每个意图能筛哪些维度、维度落在哪个字段）与它的一整套应用/回显逻辑。
  「问了三班却拿到全年级」这类静默失真的防线都在这里。
 *
 * 本文件是第 5 批从 ai/answer.js（原 1575 行）拆出来的：**没有改一行逻辑**，
 * 只是把一组内聚的函数搬到一个能单独读、单独测的地方。对外接口不变 ——
 * 原先从 './ai/answer' 能拿到的东西，answer.js 仍然原样 re-export。
 */

import { toDateStr } from '../utils/dates'
import { isRecordPassed, isRecordFailed } from '../utils/scoreStats'
import { NOT_EMPLOYED_STATUSES } from '../utils/graduateStats'
import { describeFilters, hasAnyFilter, applyRowFilters } from './queryFilters'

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
    /**
     * 状态：及格 / 不及格走 scoreStats 的**同一把尺子**；补考 / 重修按考试类型或状态字段。
     *
     * ⚠️ 这里原先写死的是**绝对分**：`toNum(r.score) < 60` / `>= 60`。而全站的及格线
     * 是**得分率 60%**（`scoreStats.PASS_RATIO`，成绩页、告警、AI 成绩分布都读它）——
     * 于是同一份数据里"概览说的及格率"与"筛不及格得到的人数"互相矛盾：
     * 满分 50 考 30 分（得分率 60%，及格）会被筛成挂科，满分 150 考 90 分同理。
     *
     * `aggregateRates` 的文件头专门写过这件事（"两边的及格线一个绝对分一个得分率…
     * 同一份数据两个及格率，用户一对就蒙了"）—— 那一次只修了概览那条路，
     * **筛选这条漏了**。现在两处都读 scoreStats。
     *
     * 顺带把"记录自带 status"这条规矩也带了进来（教务系统导出的成绩单带这一列，
     * 补考/重修会写明），与成绩页同一口径。没有分数的记录**两边都不算**
     * （`isPassing` 返回 null）："还没出分"既不是及格也不是不及格 ——
     * 这正是 `isRecordFailed` 存在的理由。
     */
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => v === '不及格'
      ? isRecordFailed(r)
      : v === '及格'
        ? isRecordPassed(r)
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
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => r.status === v
  },
  graduate: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'signDate',
    // '待就业' / '未就业' 归入未签约/未落实，避免用户问"没签的"拿到 0 条。
    // '未就业' 这份词表来自 graduateStats.NOT_EMPLOYED_STATUSES（落实率算法的判据），
    // 漏了它会让"未落实的有哪些"少答一批人 —— 两处必须同源。
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => {
      if (v === '未签约' || v === '未落实') {
        return NOT_EMPLOYED_STATUSES.includes(r.status) || NOT_EMPLOYED_STATUSES.includes(r.plan)
          || r.status === '未签约' || r.plan === '未签约' || r.plan === '未落实'
      }
      if (v === '已签约' || v === '已落实') return r.status === '已签约' || r.status === '已落实' || r.plan === '已签约' || r.plan === '已落实'
      return r.status === v || r.plan === v
    }
  },
  focus: { dims: ['class', 'gender'], nameField: 'studentName' },   // 重点学生没有日期字段
  tasks: {
    dims: ['range', 'status'], dateField: 'dueDate',               // 任务不挂学生，无法按班级筛
    // 未完成 = todo + doing；逾期 = 过了截止日且还没 done
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v, /** @type {any} */ ctx) => {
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
    // 校外住宿是**记录制**：状态由 endDate 推导，不是记录上的一个字段。
    // 口径与 Stay.vue 的 stayStatusLabel 和 AI 写入工具（「endDate 留空 = 住宿中」）
    // 完全一致：有返回日期且该日期已到 = 已回校，否则住宿中 —— 页面、AI 写入、
    // 这里的筛选三处一条口径，谁也不会和谁打架。
    //
    // 旧记录里可能存过一个 status 字段（在校住宿/校外住宿/已搬回 —— 那份常量
    // 已从 constants/status.js 删除），这些值仍然认：只在**没有** endDate 时
    // 拿它兜底。有日期就以日期为准，否则会出现"页面按日期显示已返回、筛选
    // 却按旧 status 说住宿中"这种自相矛盾。
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => {
      if (r.endDate) {
        const back = String(r.endDate).slice(0, 10) <= toDateStr(new Date())
        if (v === '已回校') return back
        if (v === '校外住宿中') return !back
        return r.status === v
      }
      if (v === '校外住宿中') return r.status !== '已搬回' && r.status !== '已回校'
      if (v === '已回校') return r.status === '已搬回' || r.status === '已回校'
      return r.status === v
    }
  },
  leave: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'leaveDate',
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => r.status === v || r.type === v || r.plan === v
  },
  pcontact: { dims: ['class', 'gender', 'range'], nameField: 'studentName', dateField: 'date' },
  discipline: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    // '已上交'/'未上交' 走改过报告字段（reportStatus）；其余按处分类型 / 生效状态。
    // 改过报告的**可选项**已统一到 constants/status.js 的 DISCIPLINE_REFLECTION
    // （不要求/待上交/已按时上交/逾期未交），但这里判的是**问法**：
    // 用户嘴上说的是"未交/已交"，而库里存的是上面那四个值 —— 两种说法都得认。
    // 那几个不在可选项里的写法（'已上交'/'未上交'/'未按时上交'）是历史数据，
    // 保留是为了让老记录仍然数得进来。
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => {
      const done = r.reportStatus === '已按时上交' || r.reportStatus === '已上交'
      const undone = r.reportStatus === '待上交' || r.reportStatus === '逾期未交'
        || r.reportStatus === '未按时上交' || r.reportStatus === '未上交'
      if (v === '已上交') return done || r.status === '已上交'
      if (v === '未上交') return undone
      return r.type === v || r.status === v
    }
  },
  honor: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    // 等级（校级/院级…）与称号（三好学生…）都算"状态"：title/type/subtype/level 任一命中即可
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => r.level === v || r.title === v || r.type === v || r.subtype === v
  },
  finance: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    // 认定状态（已认定/未认定）与困难等级（A等/B等/C等、特别困难…）都算
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => r.status === v || r.level === v || r.type === v || r.basis === v || (r.reason && String(r.reason).includes(v))
  },
  party: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => r.stage === v
  },
  org: { dims: ['class', 'gender', 'range'], nameField: 'studentName', dateField: 'startDate' },
  safety: {
    dims: ['class', 'gender', 'range', 'status'], nameField: 'studentName', dateField: 'date',
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => r.type === v || (v === '宿舍矛盾' && r.type === '舍友矛盾')
  },
  dorm: { dims: ['range'], dateField: 'date' },                     // 宿舍记录按房间组织，不挂学生
  comp: {
    dims: ['range', 'status'], dateField: 'date',
    // 等级（国家级/省级/校级）直接命中 level；老数据只写 award（'省级三等奖'）时按包含匹配
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => r.level === v || (r.award && String(r.award).includes(v))
  },
  // 班会记录自带 class 字段（记录属于哪个班），不必去学生档案查
  meeting: {
    dims: ['class', 'range', 'status'], classField: 'class', dateField: 'date',
    statusMatch: (/** @type {any} */ r, /** @type {any} */ v) => r.type === v || r.kind === v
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
  // 工作总结 / 工作重点（P0-1）：与简报同构的多域时段聚合，按时间范围过滤。
  // 默认口径本月，scoped 标注避免"本月工作总结"报假警告
  worksummary: { dims: ['range'], scoped: 'month' },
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
export const STATUS_WORDS = {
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
  //
  // 表单里能选的六个值是「已签约/待就业/升学/创业/灵活就业/未就业」（见
  // constants/status.js 的 GRADUATE_STATUS）。这里进表的只有问句里说得出来的
  // 那些：'待就业' 与 '未就业' 都归到"未落实"，'升学/灵活就业' 按字面筛。
  // **'创业' 刻意不进表** —— "创业大赛获奖名单"里的"创业"是赛事名，
  // 当状态筛条件会把科创域的问答筛成 0 条。
  已签约: '已签约', 未签约: '未签约', 已落实: '已落实', 未落实: '未落实',
  待就业: '未落实', 升学: '升学', 灵活就业: '灵活就业', 未就业: '未就业',
  // 党团阶段
  入党积极分子: '入党积极分子', 发展对象: '发展对象', 预备党员: '预备党员', 正式党员: '正式党员',
  入党申请: '入党申请', 入团积极分子: '入团积极分子', 正式团员: '正式团员',
  // 宿舍安全
  违禁电器: '违禁电器', 宿舍矛盾: '宿舍矛盾', 舍友矛盾: '宿舍矛盾',
  // 假期动向
  离校: '离校', 留校: '留校', 回家: '离校',
  // 处分 / 改过报告
  // 记录里真实存的写法（Discipline.vue 表单 = 不要求/待上交/已按时上交/逾期未交，
  // constants/status.js 的 DISCIPLINE_REFLECTION = 已按时上交/未按时上交/未要求）
  // 也要能从**问句**里说出来 ——「未按时上交的处分」正是用户对这一批人的自然叫法。
  // 不加这三条时，那句话里的"按时上交"既不进 status 表、又会被
  // detectMissingStudent 当成人名（见那里的 known 词表），用户收到的回答是
  // "没有找到叫「按时上交」的学生档案"。命中取最长（'未按时上交' 胜过 '按时上交'）。
  已上交: '已上交', 未上交: '未上交', 上交了: '已上交', 逾期未交: '未上交',
  已按时上交: '已上交', 按时上交: '已上交', 未按时上交: '未上交',
  // 成绩
  不及格: '不及格', 挂科: '不及格', 补考: '补考', 重修: '重修',
  // 班会
  主题班会: '辅导员主题班会', 团日活动: '团日活动'
}

/**
 * 该域实际能用上哪些条件 —— 能力表裁完的结果；一个都用不上时返回 null
 * @param {any} domainKey
 * @param {any} opts
 */
export function activeFiltersFor(domainKey, opts) {
  const spec = /** @type {any} */ (FILTER_SPECS)[domainKey]
  const f = opts && opts.filters
  if (!spec || !hasAnyFilter(f)) return null
  const dims = spec.dims || []
  const out = {}
  if (f.class && dims.includes('class')) out.class = f.class
  if (f.gender && dims.includes('gender')) out.gender = f.gender
  // scoped:'month' 的域（考勤/工作总结）"本月"是**口径本身**不是筛选条件：
  // 用户说"本月工作总结"拿到的就是本月口径，不该在回答里回显一行"筛选条件：本月"
  // （那是假信息 —— 他没筛任何东西）。其它时段（上月/本周…）才真正算筛选。
  if (f.range && dims.includes('range') && !(spec.scoped === 'month' && isIntrinsicScope(spec, f.range, opts))) {
    out.range = f.range
  }
  if (f.student && dims.includes('student')) out.student = f.student
  if (f.status && dims.includes('status')) out.status = f.status
  if (f.negations) out.negations = f.negations
  return Object.keys(out).length ? out : null
}

/**
 * 按条件筛一批记录。**没条件、或该域不支持其中任何一条时原样返回** ——
 * "不支持"由 `filterNotesFor` 明说，不在这里静默处理（否则就成了无声降级）。
 */
/**
 * @param {any} rows
 * @param {any} domainKey
 * @param {any} opts
 */
export function filterRows(rows, domainKey, opts) {
  const active = activeFiltersFor(domainKey, opts)
  if (!active) return rows
  return applyRowFilters(rows, active, /** @type {any} */ (FILTER_SPECS)[domainKey], opts && opts.lookup, { now: opts && opts.now })
}

/**
 * 某句时间范围是不是就是该域口径本身（例：问"本月"的考勤）
 * @param {any} spec
 * @param {any} range
 * @param {any} opts
 */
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
 * @param {string} intentId
 * @param {{filters?:Record<string, any>}} [opts] filters 是解析出来的那袋筛选条件，
 *   字段随域而变（class/gender/status/range/ambiguousClass…），这里只读不补
 * @returns {{applied:Array<any>, ignored:Array<any>}} 每项是 {kind, text}
 */
function filterNotesFor(intentId, opts) {
  // 标上类型是必要的：`(opts && opts.filters) || {}` 会被推成
  // `Record<string, any> | {}`，而 `{}` 那一支**没有任何属性** ——
  // 于是 f.class 照样报错（联合里只要有 {}，取属性就不成立）。
  /** @type {Record<string, any>} */
  const f = (opts && opts.filters) || {}
  const spec = /** @type {any} */ (FILTER_SPECS)[intentId]
  // "用上了没有"只在 activeFiltersFor 里判一次，这里照抄它的结论 ——
  // 判两遍的话，将来给某个域加了维度而这里忘了改，就会出现
  // "数字筛过了、话里却说没筛"的不一致
  // 同一个理由：`|| {}` 会让类型变成 `… | {}`，而取 `active.class` 就不成立了
  /** @type {Record<string, any>} */
  const active = activeFiltersFor(intentId, opts) || {}
  /** @type {any[]} */
  const applied = []
  /** @type {any[]} */
  const ignored = []
  const put = (/** @type {any} */ kind, /** @type {any} */ text, /** @type {any} */ ok) => (ok ? applied : ignored).push({ kind, text })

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
/**
 * @param {any} label
 * @param {any} opts
 * @param {any[]} [refs]
 */
export function noMatchDraft(label, opts, refs = []) {
  return {
    lines: [`${label}：按「${describeFilters(opts && opts.filters)}」筛完没有记录（该栏目本身是有数据的，是条件筛掉的）`],
    refs,
    isEmpty: true,
    narratable: false
  }
}

/** 这次答的是"筛过的一批"还是"全部" —— 措辞要跟着变（见 buildScores 里的用法） */
/**
 * @param {any} domainKey
 * @param {any} opts
 */
export function isFiltered(domainKey, opts) {
  return !!activeFiltersFor(domainKey, opts)
}

/**
 * 单条条件的人话（与 describeFilters 同源，但能只取其中一条）
 * @param {any} kind
 * @param {any} f
 */
function conditionText(kind, f) {
  const ng = (/** @type {any} */ k) => (f.negations && f.negations[k] ? '非' : '')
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
/**
 * @param {any} hits
 * @param {any} opts
 */
function filterLinesFor(hits, opts) {
  // 标上类型是必要的：`(opts && opts.filters) || {}` 会被推成
  // `Record<string, any> | {}`，而 `{}` 那一支**没有任何属性** ——
  // 于是 f.class 照样报错（联合里只要有 {}，取属性就不成立）。
  /** @type {Record<string, any>} */
  const f = (opts && opts.filters) || {}
  const kinds = []
  if (f.class) kinds.push('class')
  if (f.gender) kinds.push('gender')
  if (f.status) kinds.push('status')
  if (f.range) kinds.push('range')

  /** @type {any[]} */
  const head = []
  /** @type {any[]} */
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
    const strict = hits.filter((/** @type {any} */ it) => (/** @type {any} */ (activeFiltersFor(it.id, opts) || {}))[k])
    const silent = hits.filter((/** @type {any} */ it) =>
      !strict.includes(it) &&
      filterNotesFor(it.id, opts).applied.some(a => a.kind === k))
    return { k, users: strict, others: hits.filter((/** @type {any} */ it) => !strict.includes(it) && !silent.includes(it)) }
  })

  const used = usage.filter(u => u.users.length)
  if (used.length) head.push(`筛选条件：${used.map(u => conditionText(u.k, f)).join(' · ')}`)

  for (const u of usage) {
    if (!u.others.length) continue
    // 全部栏目都没吃下这条时，不要说"某某没用上" —— 那会让读者以为别处生效了；
    // 反过来只有少数几个没用上时，必须**点名**是哪几个，不能笼统一句"部分条件未生效"
    tail.push(u.others.length === hits.length
      ? `⚠️ 「${conditionText(u.k, f)}」不在统计范围内，下面的数字为全量统计`
      : `⚠️ 「${conditionText(u.k, f)}」在${u.others.map((/** @type {any} */ it) => `「${it.title}」`).join('、')}里不适用，那里的数字为全量统计`)
  }
  return { head, tail }
}

/**
 * 把条件交代拼进草稿：回显在最前，未采用的说明在最后
 * @param {any} draft
 * @param {any} hits
 * @param {any} opts
 */
export function withFilterLines(draft, hits, opts) {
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
