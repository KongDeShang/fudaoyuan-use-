import { describe, it, expect } from 'vitest'
import {
  computeScoreStats,
  toNum,
  isPassing,
  isRecordPassed,
  scoreRatio,
  PASS_RATIO,
  EXCELLENT_RATIO,
  isExcellent,
  aggregateRates,
  examOrder,
  latestOf,
  creditOf,
  hasFullScore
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
 * B7 · 「每科取最新已出成绩」必须真的取最新。
 *
 * 原实现是「遍历数组，保留最后一个有分的」，而唯一调用方
 * （studentProfile.js）传进来的是 `sortByDateDesc` 排好的**倒序**数组 ——
 * "最后一个"正是**最早**那条，与函数自己写的注释恰好相反。后果：学生补考
 * 及格后，档案页的「加权平均分 / GPA / 及格率 / 不及格科目」仍按不及格那次算。
 *
 * 这批用例的共同点：**故意按倒序喂数据**（和线上那条调用链一样），
 * 结果必须仍然是"最新那次"。
 */
describe('examOrder / latestOf（B7）', () => {
  it('examOrder：学期越晚越大，同一学期内 首考 ＜ 补考 ＜ 重修', () => {
    const exam = examOrder('2025-2026学年第一学期期末')
    const makeup = examOrder('2025-2026学年第一学期补考')
    const retake = examOrder('2025-2026学年第一学期重修')
    expect(exam).toBeLessThan(makeup)
    expect(makeup).toBeLessThan(retake)
    // 跨学期：第一学期期末 ＜ 第二学期期末
    expect(exam).toBeLessThan(examOrder('2025-2026学年第二学期期末'))
    expect(examOrder('2025-2026学年第二学期期末')).toBeLessThan(examOrder('2026-2027学年第一学期期末'))
  })

  it('examOrder：认不出学期时排在所有真实学期之后（成绩页排序的既有语义）', () => {
    expect(examOrder('随堂测验')).toBeGreaterThan(examOrder('2026-2027学年第二学期重修'))
    expect(examOrder('')).toBe(examOrder(null))
  })

  it('latestOf 取最新那条：倒序数组（线上调用链的形状）也取不错', () => {
    const makeup = { subject: '高数', score: '85', date: '2026-02-22', examName: '2025-2026学年第一学期补考' }
    const exam = { subject: '高数', score: '48', date: '2026-01-11', examName: '2025-2026学年第一学期期末' }
    // 倒序（新 → 旧），正是 studentProfile 传进来的顺序
    expect(latestOf([makeup, exam])).toBe(makeup)
    // 正序也一样 —— 结果不看数组顺序
    expect(latestOf([exam, makeup])).toBe(makeup)
  })

  it('没有日期时按学期 + 轮次判', () => {
    const exam = { subject: '高数', score: '50', examName: '2025-2026学年第一学期期末' }
    const makeup = { subject: '高数', score: '80', examName: '2025-2026学年第一学期补考' }
    expect(latestOf([makeup, exam])).toBe(makeup)
    expect(latestOf([exam, makeup])).toBe(makeup)
  })

  it('两把尺子都分不出时，按数组里靠后的算新（与旧行为一致）', () => {
    const a = { subject: '高数', score: '70' }
    const b = { subject: '高数', score: '80' }
    expect(latestOf([a, b])).toBe(b)
  })

  it('没有分数的记录不参与（「重修中」不覆盖已有成绩）', () => {
    const scored = { subject: '高数', score: '75', date: '2026-02-22' }
    const retaking = { subject: '高数', score: '', date: '2026-03-27', examName: '2025-2026学年第一学期重修' }
    expect(latestOf([retaking, scored])).toBe(scored)
  })

  it('全是无分记录时返回 null', () => {
    expect(latestOf([{ score: '' }, { score: '缺考' }])).toBe(null)
    expect(latestOf([])).toBe(null)
    expect(latestOf(null)).toBe(null)
  })

  it('creditOf：缺学分按 1 计，不把这条成绩从加权里踢出去', () => {
    expect(creditOf({ credit: 3.5 })).toBe(3.5)
    expect(creditOf({ credit: '2' })).toBe(2)
    expect(creditOf({})).toBe(1)
    expect(creditOf({ credit: 0 })).toBe(1)
    expect(creditOf({ credit: '待定' })).toBe(1)
  })

  it('hasFullScore：只有正数满分才算填了', () => {
    expect(hasFullScore({ fullScore: 100 })).toBe(true)
    expect(hasFullScore({ full_score: '150' })).toBe(true)
    expect(hasFullScore({})).toBe(false)
    expect(hasFullScore({ fullScore: 0 })).toBe(false)
    expect(hasFullScore({ fullScore: '' })).toBe(false)
  })
})

describe('computeScoreStats · 四个数字同源（B7）', () => {
  const makeup = { subject: '高等数学', score: '85', fullScore: '100', credit: 5, date: '2026-02-22', examName: '2025-2026学年第一学期补考' }
  const exam = { subject: '高等数学', score: '48', fullScore: '100', credit: 5, date: '2026-01-11', examName: '2025-2026学年第一学期期末' }

  it('补考及格后，平均分/GPA/及格率/不及格科目全按补考那次算', () => {
    // 倒序喂（线上调用链的形状）
    const stats = computeScoreStats([makeup, exam])
    expect(stats.avg).toBe(85)
    expect(stats.gpa).toBe(3.3)      // 85 → 3.3（11 档表）
    expect(stats.passRate).toBe(100) // 这一科已经过了
    expect(stats.failingCount).toBe(0)
    expect(stats.failingSubjects).toBe('')
  })

  it('入参顺序不影响任何数字', () => {
    const a = computeScoreStats([makeup, exam])
    const b = computeScoreStats([exam, makeup])
    expect(b).toEqual(a)
  })

  it('及格率的分母是科目数，不是记录条数', () => {
    // 一科（补考及格）+ 一科（及格）→ 2 科全过。旧实现的分母是 3 条记录，
    // 科目通过数 2 → 及格率 67%，而同一张卡片上的平均分按补考算。
    const stats = computeScoreStats([
      makeup,
      exam,
      { subject: '大学英语', score: '90', fullScore: '100', credit: 3, date: '2026-01-12' }
    ])
    expect(stats.count).toBe(2)
    expect(stats.passRate).toBe(100)
    // 加权平均：(85×5 + 90×3)/8 = 86.875
    expect(stats.avg).toBeCloseTo(86.875)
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

describe('isExcellent / EXCELLENT_RATIO：优秀线与及格线同源', () => {
  it('优秀线是得分率 85%（不是绝对分 85）', () => {
    expect(EXCELLENT_RATIO).toBe(0.85)
    // 满分 50 的考试考 42.5 分（85%）算优秀；考 84 分（168%）当然也算
    expect(isExcellent({ score: '43', fullScore: '50' })).toBe(true)
    expect(isExcellent({ score: '42', fullScore: '50' })).toBe(false) // 84%
    // 旧写法按绝对分判：这份 78 分的卷子满分 80（97.5%）会被判成"不优秀"
    expect(isExcellent({ score: '78', fullScore: '80' })).toBe(true)
  })

  it('没有分数时返回 null，不猜成不优秀', () => {
    expect(isExcellent({ score: '' })).toBe(null)
    expect(isExcellent({ score: '缺考' })).toBe(null)
    expect(isExcellent(null)).toBe(null)
  })
})

describe('aggregateRates：及格 / 优秀聚合的唯一出口', () => {
  const recs = [
    { score: '90', fullScore: '100' }, // 及格 + 优秀
    { score: '70', fullScore: '100' }, // 及格
    { score: '50', fullScore: '100' }, // 不及格
    { score: '30', fullScore: '50' },  // 60% —— 按得分率及格（按绝对分会被算成不及格）
    { score: '' },                     // 未出成绩：不进分母
    { subject: '重修中' }              // 缺分数字段：同样不进分母
  ]

  it('分母只数有分数的记录，被排除的条数单独回传', () => {
    const r = aggregateRates(recs)
    expect(r.total).toBe(4)
    expect(r.unscored).toBe(2)
    expect(r.passed).toBe(3)   // 90 / 70 / 30(满分50)
    expect(r.failed).toBe(1)   // 50 分
    expect(r.excellent).toBe(1) // 只有 90
    expect(r.passRate).toBe(75)
    expect(r.excellentRate).toBe(25)
  })

  it('平均得分率按得分率平均，不是按绝对分平均', () => {
    const r = aggregateRates(recs)
    // (0.9 + 0.7 + 0.5 + 0.6) / 4 × 100
    expect(r.avgRate).toBeCloseTo(67.5)
  })

  it('一条有分的都没有时三个率都是 null —— 不是 0', () => {
    // 0 会被界面显示成「及格率 0%」，而事实是"算不出来"
    const r = aggregateRates([{ score: '' }, { subject: '重修中' }])
    expect(r.total).toBe(0)
    expect(r.unscored).toBe(2)
    expect(r.passRate).toBe(null)
    expect(r.excellentRate).toBe(null)
    expect(r.avgRate).toBe(null)
  })

  it('空数组 / 非数组入参不抛错', () => {
    for (const bad of [[], null, undefined, 'x', 42]) {
      const r = aggregateRates(bad)
      expect(r.total).toBe(0)
      expect(r.passRate).toBe(null)
    }
  })

  it('与逐条 isRecordPassed / isExcellent 的结果逐一对齐（这函数就是它俩的聚合，不该有第二套判法）', () => {
    const r = aggregateRates(recs)
    const scored = recs.filter(x => Number.isFinite(toNum(x.score)))
    // 及格这一格走 isRecordPassed（status 优先），与成绩页 / 不及格科目 / 成绩筛选同一把尺子
    expect(r.passed).toBe(scored.filter(x => isRecordPassed(x)).length)
    expect(r.excellent).toBe(scored.filter(x => isExcellent(x) === true).length)
  })

  /**
   * 审计 M23：及格率原先只看得分率，**不看记录自带的 status**。
   *
   * 教务系统导出的成绩单带 `status` 这一列（补考通过的卷面 50 分就是典型），
   * 而"不及格科目"走的是 `isRecordPassed`（status 优先）——
   * 于是同一条记录在及格率里算不及格、在不及格科目里算通过，
   * 同一页上下两个格子自相矛盾。
   */
  it('记录自带 status 时以 status 为准（补考通过的 50 分在及格率里也算通过）', () => {
    const r = aggregateRates([
      { score: '50', fullScore: '100', status: '已通过' },  // 教务判定通过：及格率里也算通过
      { score: '90', fullScore: '100', status: '不及格' },  // 教务判定不通过：分数高也不算
      { score: '80', fullScore: '100' }                     // 手录无 status → 按得分率
    ])
    expect(r.total).toBe(3)
    expect(r.passed).toBe(2)   // 第 1、3 条
    expect(r.failed).toBe(1)   // 第 2 条
    expect(r.passRate).toBe(67)
  })

  it('「没填满分的记录按 100 计」——这才是 B3 收的那一半', () => {
    const r = aggregateRates([{ score: '80' }, { score: '50' }])
    expect(r.total).toBe(2)       // 旧写法会把这两条整条剔除，一条都不算
    expect(r.passed).toBe(1)
    expect(r.avgRate).toBeCloseTo(65)
  })
})
