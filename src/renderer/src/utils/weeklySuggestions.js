/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 「本周该做什么」建议聚合（B7-1）。
 *
 * 输入是 scanAlerts 的产出（预警数组），输出是**按动作聚合、去重、可排序**的
 * 待办组：把「张三要谈话」「李四要谈话」聚成一条「补谈话与回访 · 2 人」，
 * 而不是把 200 条预警原样堆在首页。每个组带人数、样例姓名、去向路由。
 *
 * 纯函数、不碰 Vue：数字一律来自既有预警口径（scanAlerts / rankAlerts），
 * 不另算一套，避免「建议说 3 人、预警面板说 5 人」。
 */

/** 动作分组：ruleId → 组。组合规则按其主要动作归组（同一组不再拆成两条）。 */
const GROUPS = [
  {
    key: 'psych', title: '心理关注：谈话与评估', route: '/psych',
    ruleIds: ['psych-l1', 'psych-keyword', 'psych-keyword-escalation', 'combo-psych-absence', 'combo-family-psych']
  },
  {
    key: 'talk', title: '补谈话与回访', route: '/talks',
    ruleIds: ['no-talk-l1', 'no-talk-l2', 'talk-follow-overdue', 'talk-frequency-decline']
  },
  {
    key: 'academic', title: '学业帮扶', route: '/scores',
    ruleIds: ['study-warning', 'gpa-low', 'score-failing', 'gpa-drop', 'combo-academic-multi']
  },
  {
    key: 'attendance', title: '缺勤联系确认', route: '/attendance',
    ruleIds: ['attendance-absent', 'attendance-escalation']
  },
  {
    key: 'safety', title: '安全事件处理', route: '/safety',
    ruleIds: ['safety-unresolved', 'combo-safety-discipline']
  },
  {
    key: 'discipline', title: '处分跟进', route: '/discipline',
    ruleIds: ['discipline-active']
  },
  {
    key: 'family', title: '家庭情况沟通', route: '/pcontact',
    ruleIds: ['family-keyword']
  },
  {
    key: 'employment', title: '就业意向摸排', route: '/graduate',
    ruleIds: ['graduating-no-plan']
  },
  {
    key: 'records', title: '补录工作记录', route: '/students', gap: true,
    ruleIds: ['no-activity-60']
  }
]

const SEVERITY_RANK = { critical: 0, warning: 1, info: 2 }

/**
 * @param {string} severity
 * @returns {number}
 */
function rankOf(severity) {
  return SEVERITY_RANK[/** @type {keyof typeof SEVERITY_RANK} */ (severity)] ?? 3
}

/**
 * 把预警数组聚合成「本周该做什么」的动作组。
 * @param {Array<any>} alerts scanAlerts 的产出
 * @param {number} [maxNames] 每组最多展示几个样例姓名
 * @returns {Array<{key:string,title:string,route:string,gap:boolean,count:number,students:string[],severity:string}>}
 */
export function buildWeeklySuggestions(alerts, maxNames = 5) {
  const list = Array.isArray(alerts) ? alerts : []
  const out = []
  for (const group of GROUPS) {
    /** @type {Map<string, {name:string, severity:string}>} */
    const students = new Map()
    for (const alert of list) {
      if (!alert || !group.ruleIds.includes(alert.ruleId)) continue
      const isGap = alert.bucket === 'gap'
      if (isGap !== !!group.gap) continue
      const prev = students.get(alert.studentId)
      if (!prev || rankOf(alert.severity) < rankOf(prev.severity)) {
        students.set(alert.studentId, { name: String(alert.studentName || ''), severity: alert.severity })
      }
    }
    if (!students.size) continue
    let severity = 'info'
    for (const s of students.values()) {
      if (rankOf(s.severity) < rankOf(severity)) severity = s.severity
    }
    out.push({
      key: group.key,
      title: group.title,
      route: group.route,
      gap: !!group.gap,
      count: students.size,
      students: [...students.values()].slice(0, maxNames).map(s => s.name).filter(Boolean),
      severity
    })
  }
  // 风险在前、数据缺口在后；同类里严重度优先，再按人数降序。
  return out.sort((a, b) => {
    if (a.gap !== b.gap) return a.gap ? 1 : -1
    if (rankOf(a.severity) !== rankOf(b.severity)) return rankOf(a.severity) - rankOf(b.severity)
    return b.count - a.count
  })
}
