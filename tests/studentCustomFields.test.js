import { describe, it, expect } from 'vitest'
import {
  customFieldsOf,
  addCustomField,
  stageCustomFields,
  removeUnusedCustomFields
} from '../src/renderer/src/utils/studentCustomFields.js'
import { mergeRows } from '../src/renderer/src/utils/importRows.js'
import { DATA_SHEETS, sheetAliases } from '../src/renderer/src/utils/dataSheets.js'
import { parseCsvTable, mapTable, exportStudentsCsv } from '../src/renderer/src/utils/importer.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 批次 B · 学生自定义字段（全文本第一版）。
 *
 * 三件事各钉一次：
 *   ① 定义表：中文名与 key 分开，同名复用，结构坏了不炸；
 *   ② 导入：认不出的列批成字段后，值落到 student.customFields，再导一遍是**更新**；
 *   ③ 导出：自定义字段跟着名单导出（列名 = 中文名），值取自 customFields。
 */

describe('自定义字段定义表', () => {
  it('customFieldsOf：结构不对 / 没有 → 空数组', () => {
    expect(customFieldsOf(null)).toEqual([])
    expect(customFieldsOf({})).toEqual([])
    expect(customFieldsOf({ studentCustomFields: 'bad' })).toEqual([])
    expect(customFieldsOf({ studentCustomFields: [{ key: '', label: '特长' }] })).toEqual([])
  })

  it('addCustomField：生成 key + 中文名，并返回新 settings', () => {
    const { settings, field } = addCustomField({}, '特长')
    expect(field.key).toMatch(/^cf_/)
    expect(field.label).toBe('特长')
    expect(customFieldsOf(settings)).toEqual([{ key: field.key, label: '特长' }])
    // 原对象不动（不可变）
    expect(settings).not.toBe({})
  })

  it('同名再批一次 → 复用，不重复建两个长得一样的字段', () => {
    const first = addCustomField({}, '特长')
    const second = addCustomField(first.settings, '特长')
    expect(second.field.key).toBe(first.field.key)
    expect(customFieldsOf(second.settings)).toHaveLength(1)
  })
})

describe('导入：新列批成自定义字段后落到 customFields', () => {
  const SHEET = DATA_SHEETS.students
  const HEAD = '学号,姓名,班级,特长'
  // 「特长」认不出（学生的同义词表里没有它）→ 在对话框里被批成 cf_xxx 后，
  // 这里模拟"用户已经把这一列指到 cf_xxx"的那一步。
  const rowsOf = (lines) => mapTable(
    { ...sheetAliases(SHEET), cf_tc: ['特长'] },
    parseCsvTable(lines.join('\n'))
  )

  it('新列的值进入 student.customFields，而不是顶层或丢掉', () => {
    const students = []
    const stat = mergeRows(students, rowsOf([HEAD, '2024001,张三,计科1班,篮球']).rows,
      { sheet: SHEET })

    expect(stat).toMatchObject({ added: 1, skipped: 0 })
    expect(students[0].customFields.cf_tc).toBe('篮球')
    expect('cf_tc' in students[0]).toBe(false)
    expect(students[0].name).toBe('张三')
  })

  it('再导一遍同一个人 → 更新自定义字段的值，不堆两个人', () => {
    const students = []
    const first = rowsOf([HEAD, '2024001,张三,计科1班,篮球']).rows
    mergeRows(students, first, { sheet: SHEET })
    const idBefore = students[0].id

    const second = mergeRows(students, rowsOf([HEAD, '2024001,张三,计科1班,田径']).rows, { sheet: SHEET })
    expect(second).toMatchObject({ added: 0, updated: 1 })
    expect(students).toHaveLength(1)
    expect(students[0].id).toBe(idBefore)
    expect(students[0].customFields.cf_tc).toBe('田径')
  })
})

describe('导出：自定义字段跟着名单走', () => {
  it('exportStudentsCsv 带出自定义字段这一列，列名是中文名、值是 customFields 里的值', () => {
    const settings = { studentCustomFields: [{ key: 'cf_tc', label: '特长' }] }
    const students = [{
      studentNo: '2024001', name: '张三', class: '计科1班', customFields: { cf_tc: '篮球' }
    }]
    const csv = exportStudentsCsv(students, false, settings)
    expect(csv).toContain('特长')
    expect(csv).toContain('篮球')

    // 导出 → 解析，列能认回 cf_tc（同义词表里挂上了这个中文名）
    const { rows } = mapTable(
      { ...sheetAliases(DATA_SHEETS.students), cf_tc: ['特长'] },
      parseCsvTable(csv)
    )
    expect(rows[0].cf_tc).toBe('篮球')
    expect(rows[0].studentNo).toBe('2024001')
  })
})

describe('接线（源码级）', () => {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

  it('ImportDialog：认不出的列统一审批，且只在学生这张表出现', () => {
    const src = read('src/renderer/src/components/import/ImportDialog.vue')
    expect(src).toContain('统一确认新字段')
    expect(src).toContain('sheet?.allowNewFields')
    expect(src).toContain('stageCustomFields')
    expect(src).toContain('customFieldsOf')
    expect(src).toContain('openNewFieldReview')
    expect(src).toContain('confirmNewFields')
  })

  it('学生这张表声明了 allowNewFields（其余表不声明）', () => {
    expect(DATA_SHEETS.students.allowNewFields).toBe(true)
    for (const key of ['scores', 'timetable', 'psych', 'talks', 'attendance', 'discipline']) {
      expect(DATA_SHEETS[key].allowNewFields, `${key} 不该开自定义字段`).toBeUndefined()
    }
  })

  it('Students.vue：表单渲染、编辑归位、导出列都读到自定义字段', () => {
    const src = read('src/renderer/src/views/Students.vue')
    expect(src).toContain('customFieldsOf')
    expect(src).toContain('customFieldDefs')
    expect(src).toMatch(/\.\.\.customFieldDefs\.value\.map\(f => \(\{ key: f\.key, label: f\.label, type: 'input' \}\)\)/)
    expect(src).toMatch(/mapUpdate: \(data, record\)/)
    expect(src).toContain('record.customFields')
    expect(src).toMatch(/\.\.\.customFieldDefs\.value\.map\(f => f\.label\)/)
    expect(src).toMatch(/\.\.\.customFieldDefs\.value\.map\(f => \(s\.customFields && s\.customFields\[f\.key\]\) \|\| ''\)/)
  })
})

describe('导入暂存与撤销生命周期', () => {
  it('stageCustomFields 不修改原 settings，取消导入不会留下字段', () => {
    const base = { studentCustomFields: [{ key: 'cf_old', label: '旧字段' }] }
    const staged = stageCustomFields(base, ['特长', '兴趣'])
    expect(base.studentCustomFields).toHaveLength(1)
    expect(staged.settings.studentCustomFields).toHaveLength(3)
    expect(staged.fields.map(f => f.label)).toEqual(['特长', '兴趣'])
    expect(staged.createdKeys).toHaveLength(2)
  })

  it('撤销导入时回收无人引用的新字段，保留仍被手工填过值的字段', () => {
    const settings = {
      studentCustomFields: [
        { key: 'cf_a', label: '特长' },
        { key: 'cf_b', label: '兴趣' }
      ]
    }
    const students = [
      { id: 's1', customFields: { cf_a: '' } },
      { id: 's2', customFields: { cf_b: '篮球' } }
    ]
    const r = removeUnusedCustomFields(settings, students, ['cf_a', 'cf_b'])
    expect(r.removed).toEqual(['cf_a'])
    expect(r.kept).toEqual(['cf_b'])
    expect(customFieldsOf(r.settings).map(f => f.key)).toEqual(['cf_b'])
  })
})
