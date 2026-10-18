import { describe, it, expect } from 'vitest'
import {
  profileCompleteness,
  latestProfileChange,
  nextActionsForStudent,
  moduleSummaries,
  filterTimelineEvents,
  sourcePathOfSection,
  isRecordPending
} from '../src/renderer/src/utils/studentProfileInsights'

const fullStudent = {
  name: '张伟',
  studentNo: '2024001',
  class: '计算机1班',
  major: '计算机科学与技术',
  phone: '13800000000',
  homeAddr: '石家庄',
  emergencyContact: '父亲'
}

const baseProfile = {
  family: { members: [{ role: '父亲' }] },
  records: { talks: [], psych: [] },
  timeline: []
}

describe('学生档案补充层', () => {
  it('资料完整度按关键字段算，并明确列出缺口', () => {
    const full = profileCompleteness(fullStudent, baseProfile)
    expect(full.percent).toBe(100)
    expect(full.missing).toEqual([])

    const partial = profileCompleteness({ name: '张伟' }, baseProfile)
    expect(partial.percent).toBeLessThan(100)
    expect(partial.missing).toContain('学号')
    expect(partial.missing).toContain('班级')
  })

  it('最近变化取时间线第一条', () => {
    expect(latestProfileChange({
      timeline: [{ date: '2026-10-18', sectionLabel: '谈心谈话', title: '学业压力沟通' }]
    })).toBe('2026-10-18 · 谈心谈话 · 学业压力沟通')
    expect(latestProfileChange(baseProfile)).toBe('')
  })

  it('下一步优先风险，再补资料和首次谈话，最多三条', () => {
    const actions = nextActionsForStudent({
      student: { name: '张伟' },
      profile: {
        family: { members: [] },
        records: {
          talks: [{ followUp: true, followUpDone: false, followUpDate: '2026-01-01' }],
          psych: [{ level: '危机' }]
        },
        timeline: []
      },
      absentCount: 2,
      today: '2026-10-18'
    })
    expect(actions).toHaveLength(3)
    expect(actions[0].section).toBe('talks')
    expect(actions[1].section).toBe('psych')
    expect(actions[2].section).toBe('attendance')
  })

  it('没有风险时给出资料缺口与首次谈话建议', () => {
    const actions = nextActionsForStudent({
      student: fullStudent,
      profile: baseProfile,
      today: '2026-10-18'
    })
    expect(actions.map(a => a.key)).toEqual(['first-talk'])
  })
})

describe('学生档案模块摘要与时间筛选', () => {
  const profile = {
    family: { members: [] },
    records: {
      talks: [
        { id: 't1', date: '2026-10-18', topic: '学业压力', followUp: true, followUpDone: false },
        { id: 't2', date: '2026-09-10', topic: '入学适应' }
      ],
      psych: [
        { id: 'p1', date: '2026-10-01', scale: 'SCL-90', followUp: true, followUpDone: false }
      ],
      honor: [
        { id: 'h1', date: '2026-09-01', title: '三好学生' }
      ],
      leave: [
        { id: 'l1', leaveDate: '2025-12-01', status: '离校' }
      ]
    },
    timeline: []
  }

  it('四个模块各自给出最近一条、待跟进数与空模块缺口', () => {
    const list = moduleSummaries(profile, { today: '2026-10-18' })
    expect(list.map(m => m.key)).toEqual(['care', 'awards', 'growth', 'life'])
    const care = list.find(m => m.key === 'care')
    expect(care.count).toBe(3)
    expect(care.pending).toBe(2)
    expect(care.latest).toMatchObject({ date: '2026-10-18', title: '学业压力' })

    const awards = list.find(m => m.key === 'awards')
    expect(awards.latest).toMatchObject({ date: '2026-09-01', title: '三好学生' })
    expect(awards.pending).toBe(0)

    const growth = list.find(m => m.key === 'growth')
    expect(growth.gap).toBe('暂无记录')
  })

  it('待跟进只认明确状态，不用日期猜', () => {
    expect(isRecordPending('talks', { followUp: true, followUpDone: false })).toBe(true)
    expect(isRecordPending('talks', { followUp: true, followUpDone: true })).toBe(false)
    expect(isRecordPending('leave', { status: '离校' })).toBe(true)
    expect(isRecordPending('honor', { title: '三好学生' })).toBe(false)
  })

  it('时间线可按模块与时间范围筛选', () => {
    const events = [
      { date: '2026-10-18', section: 'talks', sectionLabel: '谈心谈话', title: '近期' },
      { date: '2026-09-01', section: 'honor', sectionLabel: '荣誉奖励', title: '开学评优' },
      { date: '2025-12-01', section: 'leave', sectionLabel: '离校返校', title: '寒假离校' },
      { date: '2026-10-10', section: 'scores', sectionLabel: '成绩', title: '高数' }
    ]
    expect(filterTimelineEvents(events, { module: 'care', today: '2026-10-18' }).map(e => e.title))
      .toEqual(['近期'])
    expect(filterTimelineEvents(events, { range: 'year', today: '2026-10-18' }).map(e => e.title))
      .toEqual(['近期', '开学评优', '高数'])
    expect(filterTimelineEvents(events, { range: '30d', today: '2026-10-18' }).map(e => e.title))
      .toEqual(['近期', '高数'])
    expect(filterTimelineEvents(events, { module: 'scores', today: '2026-10-18' }).map(e => e.title))
      .toEqual(['高数'])
  })

  it('记录域能映射到全局模块页', () => {
    expect(sourcePathOfSection('talks')).toBe('/talks')
    expect(sourcePathOfSection('zongce')).toBe('/scores')
    expect(sourcePathOfSection('unknown')).toBe('')
  })
})
