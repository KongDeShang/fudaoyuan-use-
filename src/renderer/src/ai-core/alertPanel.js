/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 预警规则面板（模块 4）
 *
 * 回答「有哪些预警规则」「规则是怎么算的」：把 DEFAULT_RULES 的 15 条规则
 * 摊成人类可读的说明（触发条件 + 阈值 + 当前命中人次），而不是让用户在
 * 首页看到一堆告警却说不清"为什么是我"。
 *
 * 设计约束：
 *   · 规则说明是**静态文案**（condition 是函数，不能反序列化），阈值写默认值
 *     并注明「可在设置 → 预警规则调整」——不编造"当前设置值"。
 *   · 命中人次与名单由 scanAlerts 现算，涉及学生姓名带班级标识、超 4 人截断。
 *   · 输出行数天然多（15 条规则），自动进 HTML 报告页（模块 2 联动）。
 */

import { DEFAULT_RULES, scanAlerts } from './alertRules'

/** 严重度中文与展示顺序 */
const SEVERITY_LABEL = { critical: '严重', warning: '警示', info: '提示' }
const SEVERITY_ORDER = { critical: 0, warning: 1, info: 2 }
const CATEGORY_LABEL = {
  academic: '学业', psychology: '心理', talk: '谈话', family: '家庭',
  attendance: '考勤', discipline: '处分', safety: '安全', activity: '活动', employment: '就业'
}

/** 每条规则的触发条件说明（静态文案，与 DEFAULT_RULES 一一对应） */
export const RULE_DESCRIPTIONS = {
  'psych-l1': '关注等级为一级（L1）且类别为心理',
  'study-warning': '学业预警记录状态为「预警中」',
  'gpa-low': '当前学期绩点低于警戒线（默认 2.0，可在设置调整）',
  'score-failing': '存在不及格科目（分数低于 60）',
  'no-talk-l1': '一级关注学生超过 7 天（默认，可在设置调整）没有谈话记录',
  'no-talk-l2': '二级关注学生超过 14 天（默认，可在设置调整）没有谈话记录',
  'talk-follow-overdue': '谈话回访已逾期未完成',
  'psych-keyword': '近 90 天谈话记录中出现心理关键词（焦虑、抑郁、失眠、自残等）',
  'family-keyword': '近期谈话记录中出现家庭危机关键词（单亲、孤儿、家暴、经济困难等）',
  'attendance-absent': '连续缺勤达到 3 天（默认，可在设置调整）',
  'attendance-low-rate': '本月缺勤占比高于 20%（默认，可在设置调整）',
  'discipline-active': '当前有在处（未解除）的处分记录',
  'safety-unresolved': '关联安全事件未处理完毕',
  'no-activity-60': '超过 60 天没有任何谈话或考勤记录',
  'graduating-no-plan': '毕业班学生尚未登记就业意向',
  'talk-frequency-decline': '一级/二级关注学生近 30 天未谈话，前 30-60 天至少谈过 2 次',
  'gpa-drop': '绩点较上一学期下滑 0.5 及以上（上一学期绩点 ≥ 2.0）',
  'attendance-escalation': '最近一次连续缺勤天数较上一次升级（且发生在 60 天内）',
  'psych-keyword-escalation': '近 90 天命中 2 次及以上心理关键词，且最近 21 天内仍有命中'
}

/**
 * 组装预警规则面板草稿。
 *
 * @param {any} store
 * @param {any} opts 可选；settings 覆盖规则阈值
 */
export function buildAlertPanel (store, opts = {}) {
  const settings = opts.settings || store.settings || {}
  const alerts = /** @type {any[]} */ (scanAlerts(store, { settings }))

  // 按 ruleId 分组当前命中
  const hitsByRule = new Map()
  for (const a of alerts) {
    const list = hitsByRule.get(a.ruleId) || []
    list.push(a)
    hitsByRule.set(a.ruleId, list)
  }

  /** @type {Record<string, any>} */
  const bySeverity = {}
  for (const r of DEFAULT_RULES) {
    const s = r.severity || 'info'
    if (!bySeverity[s]) bySeverity[s] = []
    const hits = hitsByRule.get(r.id) || []
    bySeverity[s].push({ ...r, hits })
  }

  const lines = ['预警规则面板 · 本机数据算出']
  lines.push(`共 ${DEFAULT_RULES.length} 条规则，当前触发 ${alerts.length} 条告警（` +
    `${Object.keys(bySeverity).map(s => `${(/** @type {Record<string, string>} */ (SEVERITY_LABEL))[s] || s} ${(bySeverity[s] || []).reduce((/** @type {any} */ n, /** @type {any} */ r) => n + r.hits.length, 0)}`).join(' / ')}）`)
  for (const sev of Object.keys(bySeverity).sort((a, b) => (/** @type {Record<string, number>} */ (SEVERITY_ORDER))[a] - (/** @type {Record<string, number>} */ (SEVERITY_ORDER))[b])) {
    const rules = bySeverity[sev]
    lines.push(`【${(/** @type {Record<string, string>} */ (SEVERITY_LABEL))[sev] || sev}】`)
    for (const r of rules) {
      const cat = (/** @type {Record<string, string>} */ (CATEGORY_LABEL))[r.category] || r.category || '其他'
      const head = `${r.name}（${cat}）：${(/** @type {Record<string, string>} */ (RULE_DESCRIPTIONS))[r.id] || '见规则定义'}`
      lines.push(r.hits.length
        ? `⚠️ ${head} → 当前命中 ${r.hits.length} 人（${r.hits.slice(0, 4).map((/** @type {any} */ h) => `${h.studentName}（${classOf(store, h.studentId)}）`).join('、')}${r.hits.length > 4 ? `，另有 ${r.hits.length - 4} 人` : ''}）`
        : `· ${head}`)
    }
  }
  lines.push('阈值可在「设置 → 预警规则」调整；告警由本机数据实时算出。')

  return {
    lines,
    refs: [{ label: '首页预警', route: '/' }],
    narratable: true,
    containsNames: true
  }
}

/** 按 studentId 反查班级（记录里没有班级字段时的兜底）
 * @param {any} store
 * @param {any} id
 */
function classOf (store, id) {
  const s = (/** @type {any[]} */ (store.students) || []).find((/** @type {any} */ x) => x.id === id)
  return s ? s.class : '未分班'
}
