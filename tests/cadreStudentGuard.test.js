import { describe, it, expect } from 'vitest'
import { cadreStudentSaveCheck } from '../src/renderer/src/utils/cadreStudentGuard.js'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

describe('班委端「学生必须来自本班名册」校验（C）', () => {
  const roster = [
    { name: '张三', studentNo: '2024001' },
    { name: '李四', studentNo: '2024002' }
  ]

  it('辅导员端（非单班）不拦', () => {
    expect(cadreStudentSaveCheck({ singleClass: false, roster: [], studentName: '路人' })).toEqual({ ok: true })
  })

  it('名册为空：提示先建名册', () => {
    const r = cadreStudentSaveCheck({ singleClass: true, roster: [], studentName: '张三', boundClass: '机械2401班' })
    expect(r.ok).toBe(false)
    expect(r.message).toContain('学生名册')
  })

  it('名册外的名字：提示不在名册', () => {
    const r = cadreStudentSaveCheck({ singleClass: true, roster, studentName: '王五', boundClass: '机械2401班' })
    expect(r.ok).toBe(false)
    expect(r.message).toContain('王五')
    expect(r.message).toContain('名册')
  })

  it('按姓名或学号命中名册即放行', () => {
    expect(cadreStudentSaveCheck({ singleClass: true, roster, studentName: '张三' })).toEqual({ ok: true })
    expect(cadreStudentSaveCheck({ singleClass: true, roster, studentName: '张同学', studentNo: '2024001' })).toEqual({ ok: true })
  })

  it('姓名为空交给表单必填校验，这里不拦', () => {
    expect(cadreStudentSaveCheck({ singleClass: true, roster, studentName: '' })).toEqual({ ok: true })
  })
})

describe('接线守卫（C）', () => {
  it('学业预警保存前接入 cadreStudentSaveCheck', () => {
    const src = readFileSync(fileURLToPath(new URL('../src/renderer/src/views/Warnhelp.vue', import.meta.url)), 'utf8')
    expect(src).toContain("from '../utils/cadreStudentGuard'")
    expect(src).toContain('@submit="submitWarnhelp"')
    expect(src).toContain('cadreStudentSaveCheck({')
  })
})
