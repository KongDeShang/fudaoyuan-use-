import { describe, it, expect } from 'vitest'
import {
  clearAliases,
  matchImportHeader,
  matchImportHeaderDetailed,
  rememberAlias,
  userAliasesOf
} from '../src/renderer/src/utils/importAliases.js'
import { DATA_SHEETS } from '../src/renderer/src/utils/dataSheets.js'

/**
 * 记忆同义词（批次 A）。
 *
 * 用户亲手确认过的"新叫法 → 已有字段"要能被记住、精确优先于内置同义词、
 * 并且可清除。这里全走纯函数，不碰组件。
 */

const STUDENTS = DATA_SHEETS.students

describe('userAliasesOf：读取形状', () => {
  it('没有 / 结构损坏时返回空对象，不抛', () => {
    expect(userAliasesOf(undefined, 'students')).toEqual({})
    expect(userAliasesOf({}, 'students')).toEqual({})
    expect(userAliasesOf({ importAliases: null }, 'students')).toEqual({})
    expect(userAliasesOf({ importAliases: { students: 'x' } }, 'students')).toEqual({})
  })

  it('只取该 collection 那一份，且只留非空数组', () => {
    const settings = { importAliases: { students: { studentNo: ['学籍号'], name: [] }, scores: { subject: ['科目名'] } } }
    expect(userAliasesOf(settings, 'students')).toEqual({ studentNo: ['学籍号'] })
    expect(userAliasesOf(settings, 'scores')).toEqual({ subject: ['科目名'] })
  })
})

describe('rememberAlias / clearAliases：不可变写入', () => {
  it('记住一条，且大小写 / 首尾空白不重复记', () => {
    const s1 = rememberAlias({}, 'students', 'studentNo', '学籍号')
    expect(s1.importAliases.students.studentNo).toEqual(['学籍号'])

    const s2 = rememberAlias(s1, 'students', 'studentNo', '  学籍号 ')
    expect(s2.importAliases.students.studentNo).toHaveLength(1)

    const s3 = rememberAlias(s2, 'students', 'studentNo', ' 学籍号')
    expect(s3.importAliases.students.studentNo).toHaveLength(1)
  })

  it('返回新对象，不改传入的 settings；也不动别的 collection', () => {
    const base = { importAliases: { scores: { subject: ['科目名'] } } }
    const next = rememberAlias(base, 'students', 'studentNo', '学籍号')
    expect(next).not.toBe(base)
    expect(base.importAliases.students).toBeUndefined()
    expect(next.importAliases.scores.subject).toEqual(['科目名'])
  })

  it('clearAliases 只清目标 collection', () => {
    const settings = { importAliases: { students: { studentNo: ['学籍号'] }, scores: { subject: ['科目名'] } } }
    const next = clearAliases(settings, 'students')
    expect(next.importAliases.students).toBeUndefined()
    expect(next.importAliases.scores.subject).toEqual(['科目名'])
  })
})

describe('matchImportHeader：用户精确优先、内置兜底', () => {
  it('记住的新叫法精确命中已有字段', () => {
    const settings = rememberAlias({}, 'students', 'studentNo', '学籍号')
    expect(matchImportHeader(STUDENTS, settings, '学籍号')).toBe('studentNo')
  })

  it('用户确认过的字段优先于内置同义词（「电话」被用户指给家长电话）', () => {
    // 内置同义词里「电话」是学生本人手机号（phone）
    expect(matchImportHeader(STUDENTS, {}, '电话')).toBe('phone')
    const settings = rememberAlias({}, 'students', 'parentPhone', '电话')
    expect(matchImportHeader(STUDENTS, settings, '电话')).toBe('parentPhone')
  })

  it('没有记住过就回落内置 matchIn（完全相等 / 括号提取等照旧）', () => {
    expect(matchImportHeader(STUDENTS, {}, '学生姓名')).toBe('name')
    expect(matchImportHeader(STUDENTS, {}, '学生姓名（必填）')).toBe('name')
  })

  it('表头空串 / 未映射时返回 null', () => {
    expect(matchImportHeader(STUDENTS, {}, '')).toBe(null)
    expect(matchImportHeader(STUDENTS, {}, '一个完全陌生的列')).toBe(null)
  })
})

describe('matchImportHeaderDetailed：给映射预览说明依据', () => {
  it('内置精确命中、包含匹配、记住的叫法各有来源', () => {
    expect(matchImportHeaderDetailed(STUDENTS, {}, '学号').method).toBe('exact')
    expect(matchImportHeaderDetailed(STUDENTS, {}, '学生姓名（必填）').method).toBe('exact')
    expect(matchImportHeaderDetailed(STUDENTS, {}, '学生姓名备注').method).toBe('contains')
    const settings = rememberAlias({}, 'students', 'studentNo', '学籍号')
    expect(matchImportHeaderDetailed(STUDENTS, settings, '学籍号')).toMatchObject({
      field: 'studentNo',
      method: 'remembered'
    })
  })

  it('陌生列只给候选，不自动落成字段', () => {
    const r = matchImportHeaderDetailed(STUDENTS, {}, '学籍码')
    expect(r.field).toBe('')
    expect(r.method).toBe('suggested')
    expect(r.suggestion.field).toBe('studentNo')
  })

  it('完全陌生且没有可信候选时明确标 unmatched', () => {
    const r = matchImportHeaderDetailed(STUDENTS, {}, '火星殖民计划')
    expect(r).toEqual({ field: '', method: 'unmatched', suggestion: null })
  })
})
