// @ts-check
import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { compareStudentsByNo, sortStudentsByNo } from '../src/renderer/src/utils/studentSort.js'

/**
 * P4-5 · 学生排序属性测试（fast-check）。
 *
 * 排序是「学生列表默认按学号升序」的底座（宿舍卡片、名单、成绩名次都靠它），
 * 学号可能带字母、前导零、缺失。手写用例穷尽不了这些组合，所以用属性钉三件事：
 *   ① 排序不丢人、不造人（多集不变）；
 *   ② 排序结果对比较器**单调**（相邻两两不逆序）；
 *   ③ 比较器反对称（a<b 则不可能 b<a）。
 */

const studentArb = fc.record({
  id: fc.string({ minLength: 0, maxLength: 8 }),
  name: fc.string({ minLength: 0, maxLength: 8 }),
  studentNo: fc.oneof(
    fc.string({ minLength: 0, maxLength: 6 }),
    fc.array(fc.constantFrom('0', '1', '9', 'A', 'a', '中'), { maxLength: 8 }).map(chars => chars.join(''))
  )
})

describe('学生排序属性测试（fast-check）', () => {
  it('排序不丢人、不造人，且结果单调（相邻两两不逆序）', () => {
    fc.assert(fc.property(fc.array(studentArb, { maxLength: 60 }), (students) => {
      const sorted = sortStudentsByNo(students)
      expect(sorted.length).toBe(students.length)
      // 多集不变：按 id 计数，排序前后一一对应
      const count = (list) => list.reduce((m, s) => {
        const k = String(s.id ?? '')
        m.set(k, (m.get(k) || 0) + 1)
        return m
      }, new Map())
      expect(count(sorted)).toEqual(count(students))
      // 单调：任何相邻两对都不逆序
      for (let i = 1; i < sorted.length; i += 1) {
        expect(compareStudentsByNo(sorted[i - 1], sorted[i]) <= 0).toBe(true)
      }
    }))
  })

  it('比较器反对称：a<b 时不可能 b<a', () => {
    fc.assert(fc.property(studentArb, studentArb, (a, b) => {
      const ab = compareStudentsByNo(a, b)
      const ba = compareStudentsByNo(b, a)
      expect(Math.sign(ab)).toBe(-Math.sign(ba))
      expect(ab === 0).toBe(ba === 0)
    }))
  })

  it('排两次幂等：结果与原数组引用无关、且稳定', () => {
    fc.assert(fc.property(fc.array(studentArb, { maxLength: 30 }), (students) => {
      const once = sortStudentsByNo(students)
      const twice = sortStudentsByNo(once)
      expect(twice.map(s => s.id)).toEqual(once.map(s => s.id))
    }))
  })
})
