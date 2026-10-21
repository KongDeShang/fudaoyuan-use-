import { describe, it, expect } from 'vitest'
import { resolveStudent } from '../src/renderer/src/utils/studentRelation'

/**
 * T3-C2：姓名只做显示，关联必须解析到唯一 studentId。
 * 同名多命中返回 ambiguous，调用方必须让用户选人，不能取第一条。
 */
describe('resolveStudent', () => {
  const students = [
    { id: 's1', name: '张伟' },
    { id: 's2', name: '李娜' },
    { id: 's3', name: '张伟' }
  ]

  it('唯一命中的姓名 → valid + id', () => {
    expect(resolveStudent('李娜', students)).toMatchObject({ status: 'valid', count: 1, student: { id: 's2' } })
  })

  it('同名多命中 → ambiguous，不返回学生', () => {
    const r = resolveStudent('张伟', students)
    expect(r.status).toBe('ambiguous')
    expect(r.count).toBe(2)
    expect(r.student).toBeNull()
  })

  it('找不到 / 空姓名 → missing', () => {
    expect(resolveStudent('查无此人', students).status).toBe('missing')
    expect(resolveStudent('', students).status).toBe('missing')
  })

  it('姓名两端空白按 trim 后匹配', () => {
    expect(resolveStudent('  李娜  ', students).status).toBe('valid')
  })
})
