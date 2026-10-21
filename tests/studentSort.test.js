import { describe, expect, it } from 'vitest'
import {
  compareStudentsByNo,
  sortStudentNamesByNo,
  sortStudentsByNo
} from '../src/renderer/src/utils/studentSort.js'

describe('学生默认排序：学号自然序升序', () => {
  const students = [
    { id: 's10', name: '赵六', studentNo: '2024010' },
    { id: 's2', name: '李四', studentNo: '2024002' },
    { id: 'smissing', name: '周八', studentNo: '' },
    { id: 's1', name: '张三', studentNo: '2024001' },
    { id: 'sa2', name: '王五', studentNo: '2024A2' },
    { id: 'sa10', name: '孙七', studentNo: '2024A10' }
  ]

  it('数字段按数值而非字符串比较，缺学号的排在最后', () => {
    expect(sortStudentsByNo(students).map(s => s.name)).toEqual([
      '张三', '李四', '赵六', '王五', '孙七', '周八'
    ])
  })

  it('不修改调用方传进来的数组', () => {
    const before = students.map(s => s.name)
    sortStudentsByNo(students)
    expect(students.map(s => s.name)).toEqual(before)
  })

  it('同名时按学号决定先后，学号相同再按姓名稳定兜底', () => {
    const sameName = [
      { id: 'b', name: '张三', studentNo: '2024003' },
      { id: 'a', name: '张三', studentNo: '2024001' }
    ]
    expect(sortStudentsByNo(sameName).map(s => s.id)).toEqual(['a', 'b'])
    expect(compareStudentsByNo(
      { name: '甲', studentNo: '' },
      { name: '乙', studentNo: '' }
    )).toBeLessThan(0)
  })

  it('只有姓名时也能按档案学号排序，未知姓名仍排在最后', () => {
    expect(sortStudentNamesByNo(students, ['周八', '孙七', '张三', '校外学生'])).toEqual([
      '张三', '孙七', '校外学生', '周八'
    ])
  })
})
