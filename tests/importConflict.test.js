import { describe, it, expect } from 'vitest'
import {
  analyzeStudentImportConflicts,
  resolveConflictRows
} from '../src/renderer/src/utils/studentImport'

const students = [
  { id: 's1', studentNo: '2024001', name: '张伟', class: '计算机1班' },
  { id: 's2', studentNo: '2024002', name: '李娜', class: '计算机1班' },
  { id: 's3', studentNo: '2024003', name: '李娜', class: '计算机2班' }
]

describe('学生导入：冲突识别与逐条处理', () => {
  it('同一学号但姓名/班级变了，标成学生冲突', () => {
    const rows = [{ studentNo: '2024001', name: '张伟伟', class: '计算机1班' }]
    const list = analyzeStudentImportConflicts(students, rows, { lines: [2] })
    expect(list).toHaveLength(1)
    expect(list[0].kind).toBe('student-no')
    expect(list[0].line).toBe(2)
    expect(list[0].reason).toContain('2024001')
  })

  it('同名学生分布在不同班、文件里没学号，标成同名冲突', () => {
    const rows = [{ name: '李娜', class: '计算机3班' }]
    const list = analyzeStudentImportConflicts(students, rows, { lines: [3] })
    expect(list).toHaveLength(1)
    expect(list[0].kind).toBe('same-name')
    expect(list[0].reason).toContain('2 个')
    expect(list[0].resolvable).toBe(false)
  })

  it('同一份文件里同一学生出现两次，第二行标成重复行', () => {
    const rows = [
      { studentNo: '2024099', name: '王芳', class: '计算机1班' },
      { studentNo: '2024099', name: '王芳', class: '计算机1班' }
    ]
    const list = analyzeStudentImportConflicts(students, rows, { lines: [2, 3] })
    expect(list).toHaveLength(1)
    expect(list[0].kind).toBe('duplicate-row')
    expect(list[0].line).toBe(3)
    expect(list[0].reason).toContain('第 2 行')
  })

  it('正常更新不产生冲突（学号、姓名、班级都没变）', () => {
    const rows = [{ studentNo: '2024001', name: '张伟', class: '计算机1班', phone: '13800000000' }]
    expect(analyzeStudentImportConflicts(students, rows, { lines: [2] })).toEqual([])
  })

  it('冲突行默认跳过；明确选「按文件更新」才保留', () => {
    const rows = [
      { studentNo: '2024001', name: '张伟伟', class: '计算机1班' },
      { studentNo: '2024004', name: '赵敏', class: '计算机1班' }
    ]
    const lines = [2, 3]
    const conflicts = analyzeStudentImportConflicts(students, rows, { lines })
    const key = conflicts[0].key

    const skipped = resolveConflictRows(rows, lines, conflicts, {})
    expect(skipped.rows).toEqual([rows[1]])
    expect(skipped.skipped).toHaveLength(1)

    const overwritten = resolveConflictRows(rows, lines, conflicts, { [key]: 'overwrite' })
    expect(overwritten.rows).toEqual(rows)
    expect(overwritten.skipped).toHaveLength(0)
  })

  it('无法确认是哪一个同名学生的冲突，即使选覆盖也仍然跳过', () => {
    const rows = [{ name: '李娜', class: '计算机3班' }]
    const lines = [2]
    const conflicts = analyzeStudentImportConflicts(students, rows, { lines })
    const result = resolveConflictRows(rows, lines, conflicts, { [conflicts[0].key]: 'overwrite' })
    expect(result.rows).toEqual([])
    expect(result.skipped).toHaveLength(1)
  })
})
