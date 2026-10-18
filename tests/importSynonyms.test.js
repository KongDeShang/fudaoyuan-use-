import { describe, it, expect } from 'vitest'
import { DATA_SHEETS } from '../src/renderer/src/utils/dataSheets.js'
import { matchImportHeader } from '../src/renderer/src/utils/importAliases.js'

/**
 * 同义词库扩充（批次 D）。
 *
 * 钉住"常见教务叫法"确实认得到：这些都是数据里真会出现、又不该让用户手动对列的表头。
 * 同时也钉住一条**刻意的保守**：像「考生号 / 准考证号」这种**与学号不是一回事**的
 * 列，不塞进 studentNo —— 教务表里常同时有「学号」和「考生号」，两列都映射到
 * studentNo 会互相覆盖。认不出就落到建议层让用户确认，而不是静默写错。
 */

const match = (sheet, header) => matchImportHeader(sheet, {}, header)

describe('扩充后的同义词能被认出', () => {
  it('学生名单：学籍号 / 身份证号码 / 联系电话 / 二级学院 / 户籍地', () => {
    expect(match(DATA_SHEETS.students, '学籍号')).toBe('studentNo')
    expect(match(DATA_SHEETS.students, '身份证号码')).toBe('idCard')
    expect(match(DATA_SHEETS.students, '联系电话')).toBe('phone')
    expect(match(DATA_SHEETS.students, '二级学院')).toBe('department')
    expect(match(DATA_SHEETS.students, '户籍地')).toBe('hukouLocation')
  })

  it('成绩：课程名 / 考试时间', () => {
    expect(match(DATA_SHEETS.scores, '课程名')).toBe('subject')
    expect(match(DATA_SHEETS.scores, '考试时间')).toBe('date')
  })

  it('课表：教师姓名 / 教室号', () => {
    expect(match(DATA_SHEETS.timetable, '教师姓名')).toBe('teacher')
    expect(match(DATA_SHEETS.timetable, '教室号')).toBe('location')
  })

  it('心理摸排：学籍号 / 风险级别', () => {
    expect(match(DATA_SHEETS.psych, '学籍号')).toBe('studentNo')
    expect(match(DATA_SHEETS.psych, '风险级别')).toBe('riskLevel')
  })
})

describe('刻意的保守：不同义的列不硬塞', () => {
  it('考生号 / 准考证号不被静默当成学号', () => {
    expect(match(DATA_SHEETS.students, '考生号')).toBe(null)
    expect(match(DATA_SHEETS.students, '准考证号')).toBe(null)
  })
})
