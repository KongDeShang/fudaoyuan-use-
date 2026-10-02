import { describe, it, expect } from 'vitest'
import { computeScoreStats, toNum } from '../src/renderer/src/utils/scoreStats.js'

/**
 * 成绩统计。
 *
 * 这个文件的头号用例是回归 `1.8757539374976916e+98`：
 * 演示数据把分数存成字符串（`demo.js: String(randInt(45, 98))`），导入的表格
 * 也一律是字符串，而旧写法 `reduce((acc, s) => acc + (s.score || 0), 0)` 的 acc
 * 初值是数字 0 —— 于是 50 个分数被拼成一个 101 位的字符串，除以条数时
 * `Number()` 吃掉前导零，页面上就是那个 1.87e+98。
 */

describe('toNum', () => {
  it('数字原样返回', () => {
    expect(toNum(93)).toBe(93)
    expect(toNum(0)).toBe(0)
  })

  it('字符串转数字', () => {
    expect(toNum('93')).toBe(93)
    expect(toNum('93.5')).toBe(93.5)
  })

  it('空值与非数字返回 NaN', () => {
    expect(Number.isNaN(toNum(''))).toBe(true)
    expect(Number.isNaN(toNum(null))).toBe(true)
    expect(Number.isNaN(toNum(undefined))).toBe(true)
    expect(Number.isNaN(toNum('缺考'))).toBe(true)
  })
})

describe('computeScoreStats', () => {
  it('字符串分数算出的是正常平均值（回归 1.87e+98）', () => {
    const list = [
      { score: '93', fullScore: '100', subject: '高数' },
      { score: '87', fullScore: '100', subject: '英语' }
    ]
    const stats = computeScoreStats(list)

    expect(typeof stats.avg).toBe('number')
    expect(stats.avg).toBe(90)
    expect(stats.avg).toBeLessThan(100)
  })

  it('五十条字符串分数不会退化成科学计数法', () => {
    const list = Array.from({ length: 50 }, (_, i) => ({
      score: String(45 + (i % 54)),
      fullScore: '100'
    }))
    const stats = computeScoreStats(list)

    expect(Number.isFinite(stats.avg)).toBe(true)
    expect(stats.avg).toBeGreaterThan(0)
    expect(stats.avg).toBeLessThan(100)
    // 旧实现会算出约 1.8757539374976916e+98
    expect(String(stats.avg)).not.toMatch(/e\+/)
  })

  it('数字与字符串混存也算得对', () => {
    const stats = computeScoreStats([
      { score: 90, fullScore: 100, subject: '高数' },
      { score: '80', fullScore: '100', subject: '英语' }
    ])
    expect(stats.avg).toBe(85)
    expect(stats.count).toBe(2)
  })

  it('满分缺省按 100', () => {
    const stats = computeScoreStats([{ score: '90' }])
    expect(stats.passRate).toBe(100)
  })

  it('及格率按 60% 划（优秀率字段已按产品要求移除）', () => {
    const stats = computeScoreStats([
      { score: '50', fullScore: '100', subject: '高数' }, // 不及格
      { score: '60', fullScore: '100', subject: '英语' }, // 及格
      { score: '85', fullScore: '100', subject: '思政' }, // 高分
      { score: '100', fullScore: '100', subject: '体育' } // 高分
    ])
    expect(stats.passRate).toBe(75)
    expect(stats.excellentRate).toBeUndefined()
    expect(stats.failingCount).toBe(1)
    expect(stats.failingSubjects).toBe('高数')
  })

  it('分数解析不了的记录不参与平均分', () => {
    const stats = computeScoreStats([
      { score: '90', fullScore: '100' },
      { score: '缺考', fullScore: '100' }
    ])
    expect(stats.avg).toBe(90)
    expect(stats.count).toBe(1)
  })

  it('空列表不崩，平均分是 null 而不是 0', () => {
    const stats = computeScoreStats([])
    expect(stats.avg).toBe(null)
    expect(stats.count).toBe(0)
    expect(stats.passRate).toBe(0)
  })

  it('非数组入参也不崩', () => {
    expect(computeScoreStats(null).avg).toBe(null)
    expect(computeScoreStats(undefined).count).toBe(0)
  })
})
