import { describe, it, expect } from 'vitest'
import { lockRowsToClass } from '../src/renderer/src/utils/importClassScope.js'

describe('学生名单单班导入范围', () => {
  it('空班级自动归入当前绑定班', () => {
    const result = lockRowsToClass(
      [{ name: '张三', class: '' }, { name: '李四' }],
      [{ line: 2 }, { line: 3 }],
      '机械2401班'
    )
    expect(result.rows).toEqual([
      { name: '张三', class: '机械2401班' },
      { name: '李四', class: '机械2401班' }
    ])
    expect(result.errors).toEqual([])
  })

  it('明确写了其他班级的行在写入前被拒绝，不静默改写', () => {
    const result = lockRowsToClass(
      [{ name: '张三', class: '机械2402班' }, { name: '李四', class: '机械2401班' }],
      [{ line: 2 }, { line: 3 }],
      '机械2401班'
    )
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].name).toBe('李四')
    expect(result.errors).toEqual([{
      line: 2,
      reason: '班级「机械2402班」不属于当前工作区「机械2401班」'
    }])
  })

  it('没有绑定班时保持原表不变', () => {
    const rows = [{ name: '张三', class: '计算机1班' }]
    const result = lockRowsToClass(rows, [{ line: 2 }], '')
    expect(result.rows).toEqual(rows)
    expect(result.errors).toEqual([])
  })
})
