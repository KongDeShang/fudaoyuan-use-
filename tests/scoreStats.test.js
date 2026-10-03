import { describe, it, expect } from 'vitest'
import {
  computeScoreStats,
  toNum,
  isPassing,
  isRecordPassed,
  scoreRatio,
  PASS_RATIO
} from '../src/renderer/src/utils/scoreStats.js'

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

/**
 * A3 · 及格判定口径。
 *
 * 及格线原先在三处各写了一遍 0.6，而成绩页那一处判的根本不是分数，
 * 是 `status === '已通过'` —— 手录成绩（scoreFormFields 那张表只有
 * studentName/examName/subject/score/fullScore/notes）从来不写 status，
 * 于是自己录的每一科不论多少分都显示「不及格」，95 分也不例外，
 * 而同一页的平均分/及格率是按分数算的，两个数字自相矛盾。
 */
describe('isPassing / isRecordPassed', () => {
  it('及格线是 60%，且只有一处定义', () => {
    expect(PASS_RATIO).toBe(0.6)
    // 满分不是 100 时按得分率算，不是按绝对分
    expect(isPassing({ score: '30', fullScore: '50' })).toBe(true)  // 60%
    expect(isPassing({ score: '29', fullScore: '50' })).toBe(false) // 58%
  })

  it('字符串分数照样判得对', () => {
    expect(isPassing({ score: '60', fullScore: '100' })).toBe(true)
    expect(isPassing({ score: '59', fullScore: '100' })).toBe(false)
    expect(isPassing({ score: '95', fullScore: '100' })).toBe(true)
  })

  it('没有分数时返回 null，不猜成不及格', () => {
    expect(isPassing({ score: '缺考' })).toBe(null)
    expect(isPassing({})).toBe(null)
    expect(isPassing(null)).toBe(null)
  })

  it('满分缺省按 100', () => {
    expect(isPassing({ score: '60' })).toBe(true)
    expect(isPassing({ score: '59' })).toBe(false)
  })

  it('手录成绩（没有 status）的 95 分是「及格」——回归旧代码一律显示不及格', () => {
    const handEntered = { studentName: '张三', subject: '高数', score: '95', fullScore: '100' }
    expect(handEntered.status).toBeUndefined()
    expect(isRecordPassed(handEntered)).toBe(true)
  })

  it('手录成绩的 45 分仍然是不及格', () => {
    expect(isRecordPassed({ score: '45', fullScore: '100' })).toBe(false)
  })

  it('记录自己写了 status 时以 status 为准（补考通过的 55 分算通过）', () => {
    // 补考卷面 55 分但教务判定为已通过 —— 不能拿分数把 status 推翻
    expect(isRecordPassed({ score: '55', fullScore: '100', status: '已通过' })).toBe(true)
    expect(isRecordPassed({ score: '95', fullScore: '100', status: '未通过' })).toBe(false)
  })

  it('分数与 status 都不可用时判为不及格（这里必须给一个是非答案）', () => {
    expect(isRecordPassed({ status: '' })).toBe(false)
  })

  it('scoreRatio 就是得分率，分数不可用时是 NaN', () => {
    expect(scoreRatio({ score: '85', fullScore: '100' })).toBe(0.85)
    expect(scoreRatio({ score: '30', fullScore: '50' })).toBeCloseTo(0.6)
    expect(Number.isNaN(scoreRatio({ score: '缺考' }))).toBe(true)
  })
})
