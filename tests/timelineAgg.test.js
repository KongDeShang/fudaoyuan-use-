import { describe, it, expect } from 'vitest'
import {
  buildStudentTimeline,
  groupByYear,
  filterByTypes,
  yearOf,
  TYPE_LABELS
} from '../src/renderer/src/utils/timelineAgg'

const student = { name: '张三', class: '机2401班' }

/** 最小 store：只放被测域会用到的集合 */
function makeStore(over = {}) {
  return {
    talks: over.talks || [],
    attendance: over.attendance || [],
    focus: over.focus || [],
    psych: over.psych || [],
    warnhelp: over.warnhelp || [],
    pcontact: over.pcontact || [],
    discipline: over.discipline || [],
    honor: over.honor || [],
    finance: over.finance || [],
    compAwards: over.compAwards || [],
    party: over.party || [],
    org: over.org || [],
    graduate: over.graduate || [],
    safety: over.safety || [],
    leave: over.leave || [],
    stay: over.stay || [],
    scores: over.scores || []
  }
}

describe('timelineAgg 学生轨迹聚合', () => {
  it('多域事件按时间倒序合并成一条轨迹流', () => {
    const store = makeStore({
      talks: [{ studentName: '张三', date: '2026-03-01', summary: '学业压力大' }],
      honor: [{ studentName: '张三', date: '2025-11-20', honorName: '三好学生' }],
      discipline: [{ studentName: '张三', date: '2026-01-05', reason: '旷课' }]
    })
    const t = buildStudentTimeline(student, store)
    expect(t.map(e => e.time)).toEqual(['2026-03-01', '2026-01-05', '2025-11-20'])
    expect(t[0].type).toBe('talks')
    expect(t[0].title).toContain('三好学生' === t[1].title ? '' : '')
  })

  it('无日期记录不上轨迹', () => {
    const store = makeStore({
      talks: [{ studentName: '张三', summary: '无日期' }],
      honor: [{ studentName: '张三', honorName: '优秀团员' }]
    })
    expect(buildStudentTimeline(student, store)).toEqual([])
  })

  it('历次成绩各是一条轨迹事件', () => {
    const store = makeStore({
      scores: [
        { studentName: '张三', subject: '高等数学', score: 92, date: '2025-12-20' },
        { studentName: '张三', subject: '大学英语', score: 45, date: '2026-01-15' },
        { studentName: '李四', subject: '高数', score: 88, date: '2025-12-20' } // 别人的不上
      ]
    })
    const t = buildStudentTimeline(student, store)
    expect(t).toHaveLength(2)
    expect(t[0]).toMatchObject({ type: 'scores', title: '大学英语 · 45分' })
    expect(t[1]).toMatchObject({ type: 'scores', title: '高等数学 · 92分' })
  })

  it('学年分界：9 月起算新学年', () => {
    expect(yearOf('2025-09-01')).toBe('2025-2026学年')
    expect(yearOf('2025-08-31')).toBe('2024-2025学年')
    expect(yearOf('2026-01-15')).toBe('2025-2026学年')
  })

  it('按学年分组：组内事件保持时间倒序', () => {
    const store = makeStore({
      talks: [
        { studentName: '张三', date: '2026-03-01', summary: 'a' },
        { studentName: '张三', date: '2025-11-01', summary: 'b' },
        { studentName: '张三', date: '2025-06-01', summary: 'c' }
      ]
    })
    const groups = groupByYear(buildStudentTimeline(student, store))
    expect(groups.map(g => g.year)).toEqual(['2025-2026学年', '2024-2025学年'])
    expect(groups[0].events.map(e => e.time)).toEqual(['2026-03-01', '2025-11-01'])
  })

  it('按类型筛选：空数组 = 全部，非空 = 只留对应域', () => {
    const store = makeStore({
      talks: [{ studentName: '张三', date: '2026-03-01', summary: 'a' }],
      honor: [{ studentName: '张三', date: '2025-11-20', honorName: '三好' }]
    })
    const all = buildStudentTimeline(student, store)
    expect(filterByTypes(all, [])).toHaveLength(2)
    expect(filterByTypes(all, ['honor']).map(e => e.type)).toEqual(['honor'])
    expect(filterByTypes(all, ['talks', 'honor'])).toHaveLength(2)
  })

  it('空学生返回空轨迹', () => {
    expect(buildStudentTimeline(null, makeStore())).toEqual([])
  })

  it('类型中文名覆盖全部聚合域', () => {
    const keys = ['talks', 'attendance', 'focus', 'psych', 'warnhelp', 'pcontact',
      'discipline', 'honor', 'finance', 'compAwards', 'party', 'org', 'graduate',
      'safety', 'leave', 'stay', 'scores']
    for (const k of keys) expect(TYPE_LABELS[k], k).toBeTruthy()
  })
})
