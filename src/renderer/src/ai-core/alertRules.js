/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 预警规则引擎
 * 融合辅导员平台 alert-rules.js + 矿山智工 alertRules.js
 * 纯 JS 确定性规则，不依赖 AI
 * 12 条规则 + NLP 关键词检测 + 可配置阈值
 */

import { toDateStr } from '../utils/dates'
import { absentDaysInMonth, attEndDate, attStartDate, isAbsent } from '../utils/attendanceFields'
import { computeScoreStats } from '../utils/scoreStats'
import { buildCreditResolvers } from '../utils/creditResolver'
import { termOf, termRank } from '../utils/term'

/**
 * 心理关键词（谈话记录中检测）
 */
const PSYCH_KEYWORDS = ['焦虑', '抑郁', '失眠', '自残', '自杀', '幻觉', '暴躁', '恐惧', '强迫', '厌食', '暴食', '酗酒', '药物滥用']

/**
 * 「心理」这个关注类别在数据里存的是中文。
 *
 * psych-l1 以前比的是 ctx.focusCategory === 'psych'，但**全项目没有任何地方
 * 写过 'psych'** —— 关注页的下拉选项是 ['心理','学业','经济','身体','行为',
 * '情感','安全']，演示数据也是 pick(['心理','学业','经济','行为'])，所以这个
 * 条件恒为假，一级心理关注（本文件里唯一一条 critical 心理规则）永远不响。
 * 把两种写法都认下来：'psych' 兼容早期/导入数据，'心理' 是界面实际写入的值。
 */
const PSYCH_CATEGORIES = ['psych', '心理']

/**
 * 家庭危机关键词
 */
const FAMILY_KEYWORDS = ['父母离异', '家庭变故', '单亲', '孤儿', '家暴', '亲人去世', '经济困难', '突发事故']

/**
 * 默认教育域规则（12 条）
 */
/**
 * @typedef {{id?:string, name?:string, severity?:string, category?:string, enabled?:boolean,
 *   threshold?:number|null, bucket?:string,
 *   condition?:(ctx:any, settings?:any)=>boolean,
 *   message?:(ctx:any)=>string,
 *   suggestion?:string,
 *   why?:((ctx:any)=>string[])|(()=>string[]),
 *   autoActions?:Array<{key:string, label:string, tool:string, params?:(ctx:any)=>any}>}} AlertRule
 */
/** @type {AlertRule[]} */
export const DEFAULT_RULES = [
  // ===== 学业类 =====
  {
    id: 'psych-l1',
    name: '一级心理关注',
    severity: 'critical',
    category: 'psychology',
    enabled: true,
    threshold: null,
    condition: (ctx) => ctx.focusLevel === 'L1' && PSYCH_CATEGORIES.includes(ctx.focusCategory),
    message: (ctx) => `${ctx.name} 为一级心理关注学生，请及时谈话`,
    suggestion: '立即安排谈话，联系心理咨询中心',
    why: (ctx) => [
      `重点关注等级 L1，类别「${ctx.focusCategory}」`,
      ctx.hasTalk ? `最近一次谈话在 ${ctx.daysSinceLastTalk} 天前` : '至今没有谈话记录'
    ],
    autoActions: [
      { key: 'talk-today', label: '建一条今天的谈话记录', tool: 'createTalk', params: (ctx) => ({ studentName: ctx.name, content: '（待填写）' }) },
      { key: 'follow-task', label: '建回访待办', tool: 'createTask', params: (ctx) => ({ title: `回访 ${ctx.name}（${ctx.focusLevel || '关注'}）` }) }
    ]
  },
  {
    id: 'study-warning',
    name: '学业预警',
    severity: 'warning',
    category: 'academic',
    enabled: true,
    threshold: null,
    condition: (ctx) => ctx.warnStatus === '预警中',
    // 预警类型是可选的（栏目页的记录可以不填），空的时候不能留一对空括号 ——
    // 面板上会显示成"学业预警中（）"，看着像渲染坏了。
    message: (ctx) => `${ctx.name} 学业预警中${ctx.warnType ? `（${ctx.warnType}）` : ''}`,
    suggestion: '安排学业帮扶，联系任课教师了解情况',
    why: (ctx) => [`学业预警状态「${ctx.warnStatus}」${ctx.warnType ? `，类型「${ctx.warnType}」` : ''}`]
  },
  {
    id: 'gpa-low',
    name: '绩点过低',
    severity: 'warning',
    category: 'academic',
    enabled: true,
    threshold: 2.0,
    condition: (ctx, settings) => {
      const t = settings?.alertRules?.gpaThreshold ?? 2.0
      // 「有没有成绩」用 null 判，不用 `> 0`：绩点表现在是学校的 11 档表，
      // 60~63 分一档的绩点**就是 0**，`> 0` 会把"绩点确实是 0"这种最该预警的
      // 学生当成"没有成绩"放过去。
      return ctx.gpa != null && ctx.gpa < t
    },
    message: (ctx) => `${ctx.name} 绩点 ${ctx.gpa}，低于警戒线`,
    suggestion: '建议安排学业帮扶，关注学习状态',
    why: (ctx) => [`绩点 ${ctx.gpa}（低于警戒线）`]
  },
  {
    id: 'score-failing',
    name: '存在不及格科目',
    severity: 'warning',
    category: 'academic',
    enabled: true,
    threshold: null,
    condition: (ctx) => ctx.failingCount > 0,
    message: (ctx) => `${ctx.name} 有 ${ctx.failingCount} 科不及格（${ctx.failingSubjects}）`,
    suggestion: '安排学业帮扶，联系任课教师',
    why: (ctx) => [`${ctx.failingCount} 科不及格：${ctx.failingSubjects}`]
  },

  // ===== 谈话类 =====
  {
    id: 'no-talk-l1',
    name: '一级关注超期未谈话',
    severity: 'critical',
    category: 'talk',
    enabled: true,
    threshold: 7,
    condition: (ctx, settings) => {
      const t = settings?.alertRules?.l1TalkDays ?? 7
      return ctx.focusLevel === 'L1' && ctx.daysSinceLastTalk > t
    },
    message: (ctx) => (ctx.hasTalk
      ? `${ctx.name} 一级关注学生已 ${ctx.daysSinceLastTalk} 天未谈话`
      : `${ctx.name} 是一级关注学生，至今没有谈话记录`),
    suggestion: '请立即安排谈话',
    why: (ctx) => [
      '一级关注学生',
      ctx.hasTalk ? `距上次谈话已 ${ctx.daysSinceLastTalk} 天` : '从未谈话'
    ],
    autoActions: [
      { key: 'talk-today', label: '建一条今天的谈话记录', tool: 'createTalk', params: (ctx) => ({ studentName: ctx.name, content: '（待填写）' }) }
    ]
  },
  {
    id: 'no-talk-l2',
    name: '二级关注超期未谈话',
    severity: 'warning',
    category: 'talk',
    enabled: true,
    threshold: 14,
    condition: (ctx, settings) => {
      const t = settings?.alertRules?.l2TalkDays ?? 14
      return ctx.focusLevel === 'L2' && ctx.daysSinceLastTalk > t
    },
    message: (ctx) => (ctx.hasTalk
      ? `${ctx.name} 二级关注学生已 ${ctx.daysSinceLastTalk} 天未谈话`
      : `${ctx.name} 是二级关注学生，至今没有谈话记录`),
    suggestion: '请尽快安排谈话',
    why: (ctx) => [
      '二级关注学生',
      ctx.hasTalk ? `距上次谈话已 ${ctx.daysSinceLastTalk} 天` : '从未谈话'
    ]
  },
  {
    id: 'talk-follow-overdue',
    name: '谈话回访逾期',
    severity: 'warning',
    category: 'talk',
    enabled: true,
    threshold: null,
    condition: (ctx) => ctx.hasOverdueFollowUp,
    message: (ctx) => `${ctx.name} 谈话回访已逾期 ${ctx.followUpOverdueDays} 天`,
    suggestion: '请尽快完成回访并记录',
    why: (ctx) => [`回访逾期 ${ctx.followUpOverdueDays} 天`]
  },
  {
    id: 'psych-keyword',
    name: '心理关键词预警',
    severity: 'critical',
    category: 'psychology',
    enabled: true,
    threshold: null,
    condition: (ctx) => ctx.keywordHits90 > 0,
    message: (ctx) => `${ctx.name} 近 90 天命中 ${ctx.keywordHits90} 次心理关键词（${ctx.matchedKeywords}，最近：${ctx.keywordLastDate || '未知'}）`,
    suggestion: '请重点关注，联系心理咨询中心评估',
    why: (ctx) => [`近 90 天命中 ${ctx.keywordHits90} 次：${ctx.matchedKeywords}`]
  },
  {
    id: 'family-keyword',
    name: '家庭危机关键词',
    severity: 'warning',
    category: 'family',
    enabled: true,
    threshold: null,
    condition: (ctx) => ctx.hasFamilyKeywords,
    message: (ctx) => `${ctx.name} 近期谈话中出现家庭危机关键词：${ctx.matchedFamilyKeywords}`,
    suggestion: '了解家庭情况，必要时联系家长',
    why: (ctx) => [`近期谈话命中家庭危机关键词：${ctx.matchedFamilyKeywords}`]
  },

  // ===== 考勤类 =====
  {
    id: 'attendance-absent',
    name: '连续缺勤',
    severity: 'critical',
    category: 'attendance',
    enabled: true,
    threshold: 3,
    condition: (ctx, settings) => {
      const t = settings?.alertRules?.absentThreshold ?? 3
      return ctx.consecutiveAbsent >= t
    },
    message: (ctx) => `${ctx.name} 连续缺勤 ${ctx.consecutiveAbsent} 天`,
    suggestion: '请立即联系学生确认情况',
    why: (ctx) => [
      `连续缺勤 ${ctx.consecutiveAbsent} 次`,
      `本月缺勤 ${ctx.monthAbsentDays} 天`
    ],
    autoActions: [
      { key: 'talk-today', label: '建一条今天的谈话记录', tool: 'createTalk', params: (ctx) => ({ studentName: ctx.name, content: '（待填写）' }) }
    ]
  },
  {
    id: 'attendance-low-rate',
    name: '本月缺勤占比偏高',
    severity: 'warning',
    category: 'attendance',
    // ⚠️ 已下线（J3）：现行的考勤只记录**异常**（请假/缺勤/迟到），从不写"到校"，
    // 所以 monthAttendanceRate 的分母是"异常记录条数"而不是"应出勤" —— 它不是出勤率。
    // 这会批量误报：一条缺勤 = 出勤率 0%（用户实测 240 人名单 → 240 条"出勤率偏低"）。
    // 规则与上下文字段都保留（画像页用 monthAbsentDays 按天分档），但不再产生预警；
    // 若将来开始记录"到校"，把口径修正后再启用。
    enabled: false,
    threshold: 20,
    condition: (ctx, settings) => {
      const t = settings?.alertRules?.absenceRateThreshold ?? 20
      return ctx.monthAbsenceRate >= 0 && ctx.monthAbsenceRate > t
    },
    message: (ctx) => `${ctx.name} 本月缺勤占比 ${ctx.monthAbsenceRate}%`,
    suggestion: '关注缺勤情况，了解缺勤原因',
    why: (ctx) => [`本月缺勤占比 ${ctx.monthAbsenceRate}%`]
  },

  // ===== 安全/处分 =====
  {
    id: 'discipline-active',
    name: '在校处分',
    severity: 'info',
    category: 'discipline',
    enabled: true,
    threshold: null,
    condition: (ctx) => ctx.hasActiveDiscipline,
    message: (ctx) => `${ctx.name} 当前有在校处分`,
    suggestion: '关注改正情况，定期谈话'
  },
  {
    id: 'safety-unresolved',
    name: '安全事件未处理',
    severity: 'critical',
    category: 'safety',
    enabled: true,
    threshold: null,
    condition: (ctx) => ctx.hasUnresolvedSafety,
    message: (ctx) => `${ctx.name} 关联安全事件未处理完毕`,
    suggestion: '请尽快处理并记录处理结果',
    why: () => ['存在未处理完毕的安全事件'],
    autoActions: [
      { key: 'follow-task', label: '建安全事件跟进待办', tool: 'createTask', params: (ctx) => ({ title: `跟进 ${ctx.name} 的安全事件` }) }
    ]
  },

  // ===== 综合 =====
  {
    id: 'no-activity-60',
    name: '超过 60 天无任何记录',
    severity: 'info',
    category: 'activity',
    // 数据缺口桶（J3）：这是"还没录数据"，不是"学生有风险"——导入名单即命中 N 条。
    // 首页计数把它与风险分开显示；v3.1.1 起通知铃铛已移除。
    bucket: 'gap',
    enabled: true,
    threshold: 60,
    condition: (ctx) => ctx.daysSinceLastRecord > 60,
    message: (ctx) => (ctx.hasRecord
      ? `${ctx.name} 已 ${ctx.daysSinceLastRecord} 天无任何工作记录`
      : `${ctx.name} 至今没有任何谈话或考勤记录`),
    suggestion: '建议安排一次谈话或跟进'
  },
  {
    id: 'graduating-no-plan',
    name: '毕业班学生无就业意向',
    severity: 'warning',
    category: 'employment',
    enabled: true,
    threshold: null,
    condition: (ctx) => ctx.isGraduating && !ctx.hasCareerPlan,
    message: (ctx) => `${ctx.name} 为毕业班学生，尚未登记就业意向`,
    suggestion: '了解就业意向，提供就业指导',
    why: () => ['毕业班学生尚未登记就业意向']
  },

  // ===== 时序规则（P3-1 · T1.4，15 → 19）=====
  {
    id: 'talk-frequency-decline',
    name: '谈话频率下降',
    severity: 'warning',
    category: 'talk',
    enabled: true,
    threshold: null,
    condition: (ctx) =>
      (ctx.focusLevel === 'L1' || ctx.focusLevel === 'L2') &&
      ctx.talkCountPrev30 >= 2 && ctx.talkCount30 === 0 && ctx.daysSinceLastTalk <= 30,
    message: (ctx) => `${ctx.name} 前 30-60 天谈话 ${ctx.talkCountPrev30} 次，近 30 天未谈话`,
    suggestion: '关注谈话频率下降，及时跟进',
    why: (ctx) => [
      `前 30-60 天谈话 ${ctx.talkCountPrev30} 次，近 30 天 0 次`,
      `关注等级 ${ctx.focusLevel}`
    ]
  },
  {
    id: 'gpa-drop',
    name: '绩点下滑',
    severity: 'warning',
    category: 'academic',
    enabled: true,
    threshold: 0.5,
    condition: (ctx) =>
      ctx.prevTermGpa != null && ctx.termGpa != null &&
      ctx.prevTermGpa >= 2.0 && ctx.gpaDrop >= 0.5,
    message: (ctx) => `${ctx.name} 绩点较上一学期下滑 ${ctx.gpaDrop}（${ctx.prevTermGpa} → ${ctx.termGpa}）`,
    suggestion: '了解绩点下滑原因，安排学业帮扶',
    why: (ctx) => [`上期绩点 ${ctx.prevTermGpa}，本期 ${ctx.termGpa}，下滑 ${ctx.gpaDrop}`]
  },
  {
    id: 'attendance-escalation',
    name: '缺勤升级',
    severity: 'warning',
    category: 'attendance',
    enabled: true,
    threshold: null,
    condition: (ctx) => {
      if (ctx.lastAbsentSpan < 2 || !ctx.lastAbsentEnd) return false
      if (daysSince(ctx.lastAbsentEnd, Date.now()) > 60) return false
      return ctx.priorAbsentSpan === 0
        ? ctx.lastAbsentSpan >= 3
        : ctx.lastAbsentSpan > ctx.priorAbsentSpan
    },
    message: (ctx) => `${ctx.name} 最近一次连续缺勤 ${ctx.lastAbsentSpan} 天，较上一次（${ctx.priorAbsentSpan || 0} 天）升级`,
    suggestion: '关注缺勤升级，及时谈话了解原因',
    why: (ctx) => [
      `最近连续缺勤 ${ctx.lastAbsentSpan} 天`,
      `上一次 ${ctx.priorAbsentSpan || 0} 天`
    ]
  },
  {
    id: 'psych-keyword-escalation',
    name: '心理关键词升级',
    severity: 'critical',
    category: 'psychology',
    enabled: true,
    threshold: null,
    condition: (ctx) =>
      ctx.keywordHits90 >= 2 && ctx.keywordLastDate &&
      daysSince(ctx.keywordLastDate, Date.now()) <= 21,
    message: (ctx) => `${ctx.name} 近 90 天命中 ${ctx.keywordHits90} 次心理关键词，且最近 21 天内仍有命中`,
    suggestion: '立即安排谈话并联系心理咨询中心',
    why: (ctx) => [
      `近 90 天命中 ${ctx.keywordHits90} 次`,
      `最近命中 ${ctx.keywordLastDate}`
    ]
  }
]

/**
 * 组合规则（P3-1 · T2.1）：同一名学生同时命中多条时，合并成一条，不逐条平铺。
 * `when` 必须全命中；`anyOf`（可选）至少命中一条；命中后替换成员（replaces 语义）。
 */
/**
 * @typedef {{id?:string, name?:string, severity?:string, category?:string,
 *   when?:string[], anyOf?:string[], extraWhen?:(ctx:any)=>boolean,
 *   message:(ctx:any)=>string, suggestion?:string, why?:((ctx:any)=>string[])|(()=>string[])}} RuleCombo
 */
/** @type {RuleCombo[]} */
export const RULE_COMBOS = [
  {
    id: 'combo-psych-absence',
    name: '心理关注 + 连续缺勤',
    severity: 'critical',
    category: 'psychology',
    when: ['psych-l1', 'attendance-absent'],
    extraWhen: (ctx) => ctx.keywordHits90 > 0,
    message: (ctx) => `${ctx.name} 心理关注叠加连续缺勤 ${ctx.consecutiveAbsent} 次`,
    suggestion: '今天内完成谈话，并同步心理咨询中心',
    why: (ctx) => [
      '一级心理关注叠加连续缺勤',
      `近 90 天心理关键词命中 ${ctx.keywordHits90} 次`
    ]
  },
  {
    id: 'combo-family-psych',
    name: '家庭危机 + 心理信号',
    severity: 'critical',
    category: 'psychology',
    when: ['family-keyword', 'psych-keyword'],
    message: (ctx) => `${ctx.name} 家庭危机叠加心理信号，需重点关注`,
    suggestion: '尽快谈话，评估是否需要转介心理咨询中心',
    why: (ctx) => [
      `家庭危机关键词：${ctx.matchedFamilyKeywords}`,
      `心理关键词：${ctx.matchedKeywords}`
    ]
  },
  {
    id: 'combo-academic-multi',
    name: '学业多重预警',
    severity: 'warning',
    category: 'academic',
    when: ['study-warning'],
    anyOf: ['gpa-low', 'score-failing', 'gpa-drop'],
    message: (ctx) => `${ctx.name} 学业预警叠加其他学业信号`,
    suggestion: '安排学业帮扶，全面了解学业困难',
    why: (ctx) => [
      ctx.warnType ? `学业预警：${ctx.warnType}` : '学业预警',
      ctx.failingCount ? `${ctx.failingCount} 科不及格` : ''
    ].filter(Boolean)
  },
  {
    id: 'combo-safety-discipline',
    name: '安全事件未结 + 在处处分',
    severity: 'critical',
    category: 'safety',
    when: ['safety-unresolved', 'discipline-active'],
    message: (ctx) => `${ctx.name} 安全事件未处理完毕，且当前有在处处分`,
    suggestion: '立即处理安全事件并同步处分情况',
    why: () => ['安全事件未处理完毕', '当前有在处处分']
  }
]

/**
 * 把 'YYYY-MM-DD' 按**本地时区**解析成时间戳。
 *
 * 为什么不能直接用 `new Date('YYYY-MM-DD')`：它在 Node / 浏览器里按 **UTC 00:00**
 * 解析，而 `now = Date.now()` 是本地时刻。在 UTC+8 的凌晨 00:00~08:00 之间，
 * 昨天那条记录被解析成"本地今天 08:00"，与 now 的差值不足 24 小时，
 * `Math.floor` 会把它算成 0 天 —— 首页「已 N 天无记录」在这几个小时里少算一天。
 * 全部"距今几天"的计算都要走这个本地解析，口径才是"日历天"。
 */
/** @param {any} str */
function parseLocalDate(str) {
  const m = String(str || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return NaN
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
}

/**
 * 距离今天有几个日历天（不足一天按 0 算；解析不了返回 999 哨兵）
 * @param {any} dateStr
 * @param {any} now
 */
function daysSince(dateStr, now) {
  const t = parseLocalDate(dateStr)
  if (!Number.isFinite(t)) return 999
  return Math.floor((now - t) / (1000 * 60 * 60 * 24))
}

/**
 * 某一学期的 GPA（只算该学期成绩，复用 computeScoreStats 的同一套口径）。
 * @param {any} scores
 * @param {any} termLabel
 * @param {any} creditOptions
 */
function gpaOfTerm(scores, termLabel, creditOptions) {
  const subset = (Array.isArray(scores) ? scores : []).filter(s => termOf('scores', s) === termLabel)
  if (!subset.length) return null
  return computeScoreStats(subset, creditOptions).gpa
}

/**
 * 把「挂在学生上的记录」按 studentId / studentName 建一次索引。
 *
 * 预警上下文原先对每个学生各扫一遍 talks / attendance / scores / discipline…
 * 300 人 + 数千条记录时是一次典型的 O(学生 × 记录) 扫描。索引仍按原始数组顺序
 * 保存 `{ record, index }`，这样 `find` 的“先出现的先命中”语义不会被改掉。
 */
/** @param {any[]} list */
export function indexAssociations(list) {
  const byId = new Map()
  const byName = new Map()
  const push = (/** @type {any} */ map, /** @type {any} */ key, /** @type {any} */ item) => {
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(item)
  }
  ;(Array.isArray(list) ? list : []).forEach((record, index) => {
    if (!record || typeof record !== 'object') return
    const item = { record, index }
    if (record.studentId !== undefined && record.studentId !== null && record.studentId !== '') {
      push(byId, record.studentId, item)
    }
    if (record.studentName !== undefined && record.studentName !== null && record.studentName !== '') {
      push(byName, record.studentName, item)
    }
  })
  return { byId, byName }
}

/** 按原数组顺序返回与这名学生相关的记录（id 或姓名命中，去重一次）。 */
/**
 * @param {any} index
 * @param {any} studentId
 * @param {any} studentName
 */
function matchesOf(index, studentId, studentName) {
  const seen = new Set()
  const items = []
  for (const item of [
    ...(index.byId.get(studentId) || []),
    ...(index.byName.get(studentName) || [])
  ]) {
    if (seen.has(item)) continue
    seen.add(item)
    items.push(item)
  }
  items.sort((a, b) => a.index - b.index)
  return items.map(item => item.record)
}

/** 与 matchesOf 同一口径的“有没有”；不创建中间数组。 */
/**
 * @param {any} index
 * @param {any} studentId
 * @param {any} studentName
 */
function hasAssociation(index, studentId, studentName) {
  return index.byId.has(studentId) || index.byName.has(studentName)
}

/**
 * 构建扫描上下文
 * @param {any} store - appStore 实例
 * @returns {Object[]} 学生上下文数组
 */
export function buildContext(store, now = Date.now()) {
  // now 可注入（J3）：跨天刷新时渲染层把 nowTick 的值传进来，
  // 「已 N 天」这类结论才会跟着新的一天走；不传则是原来的 Date.now()。
  const today = toDateStr(new Date(now))
  const thisMonth = today.slice(0, 7)
  // 每类关联只建一次索引，避免 300 名学生各自把所有集合重新扫一遍。
  const talkIndex = indexAssociations(store.talks)
  const attendanceIndex = indexAssociations(store.attendance)
  const focusIndex = indexAssociations(store.focus)
  const warnIndex = indexAssociations(store.warnhelp)
  const disciplineIndex = indexAssociations(store.discipline)
  const safetyIndex = indexAssociations(store.safety)
  const scoreIndex = indexAssociations(store.scores)
  const graduateIndex = indexAssociations(store.graduate)
  const scoreCreditOptions = buildCreditResolvers({
    courses: store.courses || [],
    timetable: store.timetable || [],
    classOf: (name) => store.classOf?.(name) || '',
    fallbackTerm: store.settings?.semesterLabel || ''
  })

  return store.students.map((/** @type {any} */ student) => {
    const sid = student.id
    const name = student.name

    // 最近谈话
    const talks = matchesOf(talkIndex, sid, name)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    const lastTalk = talks[0]
    // 从未谈过话时用 999 当**哨兵**，好让「超期未谈话」的阈值比较一定能命中
    // （tests/alertRules.test.js 显式锁定了这个值，别改）。
    // 但哨兵是给比较用的，绝不能直接印到界面上 —— 首页就出现过
    // 「一级关注学生已 999 天未谈话」这种给用户看的句子。文案一律改看 hasTalk。
    const daysSinceLastTalk = lastTalk
      ? daysSince(lastTalk.date, now)
      : 999
    const hasTalk = !!lastTalk

    // 心理关键词检测
    let hasPsychKeywords = false
    let matchedKeywords = ''
    const recentTalks = talks.slice(0, 5)
    for (const t of recentTalks) {
      const content = [t.topic, t.content, t.assessment, t.measures].filter(Boolean).join(' ')
      const found = PSYCH_KEYWORDS.filter(kw => content.includes(kw))
      if (found.length) {
        hasPsychKeywords = true
        matchedKeywords = found.join('、')
        break
      }
    }

    // 家庭危机关键词
    let hasFamilyKeywords = false
    let matchedFamilyKeywords = ''
    for (const t of recentTalks) {
      const content = [t.topic, t.content, t.assessment, t.measures].filter(Boolean).join(' ')
      const found = FAMILY_KEYWORDS.filter(kw => content.includes(kw))
      if (found.length) {
        hasFamilyKeywords = true
        matchedFamilyKeywords = found.join('、')
        break
      }
    }

    // 谈话回访逾期
    let hasOverdueFollowUp = false
    let followUpOverdueDays = 0
    for (const t of talks) {
      if (t.followUp && !t.followUpDone && t.followUpDate && t.followUpDate < today) {
        hasOverdueFollowUp = true
        followUpOverdueDays = Math.floor((now - new Date(t.followUpDate).getTime()) / (1000 * 60 * 60 * 24))
        break
      }
    }

    // 重点学生
    //
    // 必须按 studentId **或** studentName 匹配：「重点关注」「学业预警」「处分」
    // 这三个页面是用 useCrud + EditorModal 录入的，默认值和字段表里都只有
    // studentName（学生选择器也只存姓名，还允许手输），写出来的记录**没有
    // studentId**。以前这里只比 studentId，于是这三类记录一条都匹配不上，
    // focusLevel / warnStatus / hasActiveDiscipline 恒为空 ——
    // 一级心理关注、学业预警、在处处分三条规则全部哑火。
    //
    // 按姓名匹配有同名风险，但这是全项目的既有约定（下面的谈话、安全事件、
    // 成绩、就业意向都这么写，Students.vue 也是），这里与之一致。
    const focus = matchesOf(focusIndex, sid, name)[0]
    const warn = matchesOf(warnIndex, sid, name)[0]

    // 连续缺勤
    //
    // 字段名以前读的是 `a.date` / `a.status`，而**没有任何写入方写这两个键**
    // （demo.js 与 Attendance.vue 写的是 type / startDate / endDate，见
    // utils/attendanceFields.js 顶部的两套 schema 说明）。后果是这里恒为空气：
    // 排序键是 undefined、`a.status === '缺勤'` 恒为假 → consecutiveAbsent
    // 恒为 0 → 「连续缺勤」这条 **critical** 规则永不触发。
    // 现在统一走 attStartDate / isAbsent。
    //
    // 口径**保持原样没动**，只把字段名读对：仍然是"按日期倒序，从最近一条
    // 往回数，数到第一条非缺勤就停"，数的仍然是**记录条数**。
    // （记录条数 ≠ 天数：跨天请假/缺勤是**一条**记录带 startDate~endDate 区间，
    //  所以这个口径本身另有问题，已单独记录待裁决，不在本次改动范围内。）
    const studentAttendance = matchesOf(attendanceIndex, sid, null)
    const recentAttend = [...studentAttendance]
      .sort((a, b) => String(attStartDate(b)).localeCompare(String(attStartDate(a))))
    let consecutiveAbsent = 0
    for (const a of recentAttend) {
      if (isAbsent(a)) consecutiveAbsent++
      else break
    }

    // 本月出勤率
    //
    // 同样只修字段名（`a.date` → attStartDate、`a.status === '缺勤'` → isAbsent）。
    // 以前 `(a.date || '').startsWith(thisMonth)` 对每条记录都算 `''`
    // → monthAttend 恒为空 → 出勤率恒为 -1（"无数据"）→ 「本月出勤率偏低」
    // 也永不触发；同时 answerBuilders.js 的考勤问答会说"本月还没有考勤记录"。
    //
    // 注意分母：`monthAttend.length` 是"本月有记录的条数"，而**现在的写入方
    // 只登记异常**（请假/缺勤/迟到），不写「到校」。所以这个比值的含义是
    // "异常里缺勤占多少"，**不是**出勤率。这个口径问题不在本次修复范围，
    // 已单独记录待裁决 —— 这里刻意不做任何"顺手修正"，避免把口径改掉。
    const monthAttend = studentAttendance.filter(a => attStartDate(a).startsWith(thisMonth))
    const monthAbsent = monthAttend.filter(isAbsent).length
    // 「按天不按条」：跨天请假/缺勤展开成逐日集合，只数本月天数（风险雷达分档用）。
    const monthAbsentDays = absentDaysInMonth(monthAttend, thisMonth)
    // 本月考勤**条数**（分母）。`monthAbsent` 保留给出勤率的条数口径；
    // `monthAbsentDays`（见上）是画像页按天分档用的那个数，两者分别导出，
    // 避免"天数/条数"混在一个字段里。
    const monthAttendCount = monthAttend.length
    const monthAttendanceRate = monthAttendCount > 0
      ? Math.round((1 - monthAbsent / monthAttendCount) * 100)
      : -1
    // 缺勤占比 = 本月异常记录里「缺勤」占多少（%）。出勤率名不副实：分母是异常
    // 条数不是「应出勤」，所以对用户展示统一用这个诚实的数，不再说「出勤率」。
    const monthAbsenceRate = monthAttendCount > 0
      ? Math.round((monthAbsent / monthAttendCount) * 100)
      : -1

    // 处分（同样要兼容只有 studentName 的记录，理由见上面 focus 那段）
    //
    // 规则名叫"在处处分"，所以已撤销/已到期的记录不算：Discipline.vue 的状态
    // 选项就是 ['生效中','已撤销','已到期']，界面上"已撤销"还渲染成绿色的成功态。
    // 以前这里不看 status，一条记录挂上去就永远报"当前有在处处分"。
    // 没写 status 的旧数据按"生效中"算，与 StatusBadge 的兜底一致。
    const hasActiveDiscipline = matchesOf(disciplineIndex, sid, name).some(d =>
      d.status !== '已撤销' && d.status !== '已到期'
    )

    // 安全事件
    //
    // 终态枚举必须与 Safety.vue:78 的选项表一致：['处理中','已处理','已上报','已关闭']。
    // 这里原来写的是 `!== '已结案'` —— 全项目没有任何地方写过「已结案」，
    // 于是这条判断等于不存在：一条已经「已关闭」的事件照样算未处理，
    // 学生一直顶着「关联安全事件未处理完毕」的 critical 预警。
    // 「已上报」不是终态（学校还在处理），继续计入，与页面语义一致。
    const hasUnresolvedSafety = matchesOf(safetyIndex, sid, name).some(s =>
      s.status !== '已处理' && s.status !== '已关闭'
    )

    // 成绩
    //
    // 口径**只有一处**：utils/scoreStats.js 的 computeScoreStats。这里原来自己
    // 写了一遍，而且和成绩页用的是两个不同的公式：
    //   · 这里 —— `(平均得分率) × 4` 线性折算（85 分 = 3.4 绩点），且把
    //     首考 / 补考 / 重修**每一条**都算进平均，补考那次低分继续往下拽；
    //   · 成绩页与档案页 —— 学校的 11 档绩点表，按学分加权，每科只取最新一次。
    // 于是同一个学生的「绩点」，在学生列表的预警文案里和档案抽屉里是两个数。
    // 现在都读 computeScoreStats，连"补考及格了还算不算挂科"也只有一套答案。
    const studentScores = matchesOf(scoreIndex, sid, name)
    const scoreStats = computeScoreStats(studentScores, scoreCreditOptions)
    const gpa = scoreStats.gpa      // 没有任何可用成绩时是 null，而不是 0
    const failingCount = scoreStats.failingCount
    const failingSubjects = scoreStats.failingSubjects

    // 最近活动记录
    //
    // 这里以前也是 `a.date`：每条考勤取出来都是 undefined，紧接着的
    // `.filter(Boolean)` 把它们**全部丢掉** —— 于是"最近活动记录"只看得见
    // 谈话，一个只在考勤里有记录的学生会被当成"从未有过任何记录"，
    // 「长期无记录」那条规则照样报出来。这次一并读对。
    const allDates = [
      ...talks.map(t => t.date),
      ...studentAttendance.map(attStartDate)
    ].filter(Boolean).sort().reverse()
    // 同 daysSinceLastTalk：999 是比较用的哨兵，文案要另看 hasRecord。
    const daysSinceLastRecord = allDates.length
      ? daysSince(allDates[0], now)
      : 999
    const hasRecord = allDates.length > 0

    // 毕业班判断
    const grade = parseInt(student.grade)
    const eduYears = parseInt(student.eduYears || student.edu_years || 4)
    const isGraduating = !isNaN(grade) && (new Date().getFullYear() - grade >= eduYears - 1)
    const hasCareerPlan = hasAssociation(graduateIndex, sid, name)

    // ── 派生字段（P3-1 · T1.1）：时序与趋势，只加不改，供新时序规则与 why 使用 ──
    const DAY_MS = 24 * 60 * 60 * 1000
    const talkCount30 = talks.filter(t => {
      const d = daysSince(t.date, now)
      return d >= 0 && d < 30
    }).length
    const talkCountPrev30 = talks.filter(t => {
      const d = daysSince(t.date, now)
      return d >= 30 && d < 60
    }).length

    // 心理关键词 90 天窗口：保留旧 hasPsychKeywords 语义，只补带日期的计数。
    const KEYWORD_WINDOW_MS = 90 * DAY_MS
    let keywordHits90 = 0
    let keywordLastDate = ''
    for (const t of talks) {
      const d = parseLocalDate(t.date)
      if (!Number.isFinite(d) || now - d > KEYWORD_WINDOW_MS) continue
      const content = [t.topic, t.content, t.assessment, t.measures].filter(Boolean).join(' ')
      if (PSYCH_KEYWORDS.some(kw => content.includes(kw))) {
        keywordHits90 += 1
        if (!keywordLastDate || String(t.date) > keywordLastDate) keywordLastDate = String(t.date)
      }
    }
    const talks90 = talks.filter(t => {
      const d = parseLocalDate(t.date)
      return Number.isFinite(d) && now - d <= KEYWORD_WINDOW_MS
    }).length
    const keywordDensity90 = talks90 > 0
      ? Math.round((keywordHits90 / talks90) * 100) / 100
      : 0

    // 学期 GPA：最近两学期，复用 scoreCreditOptions。
    const scoreTerms = [...new Set(studentScores.map(s => termOf('scores', s)).filter(Boolean))]
      .sort((a, b) => termRank(b) - termRank(a))
    const termGpa = scoreTerms.length ? gpaOfTerm(studentScores, scoreTerms[0], scoreCreditOptions) : null
    const prevTermGpa = scoreTerms.length >= 2 ? gpaOfTerm(studentScores, scoreTerms[1], scoreCreditOptions) : null
    const gpaDrop = (termGpa != null && prevTermGpa != null)
      ? Math.round((prevTermGpa - termGpa) * 100) / 100
      : null

    // 连续缺勤的日历天数跨度（与条数 consecutiveAbsent 并存，不改旧口径）。
    const absenceSpans = []
    for (const a of studentAttendance) {
      if (!isAbsent(a)) continue
      const start = parseLocalDate(attStartDate(a))
      const end = parseLocalDate(attEndDate(a))
      if (!Number.isFinite(start)) continue
      const span = Math.floor(((Number.isFinite(end) ? end : start) - start) / DAY_MS) + 1
      absenceSpans.push({ end: Number.isFinite(end) ? end : start, span: Math.max(1, span) })
    }
    absenceSpans.sort((a, b) => b.end - a.end)
    const lastAbsentSpan = absenceSpans.length ? absenceSpans[0].span : 0
    const priorAbsentSpan = absenceSpans.length > 1 ? absenceSpans[1].span : 0
    const lastAbsentEnd = absenceSpans.length ? toDateStr(new Date(absenceSpans[0].end)) : ''

    return {
      id: sid,
      name,
      studentNo: student.studentNo || student.student_number,
      class: student.class || student.class_name,
      focusLevel: focus?.level || '',
      focusCategory: focus?.category || focus?.tags?.[0] || '',
      warnStatus: warn?.status || '',
      warnType: warn?.warnType || warn?.warn_type || '',
      daysSinceLastTalk,
      hasTalk,
      consecutiveAbsent,
      monthAttendanceRate,
      monthAbsenceRate,
      monthAbsent,
      monthAbsentDays,
      monthAttendCount,
      hasActiveDiscipline,
      hasUnresolvedSafety,
      hasPsychKeywords,
      matchedKeywords,
      hasFamilyKeywords,
      matchedFamilyKeywords,
      hasOverdueFollowUp,
      followUpOverdueDays,
      failingCount,
      failingSubjects,
      gpa,
      daysSinceLastRecord,
      hasRecord,
      isGraduating,
      hasCareerPlan,
      talkCount30,
      talkCountPrev30,
      keywordHits90,
      keywordLastDate,
      keywordDensity90,
      termGpa,
      prevTermGpa,
      gpaDrop,
      lastAbsentSpan,
      priorAbsentSpan,
      lastAbsentEnd
    }
  })
}

/**
 * 扫描预警
 * @param {any} store - appStore 实例
 * @param {{rules?:any[], settings?:any, now?:number, contexts?:Array<any>}} [options] 都可缺省
 *   （rules→内置规则、settings→store.settings、now→Date.now()；now 供跨天刷新与测试注入；
 *   contexts→已算好的 buildContext 结果，供上层缓存复用，避免重复整库重算）
 * @returns {any[]} 触发的预警
 */
export function scanAlerts(store, options = {}) {
  const { rules = DEFAULT_RULES, settings = store.settings || {}, now } = options
  const contexts = Array.isArray(options.contexts) ? options.contexts : buildContext(store, now)
  const alerts = []

  for (const ctx of contexts) {
    for (const rule of rules) {
      if (rule.enabled === false) continue
      try {
        if (rule.condition(ctx, settings)) {
          let why = []
          if (typeof rule.why === 'function') {
            try { why = Array.isArray(rule.why(ctx)) ? rule.why(ctx) : [] } catch (_) { why = [] }
          }
          const actions = Array.isArray(rule.autoActions)
            ? rule.autoActions.map((/** @type {any} */ action) => ({
                key: action.key,
                label: action.label,
                tool: action.tool,
                params: typeof action.params === 'function' ? action.params(ctx) : {}
              }))
            : []
          alerts.push({
            id: `${rule.id}::${ctx.id}`,
            ruleId: rule.id,
            ruleName: rule.name,
            severity: rule.severity,
            category: rule.category,
            // 风险 / 数据缺口（J3）：默认 risk，规则可声明 bucket:'gap'
            bucket: rule.bucket || 'risk',
            studentId: ctx.id,
            studentName: ctx.name,
            message: rule.message(ctx),
            suggestion: rule.suggestion,
            why,
            actions
          })
        }
      } catch (_) {
        // 规则执行异常，跳过
      }
    }
  }

  // ── 组合规则（T2.1）：同生多命中合并成一条，替换成员 ──
  const hitsByStudent = new Map()
  for (const alert of alerts) {
    if (!hitsByStudent.has(alert.studentId)) hitsByStudent.set(alert.studentId, new Set())
    hitsByStudent.get(alert.studentId).add(alert.ruleId)
  }
  const replaced = new Set()
  for (const ctx of contexts) {
    const hitSet = hitsByStudent.get(ctx.id) || new Set()
    for (const combo of RULE_COMBOS) {
      const when = combo.when || []
      if (!when.every(rid => hitSet.has(rid))) continue
      if (combo.anyOf && !combo.anyOf.some(rid => hitSet.has(rid))) continue
      if (typeof combo.extraWhen === 'function') {
        try { if (!combo.extraWhen(ctx)) continue } catch (_) { continue }
      }
      const members = [...when, ...(combo.anyOf || [])].filter(rid => hitSet.has(rid))
      alerts.push({
        id: `${combo.id}::${ctx.id}`,
        ruleId: combo.id,
        ruleName: combo.name,
        severity: combo.severity,
        category: combo.category,
        bucket: 'risk',
        studentId: ctx.id,
        studentName: ctx.name,
        message: combo.message(ctx),
        suggestion: combo.suggestion,
        why: typeof combo.why === 'function' ? combo.why(ctx) : [],
        members
      })
      for (const rid of members) replaced.add(`${rid}::${ctx.id}`)
    }
  }
  const merged = alerts.filter(alert => !replaced.has(alert.id))

  // 按严重度排序
  /** @type {Record<string, number>} */
  const severityOrder = { critical: 0, warning: 1, info: 2 }
  merged.sort((/** @type {any} */ a, /** @type {any} */ b) => (severityOrder[a.severity] ?? 3) - (severityOrder[b.severity] ?? 3))

  return merged
}

/** 预警强度权重（P3-1 · T2.2）：只用于排序，不是画像的 1–5 综合等级。 */
export const RISK_WEIGHTS = {
  'psych-l1': 35,
  'psych-keyword': 30,
  'psych-keyword-escalation': 35,
  'attendance-absent': 25,
  'safety-unresolved': 30,
  'score-failing': 15,
  'gpa-low': 15,
  'gpa-drop': 15,
  'no-talk-l1': 20,
  'no-talk-l2': 12,
  'talk-follow-overdue': 10,
  'talk-frequency-decline': 12,
  'family-keyword': 20,
  'discipline-active': 10,
  'study-warning': 15,
  'attendance-escalation': 15,
  'combo-psych-absence': 45,
  'combo-family-psych': 45,
  'combo-safety-discipline': 40,
  'combo-academic-multi': 25
}

/**
 * 预警强度排序（T2.2）：0–100 只作「先看谁」，不称「风险等级」。
 * gap 桶（数据缺口）不计分；样本 <5 时不显示百分位。
 *
 * @param {object} store
 * @param {object} [options]
 * @returns {{alerts:any[], byStudent:Map<string, {score:number, hits:any[], percentile:number|null, rank:number|null}>}}
 */
export function rankAlerts(store, options = {}) {
  const alerts = scanAlerts(store, options)
  const byStudent = new Map()
  for (const alert of alerts) {
    if (alert.bucket === 'gap') continue
    const weight = /** @type {any} */ (RISK_WEIGHTS)[alert.ruleId] || 0
    if (!weight) continue
    if (!byStudent.has(alert.studentId)) byStudent.set(alert.studentId, { score: 0, hits: [] })
    const entry = byStudent.get(alert.studentId)
    entry.score += weight
    entry.hits.push(alert)
  }
  const scored = [...byStudent.entries()]
    .map(([studentId, entry]) => ({ studentId, ...entry, score: Math.min(100, entry.score) }))
    .sort((a, b) => b.score - a.score)
  const n = scored.length
  const out = new Map()
  scored.forEach((item, i) => {
    out.set(item.studentId, {
      studentId: item.studentId,
      score: item.score,
      hits: item.hits,
      percentile: n >= 5 ? Math.round((1 - i / n) * 100) : null,
      rank: n >= 5 ? i + 1 : null
    })
  })
  return { alerts, byStudent: out }
}

/**
 * 获取规则总数
 */
export function getRuleCount() {
  return DEFAULT_RULES.length
}

/**
 * 获取规则分类统计
 */
export function getRulesByCategory() {
  /** @type {Record<string, any>} */
  const map = {}
  for (const r of DEFAULT_RULES) {
    const cat = r.category || 'other'
    if (!map[cat]) map[cat] = []
    map[cat].push(r)
  }
  return map
}
