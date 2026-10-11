/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * useBigScreen（数据大屏聚合）口径测试。
 *
 * 与 useDashboard.test.js 同一喂法：直接构造 fake store 断言，锁定
 * 「趋势逐月计数 / 玫瑰图构成 / 预警来源归并 / 闭环三环」四个口径，
 * 防止 UI 迭代时统计和首页对不上。
 */
import { describe, expect, it } from 'vitest'
import { useBigScreen } from '../src/renderer/src/utils/useBigScreen'
import { shiftMonth, toMonthStr } from '../src/renderer/src/utils/dates'

/** 构造可喂给 useBigScreen 的 fake store（studentByName 与真实 store 同款） */
function makeStore(overrides = {}) {
  const students = overrides.students || [
    { id: 1, name: '甲' },
    { id: 2, name: '乙' },
    { id: 3, name: '丙' }
  ]
  const byName = new Map(students.map(s => [s.name, s]))
  return {
    students,
    studentByName: name => byName.get(name) || null,
    talks: overrides.talks || [],
    tasks: overrides.tasks || [],
    attendance: overrides.attendance || [],
    focus: overrides.focus || [],
    psych: overrides.psych || [],
    warnhelp: overrides.warnhelp || [],
    discipline: overrides.discipline || [],
    safety: overrides.safety || [],
    scores: overrides.scores || [],
    graduate: overrides.graduate || [],
    settings: overrides.settings || {}
  }
}

describe('useBigScreen · 趋势', () => {
  it('近 6 个月逐月计数：谈话/考勤/完成任务', () => {
    const now = shiftMonth(0)
    const last = shiftMonth(-1)
    const store = makeStore({
      talks: [
        { date: now, studentName: '甲' },
        { date: now, studentName: '乙' },
        { date: last, studentName: '丙' }
      ],
      attendance: [
        { attStartDate: now, isAbsent: false },
        { attStartDate: last, isAbsent: true },
        { date: last, isAbsent: false } // 旧字段 date 也要被认
      ],
      tasks: [
        { status: 'done', completedAt: now },
        { status: 'done', completedAt: last },
        { status: 'todo' }
      ]
    })
    const { trend } = useBigScreen(store)
    const t = trend.value
    expect(t.months).toHaveLength(6)
    expect(t.months[5]).toBe(`${Number(now.slice(5))}月`)
    // 本月：谈话 2、考勤 1、完成任务 1
    expect(t.talks[5]).toBe(2)
    expect(t.attendance[5]).toBe(1)
    expect(t.tasks[5]).toBe(1)
    // 上月：谈话 1、考勤 2（含旧字段 date 那条）、完成任务 1
    expect(t.talks[4]).toBe(1)
    expect(t.attendance[4]).toBe(2)
    expect(t.tasks[4]).toBe(1)
    // 更早的月份都是 0
    expect(t.talks[0]).toBe(0)
    expect(t.tasks[0]).toBe(0)
  })

  it('空数据时趋势全是 0，不抛错', () => {
    const { trend, hasAnyData } = useBigScreen(makeStore({ students: [] }))
    expect(trend.value.months).toHaveLength(6)
    expect(trend.value.talks.every(v => v === 0)).toBe(true)
    expect(hasAnyData.value).toBe(false)
  })
})

describe('useBigScreen · 玫瑰图构成', () => {
  it('心理危机/重点关注/其余在读 与 useDashboard 同口径', () => {
    // 甲 = 心理危机（psych 高危）且 focus L1；乙 = 仅 focus L2；丙 = 普通
    const store = makeStore({
      focus: [
        { studentName: '甲', level: 'L1' },
        { studentName: '乙', level: 'L2' },
        { studentName: '丙', level: 'L0' }
      ],
      psych: [{ studentName: '甲', riskLevel: '高危' }]
    })
    const { rose, roseFocusTotal } = useBigScreen(store)
    const rows = Object.fromEntries(rose.value.map(r => [r.name, r.value]))
    expect(rows['心理危机']).toBe(1)
    expect(rows['重点关注']).toBe(1) // 甲已算危机，这里只剩乙
    expect(rows['其余在读']).toBe(1)
    expect(roseFocusTotal.value).toBe(2) // 需关注 = focus ∪ crisis 去重（甲不重复计）
  })
})

describe('useBigScreen · 预警来源归并', () => {
  it('9 个 category 归并为 6 个业务组，critical 单独标', () => {
    // 心理：focus L1 + category '心理' → psych-l1（critical）
    // 学业：warnhelp 预警中 → study-warning（warning）
    const store = makeStore({
      students: [{ id: 1, name: '丁' }],
      focus: [{ studentName: '丁', level: 'L1', category: '心理' }],
      warnhelp: [{ studentName: '丁', status: '预警中' }]
    })
    const { alertDist } = useBigScreen(store)
    const groups = Object.fromEntries(alertDist.value.map(g => [g.name, g]))
    expect(groups['学业'].value).toBe(1)
    expect(groups['心理'].value).toBe(1)
    // critical 计数：心理危机规则是 critical
    expect(groups['心理'].critical).toBe(1)
    // 全部组 value 之和 = 命中规则总数（这里不重复 import，靠归并不漏）
    const total = alertDist.value.reduce((s, g) => s + g.value, 0)
    expect(total).toBeGreaterThanOrEqual(2)
  })
})

describe('useBigScreen · 本月闭环三环', () => {
  it('任务闭环 / 谈话覆盖 / 出勤健康 百分比', () => {
    const now = toMonthStr()
    const store = makeStore({
      focus: [
        { studentName: '甲', level: 'L1' },
        { studentName: '乙', level: 'L2' }
      ],
      tasks: [
        { status: 'done', completedAt: now },
        { status: 'todo' }
      ],
      talks: [{ date: now, studentName: '甲' }],
      attendance: [
        { attStartDate: now, isAbsent: false },
        { attStartDate: now, isAbsent: false },
        { attStartDate: now, isAbsent: true }
      ]
    })
    const { closure } = useBigScreen(store)
    const byKey = Object.fromEntries(closure.value.map(c => [c.key, c]))
    expect(byKey.task.value).toBe(50) // 1/2 完成
    expect(byKey.talk.value).toBe(50) // 2 个关注学生中谈过 1 个
    expect(byKey.att.value).toBe(67) // 3 条记录 1 缺勤 → 67%
  })

  it('没有任何关注学生/考勤时百分比归零而不是报错', () => {
    const { closure } = useBigScreen(makeStore())
    const byKey = Object.fromEntries(closure.value.map(c => [c.key, c]))
    expect(byKey.task.value).toBe(0)
    expect(byKey.talk.value).toBe(0)
    expect(byKey.att.value).toBe(0)
  })
})
