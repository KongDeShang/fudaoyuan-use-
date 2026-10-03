import { describe, it, expect } from 'vitest'
import { buildScoreIndex, scoreRecsOf } from '../src/renderer/src/utils/scoreIndex.js'

/**
 * 索引必须与它替换掉的线性查找**逐条等价**。
 *
 * 这类"只是为了快"的重构最容易出事：查询结果少一条、多条、或顺序变了，
 * 界面上不会报错，只会悄悄换一个数字 —— 而成绩页上每个数字都有人当真。
 * 所以这里除了索引自己的行为，还有一组"和 filter 对拍"的用例。
 */

const SCORES = [
  { studentName: '张伟', subject: '高数', examName: '2025-2026学年第一学期期末考试', score: '58', credit: '4', fullScore: '100' },
  { studentName: '李娜', subject: '高数', examName: '2025-2026学年第一学期期末考试', score: '91', credit: '4', fullScore: '100' },
  { studentName: '张伟', subject: '高数', examName: '2025-2026学年第二学期期末考试', score: '77', credit: '4', fullScore: '100' },
  { studentName: '张伟', subject: '英语', examName: '2025-2026学年第一学期期末考试', score: '64', credit: '2', fullScore: '100' },
  { studentName: '', subject: '无主的记录', examName: '2025-2026学年第一学期期末考试', score: '60' },
  { subject: '压根没有姓名字段', score: '60' },
  { studentName: '李娜', subject: '高数', examName: '2023-2024学年第一学期期末考试', score: '85', credit: '4', fullScore: '100' }
]

describe('buildScoreIndex', () => {
  it('按姓名分组，同一个人内部保持原表顺序', () => {
    const idx = buildScoreIndex(SCORES)
    expect(idx.get('张伟').map(r => r.examName)).toEqual([
      '2025-2026学年第一学期期末考试',
      '2025-2026学年第二学期期末考试',
      '2025-2026学年第一学期期末考试'
    ])
    expect(idx.get('张伟').map(r => r.subject)).toEqual(['高数', '高数', '英语'])
    expect(idx.get('李娜')).toHaveLength(2)
  })

  it('姓名为空 / 缺失的记录不进索引（原筛选条件永远匹配不上它们）', () => {
    const idx = buildScoreIndex(SCORES)
    expect(idx.has('')).toBe(false)
    expect(idx.has(undefined)).toBe(false)
    expect([...idx.keys()].sort()).toEqual(['张伟', '李娜'])
  })

  it('空表 / null 也能建，不抛', () => {
    expect(buildScoreIndex([]).size).toBe(0)
    expect(buildScoreIndex(null).size).toBe(0)
    expect(buildScoreIndex(undefined).size).toBe(0)
  })
})

describe('scoreRecsOf', () => {
  it('查不到这个人时返回空数组（不是 undefined —— 调用方直接 .length）', () => {
    const idx = buildScoreIndex(SCORES)
    expect(scoreRecsOf(idx, '查无此人', '')).toEqual([])
    expect(scoreRecsOf(idx, '张伟', '').length).toBe(3)
  })

  it('限定学期时做子串匹配', () => {
    const idx = buildScoreIndex(SCORES)
    expect(scoreRecsOf(idx, '张伟', '2025-2026学年第一学期')).toHaveLength(2)
    expect(scoreRecsOf(idx, '张伟', '2025-2026学年第二学期')).toHaveLength(1)
    // 传片段也认，与原 `.includes(sem)` 一致
    expect(scoreRecsOf(idx, '张伟', '第二学期')).toHaveLength(1)
  })

  it('examName 缺失时不会把整个索引炸掉', () => {
    const idx = buildScoreIndex([{ studentName: '甲' }, { studentName: '甲', examName: 'X' }])
    expect(scoreRecsOf(idx, '甲', 'X')).toHaveLength(1)
  })
})

describe('与线性查找对拍：索引化重构不许改结果', () => {
  const names = ['张伟', '李娜', '查无此人']
  const sems = ['', '2025-2026学年第一学期', '2025-2026学年第二学期', '2019-2020学年第一学期']

  it('任何 (姓名, 学期) 组合下，索引结果与全表过滤逐条相同', () => {
    const idx = buildScoreIndex(SCORES)
    for (const name of names) {
      for (const sem of sems) {
        // 这就是被替换掉的那两行，原样抄在这里当基准
        let expected = SCORES.filter(r => r.studentName === name)
        if (sem) expected = expected.filter(r => (r.examName || '').includes(sem))
        expect(scoreRecsOf(idx, name, sem)).toEqual(expected)
      }
    }
  })

  it('不限定学期时返回的是索引内部的数组（调用方只读，不能靠改它影响别人）', () => {
    const idx = buildScoreIndex(SCORES)
    const a = scoreRecsOf(idx, '张伟', '')
    expect(a).toBe(idx.get('张伟'))
    expect(a).toEqual(SCORES.filter(r => r.studentName === '张伟'))
  })

  /**
   * **唯一一处刻意的差异**，写下来免得以后被当成 bug"修"回去。
   *
   * 原来用 `filter(r => r.studentName === name)`：当 name 是空串时，它会把所有
   * **没有姓名的**成绩记录都捞出来（`'' === ''`）。索引不建空名这一桶，所以返回空。
   *
   * 上层永远不该拿着空姓名来查成绩（`Scores.vue` 的姓名来自学生档案），
   * 真发生了也是输入有问题，此时"捞出一堆无主记录"比"返回空"危险得多。
   */
  it('姓名为空串时返回空数组，不去捞"无主的成绩记录"（与原 filter 的唯一差异）', () => {
    const idx = buildScoreIndex(SCORES)
    expect(SCORES.filter(r => r.studentName === '')).toHaveLength(1) // 原行为会捞到 1 条
    expect(scoreRecsOf(idx, '', '')).toEqual([])
  })
})
