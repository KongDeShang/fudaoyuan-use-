import { describe, expect, it } from 'vitest'
import {
  buildLargeWorkspace,
  fixtureStats,
  DEFAULT_CLASS_COUNT,
  DEFAULT_STUDENT_COUNT
} from './fixtures/largeWorkspace.mjs'
import { BACKUP_COLLECTIONS } from '../src/renderer/src/utils/backup.js'
import { parseCsvTable, mapRows } from '../src/renderer/src/utils/importer.js'
import { mergeStudents } from '../src/renderer/src/utils/studentImport.js'
import { readFileSync } from 'node:fs'

describe('large workspace fixture', () => {
  it('builds 300 students across 8 classes with thousands of related records', () => {
    const data = buildLargeWorkspace()
    const stats = fixtureStats(data)

    expect(stats.students).toBe(DEFAULT_STUDENT_COUNT)
    expect(stats.classes).toBe(DEFAULT_CLASS_COUNT)
    expect(stats.attendance).toBe(3000)
    expect(stats.scores).toBe(1800)
    expect(stats.talks).toBe(600)
    expect(stats.tasks).toBe(600)
    expect(stats.focus + stats.psych + stats.warnhelp).toBe(600)
    expect(stats.logs).toBe(800)
    expect(stats.records).toBeGreaterThan(7000)
  })

  it('is deterministic for the same seed', () => {
    const first = buildLargeWorkspace({ seed: 42 })
    const second = buildLargeWorkspace({ seed: 42 })
    expect(first).toEqual(second)
  })

  it('contains every backup collection in a loadable shape', () => {
    const data = buildLargeWorkspace({ studentCount: 24, classCount: 4 })
    for (const key of BACKUP_COLLECTIONS) {
      expect(Array.isArray(data[key]), key).toBe(true)
    }
    expect(data.settings).toBeTypeOf('object')
    expect(data.custom).toBeTypeOf('object')
    expect(data.seatPlan).toBeTypeOf('object')
  })

  it('keeps every relationship on an existing student id', () => {
    const data = buildLargeWorkspace()
    const ids = new Set(data.students.map(s => s.id))
    for (const key of ['attendance', 'scores', 'talks', 'tasks', 'focus', 'psych', 'warnhelp']) {
      expect(data[key].every(record => ids.has(record.studentId)), key).toBe(true)
    }
  })

  it('contains no realistic identity card numbers or public email domains', () => {
    const raw = JSON.stringify(buildLargeWorkspace({ studentCount: 40, classCount: 4 }))
    expect(raw).not.toMatch(/\b\d{17}[\dXx]\b/)
    expect(raw).not.toMatch(/@(qq|163|126|gmail)\./i)
    expect(raw).toContain('@example.invalid')
  })

  it('can import a deterministic 300-row roster through the real importer', () => {
    const data = buildLargeWorkspace()
    const csv = [
      '学号,姓名,性别,班级,专业,院系,手机号,学籍状态',
      ...data.students.map(s => [
        s.studentNo, s.name, s.gender, s.class, s.major, s.department, s.phone, s.status
      ].join(','))
    ].join('\n')
    const table = parseCsvTable(csv)
    const mapped = mapRows(
      ['studentNo', 'name', 'gender', 'class', 'major', 'department', 'phone', 'status'],
      table
    )
    const target = []
    const stat = mergeStudents(target, mapped.rows, { lines: mapped.lines })
    expect(stat.added).toBe(300)
    expect(stat.updated).toBe(0)
    expect(stat.skipped).toBe(0)
    expect(target).toHaveLength(300)
  })

  it('long-list views keep incremental rendering rather than mounting every row', () => {
    const students = readFileSync(
      new URL('../src/renderer/src/views/Students.vue', import.meta.url),
      'utf8'
    )
    const incremental = readFileSync(
      new URL('../src/renderer/src/utils/useIncrementalList.js', import.meta.url),
      'utf8'
    )
    const logs = readFileSync(
      new URL('../src/renderer/src/views/Logs.vue', import.meta.url),
      'utf8'
    )
    // B-9：学生页只剩名单分页，长列表仍按 50 人分页而不是一次挂满。
    expect(students).toContain('const LIST_PAGE_SIZE = 50')
    expect(students).toContain(':page-size="LIST_PAGE_SIZE"')
    expect(students).not.toContain('CARD_PAGE_SIZE')
    expect(students).not.toContain('useIncrementalList')
    expect(incremental).toContain('IntersectionObserver')
    expect(logs).toContain('<VirtualList')
  })
})
