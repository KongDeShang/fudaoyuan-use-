import { describe, it, expect } from 'vitest'
import { mergeRows } from '../src/renderer/src/utils/importRows.js'
import { DATA_SHEETS, sheetAliases } from '../src/renderer/src/utils/dataSheets.js'
import { mapTable, parseCsvTable } from '../src/renderer/src/utils/importer.js'

const EXTRA_KEYS = [
  'tasks', 'node', 'dorm', 'leave', 'pcontact', 'meeting', 'party',
  'org', 'focus', 'warnhelp', 'safety', 'stay', 'graduate', 'alumni'
]

const STUDENTS = [
  { id: 'stu_1', studentNo: '2024001', name: '张伟', class: '计算机1班' },
  { id: 'stu_2', studentNo: '2024002', name: '李娜', class: '计算机1班' }
]

function rowFor(sheet, overrides = {}) {
  const values = sheet.template.map(col => overrides[col.key] ?? (col.example || (col.required ? '示例' : '')))
  const header = sheet.template.map(col => col.label).join(',')
  return mapTable(sheetAliases(sheet), parseCsvTable(header + '\n' + values.join(','))).rows
}

describe('2026-10-22 补齐的 14 类导入', () => {
  it('每类都有主键、模板和至少一条真实导入路径', () => {
    expect(EXTRA_KEYS).toHaveLength(14)
    for (const key of EXTRA_KEYS) {
      const sheet = DATA_SHEETS[key]
      expect(sheet, key).toBeTruthy()
      expect(sheet.key.length, key + ' 缺主键').toBeGreaterThan(0)
      expect(sheet.template.length, key + ' 缺模板').toBeGreaterThan(0)
      const target = []
      const stat = mergeRows(target, rowFor(sheet), { sheet, students: STUDENTS })
      expect(stat.added, key + ' 没有导入成功：' + JSON.stringify(stat)).toBe(1)
      expect(target).toHaveLength(1)
      expect(target[0].id, key + ' 缺 id').toBeTruthy()
    }
  })

  it('重复导入同一批不翻倍，走更新而不是新增', () => {
    for (const key of EXTRA_KEYS) {
      const sheet = DATA_SHEETS[key]
      const target = []
      mergeRows(target, rowFor(sheet), { sheet, students: STUDENTS })
      const second = mergeRows(target, rowFor(sheet), { sheet, students: STUDENTS })
      expect(second.added, key + ' 重复导入了').toBe(0)
      expect(second.updated, key + ' 没有认回原记录').toBe(1)
      expect(target, key + ' 集合翻倍').toHaveLength(1)
    }
  })

  it('学生类表里找不到人时整行跳过，不留无主记录', () => {
    for (const key of ['leave', 'pcontact', 'party', 'org', 'focus', 'warnhelp', 'safety', 'stay', 'graduate']) {
      const sheet = DATA_SHEETS[key]
      const target = []
      const rows = rowFor(sheet, { studentName: '查无此人', studentNo: '' })
      const stat = mergeRows(target, rows, { sheet, students: STUDENTS, detail: true })
      expect(stat.added, key + ' 留了无主记录').toBe(0)
      expect(stat.skipped, key + ' 没有跳过').toBe(1)
      expect(target).toHaveLength(0)
    }
  })
})
