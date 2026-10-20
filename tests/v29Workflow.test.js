import { describe, expect, it, vi } from 'vitest'
import { buildLargeWorkspace } from './fixtures/largeWorkspace.mjs'
import { BACKUP_COLLECTIONS, BACKUP_OBJECTS, analyzeBackup } from '../src/renderer/src/utils/backup.js'
import { clearDemoData, generateDemoData, hasDemoData } from '../src/renderer/src/utils/demo.js'
import { buildStudentProfile } from '../src/renderer/src/utils/studentProfile.js'
import { scanAlerts } from '../src/renderer/src/utils/alertRules.js'

function emptyStore() {
  const store = { settings: {}, markDirty: vi.fn() }
  for (const key of BACKUP_COLLECTIONS) store[key] = []
  for (const key of BACKUP_OBJECTS) store[key] = {}
  return store
}

describe('v2.9 真实工作流闭环', () => {
  it('演示数据生成 → 浏览 → 清除后回到正式空库', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const store = emptyStore()
    generateDemoData(store, { studentCount: 24 })
    expect(store.students.length).toBe(24)
    expect(hasDemoData(store)).toBe(true)

    const cleared = clearDemoData(store)
    expect(cleared.total).toBeGreaterThan(0)
    expect(store.students).toEqual([])
    expect(hasDemoData(store)).toBe(false)
  })

  it('正式名单 → 学生 360 档案 → 谈话 → 预警 → 备份体检走同一份数据', () => {
    const store = buildLargeWorkspace()
    const student = store.students[0]
    const profile = buildStudentProfile(student, store)
    expect(profile.student.id).toBe(student.id)
    expect(profile.records.talks.length).toBeGreaterThan(0)

    store.talks.push({
      id: 'workflow-talk',
      studentId: student.id,
      studentName: student.name,
      date: '2026-10-20',
      topic: '学业情况',
      content: '工作流验收谈话',
      assessment: '状态平稳',
      measures: '继续跟进'
    })
    const refreshed = buildStudentProfile(student, store)
    expect(refreshed.records.talks.some(t => t.id === 'workflow-talk')).toBe(true)

    const alerts = scanAlerts(store, { now: Date.parse('2026-10-20T10:00:00+08:00') })
    expect(Array.isArray(alerts)).toBe(true)

    const backup = JSON.parse(JSON.stringify(store))
    const report = analyzeBackup(backup)
    expect(report.missing).toEqual([])
    expect(report.stats.students).toBe(300)
    expect(report.total).toBeGreaterThan(7000)
  })
})
