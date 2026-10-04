import { describe, it, expect } from 'vitest'
import {
  buildSemesterList, buildZongceTermList,
  makeScoreMetrics, makeZongceMetrics,
  groupNamesByClass, buildRanks,
  buildAcademicStats, buildAcademicClassCards, buildClassAcademicStats,
  buildGpaStats, buildGpaClassCards,
  buildZongceCardStats, buildZongceClassCards, buildClassZongceStats,
  buildCourseGroups, courseState, countFailedCourses, courseGpa, tlDotClass
} from '../src/renderer/src/utils/scoreBoard.js'
import { buildScoreIndex, buildZongceIndex } from '../src/renderer/src/utils/scoreIndex.js'

/**
 * 成绩看板的取数（`utils/scoreBoard.js`）。
 *
 * 这个文件从 `views/Scores.vue` 里搬出来的那 650 行脚本，页面上每个数字都
 * 有人当真，而它错一位（名次差一名、及格率差一个百分点）界面上不报任何错。
 * 所以这里不只是"跑通"，是把**历史上错过的那几处**钉住：
 *
 *   · 及格按**得分率**不按绝对分 —— 满分 150 的卷子考 70 分是不及格；
 *   · 「重修中」（没分数）不算 0 分 —— 不拖均分、不进及格率分母；
 *   · 一条有分数的记录都没有时，率是 `null` → 界面显示「—」不是「0%」；
 *   · 名次表：取值为 null 的不进榜、同分稳定、绩点 0 也要在榜上。
 */

const SEM1 = '2025-2026学年第一学期'
const SEM2 = '2024-2025学年第二学期'

const STUDENTS = [
  { name: '张伟', class: '计科1班', major: '计算机' },
  { name: '李娜', class: '计科1班', major: '计算机' },
  { name: '王芳', class: '计科2班', major: '计算机' },
  { name: '赵敏', class: '计科2班', major: '软件工程' },
  { name: '孙磊', class: '计科2班', major: '软件工程' }
]

const SCORES = [
  // 张伟：高数满分 150，首考 70（得分率 46.67% = 不及格）→ 补考 120（通过）
  { studentName: '张伟', subject: '高数', examName: `${SEM1}期末考试`, score: '70', fullScore: '150', credit: '5' },
  { studentName: '张伟', subject: '高数', examName: `${SEM1}补考`, examType: '补考', score: '120', fullScore: '150', credit: '5' },
  { studentName: '张伟', subject: '英语', examName: `${SEM1}期末考试`, score: '86', fullScore: '100', credit: '2' },
  // 「重修中」没有分数：不该被算成 0 分拖低均分，也不该进及格率的分母
  { studentName: '张伟', subject: '体育', examName: `${SEM1}重修`, examType: '重修', score: '', fullScore: '100', credit: '1' },

  // 李娜：英语 60/100 正好压在及格线上（得分率 ≥ 0.6 才算过）
  { studentName: '李娜', subject: '高数', examName: `${SEM1}期末考试`, score: '90', fullScore: '100', credit: '5' },
  { studentName: '李娜', subject: '英语', examName: `${SEM1}期末考试`, score: '60', fullScore: '100', credit: '2' },

  { studentName: '王芳', subject: '高数', examName: `${SEM1}期末考试`, score: '100', fullScore: '100', credit: '5' },
  { studentName: '王芳', subject: '英语', examName: `${SEM1}期末考试`, score: '90', fullScore: '100', credit: '2' },

  { studentName: '赵敏', subject: '高数', examName: `${SEM1}期末考试`, score: '80', fullScore: '100', credit: '5' },

  // 孙磊：50 分 → 绩点 0。0 是"有成绩、绩点为零"，不是"没成绩"，两件事
  { studentName: '孙磊', subject: '高数', examName: `${SEM1}期末考试`, score: '50', fullScore: '100', credit: '5' }
]

const ZONGCE = [
  { studentName: '张伟', term: SEM1, total: '88', grade: '优秀' },
  { studentName: '张伟', term: SEM2, total: '80', grade: '良好' },
  { studentName: '李娜', term: SEM1, total: '92', grade: '优秀' },
  { studentName: '王芳', term: SEM1, total: '76', grade: '合格' },
  { studentName: '赵敏', term: SEM2, total: '85', grade: '良好' }
]

const scoreIndex = buildScoreIndex(SCORES)
const metrics = makeScoreMetrics(scoreIndex)
const zongceIndex = buildZongceIndex(ZONGCE)
const zMetrics = makeZongceMetrics(zongceIndex)

describe('buildSemesterList / buildZongceTermList', () => {
  it('从 examName 里抠学期名，去重、新的在前', () => {
    expect(buildSemesterList(SCORES)).toEqual([SEM1])
    expect(buildSemesterList([
      { examName: `${SEM2}期末考试` },
      { examName: `${SEM1}期末考试` },
      { examName: `${SEM1}补考` },
      { examName: '认不出学期的考试' }
    ])).toEqual([SEM1, SEM2])
  })

  it('空表不抛', () => {
    expect(buildSemesterList([])).toEqual([])
    expect(buildSemesterList(null)).toEqual([])
  })

  it('综测的 term 就是学期本名，直接去重倒序', () => {
    expect(buildZongceTermList(ZONGCE)).toEqual([SEM1, SEM2])
  })
})

describe('makeScoreMetrics —— 单人四个数字同源', () => {
  it('加权均分：每科取最新已出成绩、按学分加权（补考 120 顶掉首考 70）', () => {
    // 高数 120×5 学分 + 英语 86×2 学分 = 772 / 7 ≈ 110.2857
    expect(metrics.avg('张伟', SEM1)).toBe(110.3)
    expect(metrics.avg('李娜', SEM1)).toBe(81.4)   // (90×5 + 60×2) / 7
    expect(metrics.avg('赵敏', SEM1)).toBe(80)
  })

  it('排名分用平均**得分率**：满分 150 的卷子和满分 100 的能进同一张榜', () => {
    // (70/150 + 120/150 + 86/100) / 3 = 70.89%
    expect(metrics.pct('张伟', SEM1)).toBe(70.9)
    // 李娜 (90 + 60) / 2 = 75%
    expect(metrics.pct('李娜', SEM1)).toBe(75)
  })

  it('「重修中」没分数：不进均分、不算 0 分、也不算一次不及格', () => {
    // 体育那条没有分数：既不在 computeScoreStats 的加权里，
    // 也不在 aggregateRates 的及格率分母里，isPassing 返回 null 而不是 false
    expect(metrics.failCount('张伟', SEM1)).toBe(1)     // 只有首考 70/150 那次
    expect(metrics.avg('张伟', SEM1)).toBe(110.3)       // 与上面同一份样本
  })

  it('绩点按满绩 4.0 十一档、学分加权', () => {
    expect(metrics.gpa('张伟', SEM1)).toBe(3.8)         // (4.0×5 + 3.3×2) / 7
    expect(metrics.gpa('李娜', SEM1)).toBe(2.643)       // (3.7×5 + 0×2) / 7
    expect(metrics.gpa('孙磊', SEM1)).toBe(0)           // 50 分 = 绩点 0，不是 null
  })

  it('查无此人 / 该学期无记录时四个数都是 null（不是 0）', () => {
    expect(metrics.avg('查无此人', SEM1)).toBeNull()
    expect(metrics.pct('查无此人', SEM1)).toBeNull()
    expect(metrics.gpa('查无此人', SEM1)).toBeNull()
    expect(metrics.failCount('查无此人', SEM1)).toBe(0)
    expect(metrics.avg('张伟', '2999-3000学年第一学期')).toBeNull()
  })
})

describe('makeZongceMetrics', () => {
  it('总成绩（不限学期）= 历年总分平均', () => {
    expect(zMetrics.totalFor('张伟', '')).toBe(84)      // (88 + 80) / 2
    expect(zMetrics.totalFor('李娜', '')).toBe(92)
  })

  it('限定学期时取那一条的总分', () => {
    expect(zMetrics.totalFor('张伟', SEM1)).toBe(88)
    expect(zMetrics.totalFor('赵敏', SEM1)).toBeNull()  // 赵敏只有第二学期
  })

  it('等级：限定学期取该学期，不限学期取最新学期那条', () => {
    expect(zMetrics.gradeOf('张伟', SEM1)).toBe('优秀')
    expect(zMetrics.gradeOf('张伟', '')).toBe('优秀')   // 最新学期（SEM1）的等级
    expect(zMetrics.gradeOf('查无此人', '')).toBe('')
  })
})

describe('groupNamesByClass / buildRanks', () => {
  it('按班级分组，保持学生表内的顺序', () => {
    expect(groupNamesByClass(STUDENTS)).toEqual([
      { className: '计科1班', names: ['张伟', '李娜'] },
      { className: '计科2班', names: ['王芳', '赵敏', '孙磊'] }
    ])
  })

  it('取值为 null 的不进榜、从 1 连续编号、附带原样的额外列', () => {
    const rows = buildRanks(
      ['张伟', '李娜', '查无此人'],
      (n) => metrics.avg(n, SEM1),
      (n) => ({ cls: '计科1班', avg: metrics.avg(n, SEM1) })
    )
    expect(rows).toEqual([
      { name: '张伟', cls: '计科1班', avg: 110.3, rank: 1 },
      { name: '李娜', cls: '计科1班', avg: 81.4, rank: 2 }
    ])
  })

  it('同分按名单顺序稳定，且绩点 0 依然在榜上', () => {
    const tied = buildRanks(['甲', '乙'], () => 2.7, (n) => ({ v: n }))
    expect(tied.map(r => r.name)).toEqual(['甲', '乙'])
    expect(tied.map(r => r.rank)).toEqual([1, 2])

    const gpaRows = buildRanks(['张伟', '孙磊'], (n) => metrics.gpa(n, SEM1), null)
    expect(gpaRows).toEqual([
      { name: '张伟', rank: 1 },
      { name: '孙磊', rank: 2 }   // 0 不是 null，不能凭空少一个人
    ])
  })

  it('空名单返回空数组', () => {
    expect(buildRanks([], () => 1)).toEqual([])
    expect(buildRanks(null, () => 1)).toEqual([])
  })
})

describe('学业统计', () => {
  it('总览：覆盖人数 / 加权均分 / 及格率 / 优秀率（按得分率）', () => {
    const s = buildAcademicStats(SCORES, metrics, SEM1)
    expect(s.count).toBe(5)
    expect(s.avgScore).toBe(83.8)     // (110.3 + 81.4 + 97.1 + 80 + 50) / 5
    // 9 条有分数：及格 7（张伟首考 70/150 与孙磊 50/100 不及格），优秀 4（≥ 85%）
    expect(s.passRate).toBe(78)
    expect(s.excellentRate).toBe(44)
  })

  it('及格看得分率：满分 150 的卷子考 70 分算不及格（按绝对分 70 ≥ 60 会漏判）', () => {
    const one = [{ studentName: '张伟', subject: '高数', examName: `${SEM1}期末考试`, score: '70', fullScore: '150', credit: '5' }]
    const m = makeScoreMetrics(buildScoreIndex(one))
    const s = buildAcademicStats(one, m, SEM1)
    expect(s.passRate).toBe(0)
    expect(m.pct('张伟', SEM1)).toBe(46.7)
  })

  it('一条有分数的记录都没有：比率是「—」不是「0%」', () => {
    const none = [{ studentName: '张伟', subject: '体育', examName: `${SEM1}重修`, score: '', fullScore: '100', credit: '1' }]
    const s = buildAcademicStats(none, makeScoreMetrics(buildScoreIndex(none)), SEM1)
    expect(s.passRate).toBe('-')
    expect(s.excellentRate).toBe('-')
  })

  it('班级卡片：班级及格率是「全班记录汇总后」的一个比例，均分是各人均分的简单平均', () => {
    const cards = buildAcademicClassCards(STUDENTS, metrics, SEM1)
    expect(cards).toEqual([
      {
        className: '计科1班', count: 2, totalCount: 2, failTimes: 1,
        avgScore: 95.9,                 // (110.3 + 81.4) / 2
        passRate: 80,                   // 5 条有分数里 4 条及格
        label: SEM1
      },
      {
        className: '计科2班', count: 3, totalCount: 3, failTimes: 1,
        avgScore: 75.7,                 // (97.1 + 80 + 50) / 3
        passRate: 75,                   // 4 条里 3 条及格
        label: SEM1
      }
    ])
  })

  it('没有成绩的班级整张卡片都不出现，不是显示 0', () => {
    const roster = [{ name: '新来的', class: '无成绩班', major: '计算机' }]
    expect(buildAcademicClassCards(roster, metrics, SEM1)).toEqual([])
  })

  it('班级详情统计与同名卡片同一套口径', () => {
    const names = ['张伟', '李娜']
    expect(buildClassAcademicStats(names, metrics, SEM1)).toEqual({
      count: 2, failTimes: 1, avgScore: 95.9, passRate: 80
    })
    expect(buildClassAcademicStats(['新来的'], metrics, SEM1))
      .toEqual({ count: 0, failTimes: 0, avgScore: '-', passRate: '-' })
  })
})

describe('绩点统计', () => {
  it('总览：平均绩点与最高绩点（0 绩点的人计入人数与均分）', () => {
    const s = buildGpaStats(SCORES, metrics, '')
    expect(s.count).toBe(5)
    expect(s.avg).toBe(2.61)          // (3.8 + 2.643 + 3.914 + 2.7 + 0) / 5
    expect(s.max).toBe(3.914)
  })

  it('按学期限定时只统计该学期的记录', () => {
    const s = buildGpaStats(SCORES, metrics, '2999-3000学年第一学期')
    expect(s).toEqual({ count: 0, avg: '-', max: '-' })
  })

  it('班级卡片：平均绩点 / 最高绩点，绩点 0 的学生也算进 count', () => {
    expect(buildGpaClassCards(STUDENTS, metrics, '')).toEqual([
      { className: '计科1班', count: 2, totalCount: 2, avgGpa: 3.22, bestGpa: 3.8 },
      { className: '计科2班', count: 3, totalCount: 3, avgGpa: 2.2, bestGpa: 3.914 }
    ])
  })
})

describe('综测统计', () => {
  it('总览：不限学期时按历年平均总分算', () => {
    expect(buildZongceCardStats(ZONGCE, zMetrics, '')).toEqual({
      count: 4, avgTotal: 84.3, maxTotal: 92   // (84 + 92 + 76 + 85) / 4
    })
  })

  it('总览：限学期时只认 term 精确相等的那批人', () => {
    expect(buildZongceCardStats(ZONGCE, zMetrics, SEM1)).toEqual({
      count: 3, avgTotal: 85.3, maxTotal: 92   // (88 + 92 + 76) / 3
    })
  })

  it('班级卡片：没有综测记录的学生拉低总数但不出现为 0 分', () => {
    const cards = buildZongceClassCards(STUDENTS, zMetrics, '')
    expect(cards).toEqual([
      { className: '计科1班', count: 2, totalCount: 2, avgTotal: 88, bestTotal: 92 },
      { className: '计科2班', count: 2, totalCount: 3, avgTotal: 80.5, bestTotal: 85 }
    ])
  })

  it('班级详情统计', () => {
    expect(buildClassZongceStats(['张伟', '李娜'], zMetrics, '')).toEqual({
      count: 2, avgTotal: 88, maxTotal: 92
    })
    expect(buildClassZongceStats(['孙磊'], zMetrics, '')).toEqual({
      count: 0, avgTotal: '-', maxTotal: '-'
    })
  })
})

describe('成绩明细（抽屉）', () => {
  const zhangwei = SCORES.filter(r => r.studentName === '张伟')

  it('按科目分组，同一科目内按考试次序排（首考 → 补考 → 重修）', () => {
    const groups = buildCourseGroups(zhangwei)
    const subjects = groups.map(g => g.subject).sort()
    expect(subjects).toEqual(['体育', '英语', '高数'])
    const gs = groups.find(g => g.subject === '高数')
    expect(gs.recs.map(r => r.examName)).toEqual([`${SEM1}期末考试`, `${SEM1}补考`])
    expect(gs.credit).toBe('5')
    expect(groups.find(g => g.subject === '体育').recs).toHaveLength(1)
  })

  it('科目状态：手录成绩（没有 status 字段）也按得分率判及格 —— 95 分不再显示「不及格」', () => {
    expect(courseState([{ subject: '高数', examName: `${SEM1}期末考试`, score: '95', fullScore: '100' }]))
      .toEqual({ key: 'passed', label: '及格', type: 'success' })
    expect(courseState([{ subject: '高数', examName: `${SEM1}期末考试`, score: '58', fullScore: '100' }]))
      .toEqual({ key: 'failed', label: '不及格', type: 'danger' })
  })

  it('科目状态：补考 / 重修按最近那一轮判', () => {
    const groups = buildCourseGroups(zhangwei)
    expect(courseState(groups.find(g => g.subject === '高数').recs))
      .toEqual({ key: 'passed', label: '补考通过', type: 'success' })
    // 重修那条没有分数 → 重修中，不是「重修通过」
    expect(courseState(groups.find(g => g.subject === '体育').recs))
      .toEqual({ key: 'retaking', label: '重修中', type: 'warning' })
    expect(courseState([{ score: '40', fullScore: '100', examName: `${SEM1}补考`, examType: '补考' }]))
      .toEqual({ key: 'makeupFail', label: '补考不及格', type: 'danger' })
  })

  it('挂科门数：及格/补考通过/重修通过都不算，重修中算', () => {
    // 高数 → 补考通过、英语 → 及格、体育 → 重修中
    expect(countFailedCourses(buildCourseGroups(zhangwei))).toBe(1)
    expect(countFailedCourses([])).toBe(0)
  })

  it('科目当前绩点取最新一次已出成绩；一条有分数的都没有时是「-」', () => {
    const groups = buildCourseGroups(zhangwei)
    expect(courseGpa(groups.find(g => g.subject === '高数').recs)).toBe(4.0)  // 补考 120
    expect(courseGpa(groups.find(g => g.subject === '英语').recs)).toBe(3.3)  // 86
    expect(courseGpa(groups.find(g => g.subject === '体育').recs)).toBe('-')
  })

  it('时间线圆点：未出成绩是中性灰，不是「及格」的绿', () => {
    expect(tlDotClass({ score: '86', fullScore: '100' })).toBe('tl-dot--pass')
    expect(tlDotClass({ score: '50', fullScore: '100' })).toBe('tl-dot--fail')
    expect(tlDotClass({ score: '', fullScore: '100' })).toBe('tl-dot--none')
    expect(tlDotClass({ score: null })).toBe('tl-dot--none')
  })
})
