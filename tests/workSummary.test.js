import { describe, it, expect } from 'vitest'
import {
  collectWorkData, buildSummary, summaryToText, summaryToMarkdown,
  monthRange, semesterRange, inRange, weightedAvg
} from '../src/renderer/src/utils/workSummary.js'

const R = { start: '2026-03-01', end: '2026-03-31', label: '2026 年 3 月' }

/** 一份什么都有的 store（各维 1~2 条、日期在 3 月内） */
function fullStore() {
  return {
    students: [{ name: '张伟', class: '机械1班' }, { name: '李四', class: '机械1班' }],
    attendance: [
      { studentName: '张伟', date: '2026-03-05', type: '请假' },
      { studentName: '李四', date: '2026-03-08', type: '缺勤' },
      { studentName: '张伟', date: '2026-03-12', type: '迟到' },
      { studentName: '王五', date: '2026-02-20', type: '缺勤' } // 范围外
    ],
    talks: [
      { studentName: '张伟', date: '2026-03-06', reason: '学业压力大，状态不佳' },
      { studentName: '张伟', date: '2026-03-18', reason: '学业压力大，想转专业' },
      { studentName: '李四', date: '2026-03-20', reason: '家庭变故' }
    ],
    honor: [{ studentName: '张伟', date: '2026-03-10', name: '三好学生' }],
    discipline: [{ studentName: '李四', date: '2026-03-15', name: '记过' }],
    meeting: [
      { date: '2026-03-03', kind: '辅导员主题班会', title: '开学安全' },
      { date: '2026-03-17', kind: '团日活动', title: '学雷锋' }
    ],
    psych: [
      { studentName: '张伟', date: '2026-03-05', mood: '晴', riskLevel: '正常' },
      { studentName: '李四', date: '2026-03-05', mood: '阴', riskLevel: '高危' }
    ],
    finance: [
      { studentName: '张伟', date: '2026-03-02', status: '已认定', type: '国家助学金' },
      { studentName: '李四', date: '2026-03-02', status: '已认定' }
    ],
    warnhelp: [
      { studentName: '张伟', date: '2026-03-04', failCredits: 6, status: '预警中' },
      { studentName: '李四', date: '2026-03-04', failCredits: 12, status: '预警中' }
    ],
    dorm: [{ room: '301', date: '2026-03-11', hygieneLevel: '优' }],
    safety: [{ studentName: '张伟', date: '2026-03-12', type: '违禁电器' }],
    scores: [
      { studentName: '张伟', subject: '高数', score: 90, fullScore: 100, credit: 4, date: '2026-03-10' },
      { studentName: '张伟', subject: '英语', score: 55, fullScore: 100, credit: 3, date: '2026-03-12' }
    ]
  }
}

describe('workSummary · 日期范围', () => {
  it('monthRange 覆盖整月', () => {
    const r = monthRange(new Date(2026, 2, 15)) // 2026-03-15
    expect(r.start).toBe('2026-03-01')
    expect(r.end).toBe('2026-03-31')
  })

  it('semesterRange 优先用设置的开学日期', () => {
    const r = semesterRange({ semesterStart: '2026-02-22', currentTerm: '2025-2026春季学期' }, new Date(2026, 2, 15))
    expect(r.start).toBe('2026-02-22')
    expect(r.label).toBe('2025-2026春季学期')
  })

  it('semesterRange 无设置时按学季推断', () => {
    const r = semesterRange({}, new Date(2026, 2, 15))
    expect(r.start).toBe('2026-02-01')
    expect(r.label).toContain('春季')
  })

  it('inRange 含端点、非法日期为 false', () => {
    expect(inRange('2026-03-01', '2026-03-01', '2026-03-31')).toBe(true)
    expect(inRange('2026-03-31', '2026-03-01', '2026-03-31')).toBe(true)
    expect(inRange('2026-04-01', '2026-03-01', '2026-03-31')).toBe(false)
    expect(inRange('', '2026-03-01', '2026-03-31')).toBe(false)
    expect(inRange(undefined, '2026-03-01', '2026-03-31')).toBe(false)
  })
})

describe('workSummary · 聚合口径', () => {
  const d = collectWorkData(fullStore(), R).dims

  it('考勤只数请假/缺勤/迟到，范围外不计', () => {
    expect(d.attendance.total).toBe(3)
    expect(d.attendance.leave).toBe(1)
    expect(d.attendance.absence).toBe(1)
    expect(d.attendance.late).toBe(1)
  })

  it('谈话次数与学生去重数分开记', () => {
    expect(d.talks.count).toBe(3)
    expect(d.talks.students).toBe(2)
  })

  it('奖惩各自计数', () => {
    expect(d.rewards.honor).toBe(1)
    expect(d.rewards.discipline).toBe(1)
  })

  it('班会按类型拆分', () => {
    expect(d.meetings.count).toBe(2)
    expect(d.meetings.classMeeting).toBe(1)
    expect(d.meetings.leagueActivity).toBe(1)
  })

  it('心理危机按 riskLevel 高危判定', () => {
    expect(d.psych.count).toBe(2)
    expect(d.psych.crisis).toBe(1)
  })

  it('资助认定与助学金分开', () => {
    expect(d.finance.certified).toBe(2)
    expect(d.finance.aids).toBe(1)
  })

  it('学业预警黄红拆分', () => {
    expect(d.warnhelp.yellow).toBe(1)
    expect(d.warnhelp.red).toBe(1)
  })

  it('宿舍卫生检查与安全记录', () => {
    expect(d.dorm.hygieneChecks).toBe(1)
    expect(d.dorm.safetyRecords).toBe(1)
  })

  it('成绩：不及格门次与加权平均分', () => {
    expect(d.scores.records).toBe(2)
    expect(d.scores.failCount).toBe(1)
    // (90×4 + 55×3) / 7 = 525/7 = 75
    expect(d.scores.avg).toBe(75)
  })
})

describe('workSummary · 模板与空态', () => {
  it('有数据的月份八个维度都出结论句', () => {
    const s = buildSummary(collectWorkData(fullStore(), R), 'month')
    expect(s.title).toContain('辅导员工作总结')
    expect(s.blocks.length).toBe(9)
    const text = summaryToText(s)
    for (const key of ['考勤异常共 3 人次', '谈心谈话 3 人次', '荣誉 1 人次', '团日活动 1 次', '危机信号 1 人次', '困难认定 2 人', '黄色预警 1 人次', '卫生检查 1 次', '加权平均分 75']) {
      expect(text).toContain(key)
    }
  })

  it('空数据月份每维都占位、不编造', () => {
    const s = buildSummary(collectWorkData({ students: [{ name: 'x' }] }, R), 'month')
    const text = summaryToText(s)
    const placeholders = text.match(/暂无[^，。\n]*记录/g) || []
    // 8 个登记类维度至少 7 个占位（成绩维无记录不出现）
    expect(placeholders.length).toBeGreaterThanOrEqual(7)
    expect(text).not.toContain('共 0 人次') // 占位不是"共 0"
  })

  it('semester 模式标题措辞不同', () => {
    const s = buildSummary(collectWorkData(fullStore(), R), 'semester')
    expect(s.title).toContain('2026 年 3 月辅导员工作总结')
  })

  it('summaryToMarkdown 每块都有标题与列表', () => {
    const md = summaryToMarkdown(buildSummary(collectWorkData(fullStore(), R), 'month'))
    expect(md.startsWith('# ')).toBe(true)
    expect(md).toContain('## 一、考勤情况')
    expect(md).toContain('- 考勤异常共 3 人次')
  })
})

describe('workSummary · 加权平均', () => {
  it('无成绩为 null，缺学分按 1', () => {
    expect(weightedAvg([])).toBe(null)
    expect(weightedAvg([{ score: 80 }, { score: 60 }])).toBe(70)
  })

  /**
   * 审计 M1：**没有分数的记录不许按 0 分参与**。
   *
   * 原实现用 `Number.isFinite(Number(r.score))` 判"有没有分数" —— 而
   * `Number('') === 0` 且 `Number.isFinite(0)` 为真，于是导入/手录留下的
   * `score: ''` 会以 **0 分**混进平均分（实测 `[{score:''},{score:80}]` 两条都进，
   * 平均分 40），把加权平均分系统性拉低。而 0 分在成绩里是一个**真实且很差**的
   * 分数：把"没有成绩"说成"考了 0 分"，方向正好相反 —— 与 zongceAvgOf 的
   * `parseFloat(...) || 0`（审计 M5）是同一个毛病。
   */
  it('空值/非数字不进平均（与 aggregateRates 同口径），真 0 分仍然算 0 分', () => {
    expect(weightedAvg([{ score: '' }, { score: 80 }])).toBe(80)      // 不是 40
    expect(weightedAvg([{ score: null }, { score: 80 }])).toBe(80)
    expect(weightedAvg([{ score: undefined }, { score: 80 }])).toBe(80)
    expect(weightedAvg([{ score: '待定' }])).toBe(null)
    expect(weightedAvg([{ score: '' }])).toBe(null)                   // 一条可用的都没有
    // 真填 0 分是"考了 0 分"，必须算进去
    expect(weightedAvg([{ score: 0 }, { score: 80 }])).toBe(40)
    expect(weightedAvg([{ score: '0' }, { score: 80 }])).toBe(40)
  })

  it('分数写成字符串照样加权（78.5 这种小数不能被截断）', () => {
    expect(weightedAvg([{ score: '78.5', credit: 2 }, { score: '88', credit: 1 }])).toBeCloseTo(81.67, 2)
  })
})

// 回归：这三处原先各自写了一份条件、且都读错了字段，导致导出的 Word 里
// 「学业预警 / 心理危机 / 不及格」三类内容结构性恒空或被反转。
describe('workSummary · 回归：口径与领域判定同源', () => {
  const store = (over) => ({ students: [], ...over })

  it('学业预警：黄/红由 failCredits 推导，不再读幽灵字段 level', () => {
    const d = collectWorkData(store({ warnhelp: [
      { date: '2026-03-04', failCredits: 5, status: '预警中' },
      { date: '2026-03-04', failCredits: 10, status: '预警中' },
      { date: '2026-03-04', failCredits: 3, status: '预警中' },
      { date: '2026-03-04', failCredits: '', status: '预警中' }
    ] }), R).dims
    expect(d.warnhelp.yellow).toBe(3) // 5 / 3 / 空 → 黄
    expect(d.warnhelp.red).toBe(1)    // 10 → 红
  })

  it('学业预警：有数据时「七、学业预警」不再输出"暂无"', () => {
    const s = buildSummary(collectWorkData(store({ warnhelp: [
      { date: '2026-03-04', failCredits: 12, status: '预警中' }
    ] }), R), 'month')
    const text = summaryToText(s)
    expect(text).toContain('红色预警 1 人次')
    expect(text).not.toContain('暂无学业预警记录')
  })

  it('心理：relieved 的高危不计入危机，中危计入关注', () => {
    const d = collectWorkData(store({ psych: [
      { date: '2026-03-05', riskLevel: '高危' },
      { date: '2026-03-05', riskLevel: '高危', relieved: true },
      { date: '2026-03-05', riskLevel: '中危' }
    ] }), R).dims
    expect(d.psych.crisis).toBe(1)
    expect(d.psych.watch).toBe(1)
  })

  it('心理：有高危时「五、心理健康」列出危机句', () => {
    const s = buildSummary(collectWorkData(store({ psych: [
      { date: '2026-03-05', riskLevel: '高危' }
    ] }), R), 'month')
    expect(summaryToText(s)).toContain('存在危机信号 1 人次')
  })

  it('成绩：status「不及格」被算作挂科（旧实现 includes("及格") 判反了）', () => {
    const d = collectWorkData(store({ scores: [
      { date: '2026-03-10', score: 55, fullScore: 100, status: '不及格' },
      { date: '2026-03-10', score: 90, fullScore: 100, status: '已通过' },
      { date: '2026-03-10', score: 60, fullScore: 100 } // 手录无 status，按得分率
    ] }), R).dims
    expect(d.scores.failCount).toBe(1)
  })

  /**
   * 审计 M1（后半）：**还没有分数的记录不算不及格**。
   *
   * 原实现写的是 `!isRecordPassed(r)`，而 `isRecordPassed` 对"没有分数"的记录
   * （`isPassing` 返回 null，意思是"不知道"）折成了 `false` —— 取反就成了 `true`：
   * 一门刚考完还没录入的课，先在"不及格门次"里占掉一格。
   */
  it('成绩：没有分数的记录既不算不及格，也不进加权平均', () => {
    const d = collectWorkData(store({ scores: [
      { date: '2026-03-10', score: '', fullScore: 100 },        // 还没出分
      { date: '2026-03-10', score: '待定', fullScore: 100 },    // 读不出来
      { date: '2026-03-10', score: 50, fullScore: 100 },        // 确定挂科
      { date: '2026-03-10', score: 90, fullScore: 100 }
    ] }), R).dims
    expect(d.scores.failCount, '只有那条 50 分是确定的挂科').toBe(1)
    expect(d.scores.avg, '只有 50 与 90 参与：(50+90)/2').toBe(70)
    expect(d.scores.records, '条数照实算（含未出分的）').toBe(4)
  })
})
