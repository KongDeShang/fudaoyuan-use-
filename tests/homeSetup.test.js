import { describe, it, expect } from 'vitest'
import { buildHomeSetupSteps, shouldShowHomeSetup } from '../src/renderer/src/utils/homeSetup'

function storeOf(extra = {}) {
  return {
    students: [],
    talks: [],
    tasks: [],
    timetable: [],
    scores: [],
    attendance: [],
    settings: {},
    ...extra
  }
}

describe('首页继续搭建步骤', () => {
  it('没有学生时不展示，也不计算成「已完成」', () => {
    const store = storeOf()
    expect(shouldShowHomeSetup(store)).toBe(false)
    const steps = buildHomeSetupSteps(store)
    expect(steps.every(step => !step.done)).toBe(true)
    expect(steps.length).toBeGreaterThanOrEqual(5)
  })

  it('导入学生后展示，学生一步标记完成', () => {
    const store = storeOf({ students: [{ id: 's1', name: '张三' }] })
    expect(shouldShowHomeSetup(store)).toBe(true)
    const steps = buildHomeSetupSteps(store)
    expect(steps.find(step => step.key === 'students')?.done).toBe(true)
    expect(steps.find(step => step.key === 'profile')?.done).toBe(false)
  })

  it('辅导员端覆盖个人信息、课表、成绩、谈话、待办与备份', () => {
    const steps = buildHomeSetupSteps(storeOf())
    expect(steps.map(step => step.key)).toEqual([
      'profile', 'students', 'timetable', 'scores', 'talk', 'task', 'backup'
    ])
  })

  it('班委端换成单班口径，不出现成绩/课表步骤', () => {
    const store = storeOf({ settings: { cadreWorkspace: { name: '机自 2401', classId: 'c1' } } })
    const steps = buildHomeSetupSteps(store, { singleClass: true })
    expect(steps.map(step => step.key)).toEqual([
      'workspace', 'students', 'attendance', 'talk', 'task', 'backup'
    ])
    expect(steps.find(step => step.key === 'workspace')?.done).toBe(true)
    expect(steps.some(step => step.key === 'scores')).toBe(false)
  })

  it('完成一次备份后备份步骤置为完成', () => {
    const steps = buildHomeSetupSteps(storeOf({
      students: [{ id: 's1' }],
      settings: { lastBackupAt: '2026-10-28T10:00:00.000Z' }
    }))
    expect(steps.find(step => step.key === 'backup')?.done).toBe(true)
  })

  it('全部完成后不再展示', () => {
    const store = storeOf({
      students: [{ id: 's1' }],
      timetable: [{ id: 't1' }],
      scores: [{ id: 'sc1' }],
      talks: [{ id: 'tk1' }],
      tasks: [{ id: 'ta1' }],
      settings: { userName: '孔老师', lastBackupAt: '2026-10-28T10:00:00.000Z' }
    })
    expect(shouldShowHomeSetup(store)).toBe(false)
  })
})
