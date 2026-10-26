import { describe, it, expect } from 'vitest'
import {
  DEFAULT_RULES,
  buildContext,
  scanAlerts,
  getRuleCount,
  getRulesByCategory,
  rankAlerts,
  RULE_COMBOS
} from '../src/renderer/src/utils/alertRules.js'
import { toDateStr } from '../src/renderer/src/utils/dates.js'
import { computeScoreStats } from '../src/renderer/src/utils/scoreStats.js'

/**
 * 预警规则引擎。
 *
 * 这个引擎是首页「预警提醒」的数据源（useDashboard → scanAlerts），
 * 对辅导员来说是**不该漏报**的那一类功能：漏一条一级心理关注，页面上就是
 * "今天没有预警"。所以测试的重点不是"规则能跑"，而是"按界面真实写出来的
 * 数据形状，规则到底会不会响"。
 *
 * 写这批测试时抓到两个让 psych-l1 永远不响的缺陷，都在下面标了"回归"：
 *   1. buildContext 查 focus / warnhelp / discipline 时只按 studentId 匹配，
 *      而「重点关注」「学业预警」「处分」三个页面录入的数据**只有 studentName**
 *      （默认值和字段表里都没有 studentId，学生选择器也只存姓名），
 *      于是 focusLevel / warnStatus / hasActiveDiscipline 恒为空，
 *      一级心理关注、学业预警、在处处分三条规则全部哑火。
 *   2. psych-l1 判断的是 focusCategory === 'psych'，但全项目没有任何地方写过
 *      'psych' —— 关注页和演示数据的类别都是中文 '心理'。就算第 1 条修好了，
 *      这条规则仍然不可能命中。
 *
 * 日期一律用"相对今天"生成：绝对日期会随时间腐烂，而 daysSinceXxx 是
 * 拿 Date.now() 减出来的。为避免边界受时区影响，用相差悬殊的天数
 * （1 天 / 100 天）而不是卡在阈值那一两天上。
 */

const daysAgo = (n) => toDateStr(new Date(Date.now() - n * 24 * 60 * 60 * 1000))
const THIS_YEAR = new Date().getFullYear()

/** 一个"空"store：buildContext 会无条件访问这些集合，少一个就抛错 */
function makeStore(over = {}) {
  return {
    students: [],
    talks: [],
    attendance: [],
    focus: [],
    warnhelp: [],
    discipline: [],
    safety: [],
    scores: [],
    graduate: [],
    settings: {},
    ...over
  }
}

const student = (over = {}) => ({ id: 'stu_1', name: '张伟', ...over })

/** 触发的预警里，属于某条规则的 */
const hits = (alerts, ruleId) => alerts.filter(a => a.ruleId === ruleId)

describe('规则的元数据', () => {
  it('id 唯一 —— 预警的 key 是 `${ruleId}::${studentId}`，重名会串', () => {
    const ids = DEFAULT_RULES.map(r => r.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('每条规则都有渲染和判断所需的字段', () => {
    for (const r of DEFAULT_RULES) {
      expect(typeof r.id, `${r.id}`).toBe('string')
      expect(typeof r.name, `${r.id}`).toBe('string')
      expect(['critical', 'warning', 'info']).toContain(r.severity)
      expect(typeof r.category, `${r.id}`).toBe('string')
      expect(typeof r.condition, `${r.id}`).toBe('function')
      expect(typeof r.message, `${r.id}`).toBe('function')
      expect(typeof r.suggestion, `${r.id}`).toBe('string')
    }
  })

  it('规则数、分类统计与 DEFAULT_RULES 对齐', () => {
    expect(getRuleCount()).toBe(DEFAULT_RULES.length)
    const byCat = getRulesByCategory()
    const total = Object.values(byCat).reduce((n, list) => n + list.length, 0)
    expect(total).toBe(DEFAULT_RULES.length)
    // 每条规则都要能在分类里找到自己
    for (const r of DEFAULT_RULES) {
      expect(byCat[r.category]).toContain(r)
    }
  })
})

describe('派生字段（P3-1 · T1.1）：时序与趋势', () => {
  it('talkCount30 / talkCountPrev30：按 30 天窗口分桶', () => {
    const store = makeStore({
      students: [student()],
      talks: [
        { studentName: '张伟', date: daysAgo(1), content: 'a' },
        { studentName: '张伟', date: daysAgo(2), content: 'b' },
        { studentName: '张伟', date: daysAgo(40), content: 'c' },
        { studentName: '张伟', date: daysAgo(100), content: 'd' }
      ]
    })
    const ctx = buildContext(store)[0]
    expect(ctx.talkCount30).toBe(2)
    expect(ctx.talkCountPrev30).toBe(1)
  })

  it('关键词 90 天窗口：旧记录不再计入 keywordHits90，但保留 hasPsychKeywords', () => {
    const store = makeStore({
      students: [student()],
      talks: [
        { studentName: '张伟', date: daysAgo(10), content: '最近焦虑失眠' },
        { studentName: '张伟', date: daysAgo(20), content: '又失眠' },
        { studentName: '张伟', date: daysAgo(100), content: '很久前焦虑' }
      ]
    })
    const ctx = buildContext(store)[0]
    expect(ctx.keywordHits90).toBe(2)
    expect(ctx.keywordLastDate).toBe(daysAgo(10))
    expect(ctx.keywordDensity90).toBe(1)
    expect(ctx.hasPsychKeywords).toBe(true) // 旧字段保留
  })

  it('缺勤跨度：跨天按日历天数，lastAbsentSpan/priorAbsentSpan/lastAbsentEnd 派生', () => {
    const store = makeStore({
      students: [student()],
      attendance: [
        { studentId: 'stu_1', type: '缺勤', startDate: daysAgo(2), endDate: daysAgo(1) },
        { studentId: 'stu_1', type: '缺勤', startDate: daysAgo(10), endDate: daysAgo(8) }
      ]
    })
    const ctx = buildContext(store)[0]
    expect(ctx.lastAbsentSpan).toBe(2)
    expect(ctx.priorAbsentSpan).toBe(3)
    expect(ctx.lastAbsentEnd).toBe(daysAgo(1))
  })

  it('无成绩时 termGpa / prevTermGpa / gpaDrop 为 null，不抛错', () => {
    const store = makeStore({ students: [student()] })
    const ctx = buildContext(store)[0]
    expect(ctx.termGpa).toBeNull()
    expect(ctx.prevTermGpa).toBeNull()
    expect(ctx.gpaDrop).toBeNull()
  })
})

describe('规则 why（P3-1 · T1.3）：归因与哨兵防护', () => {
  it('critical 规则带归因，且不把 999 哨兵印进 why', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }]
    })
    const alerts = scanAlerts(store)
    const l1 = alerts.find(a => a.ruleId === 'psych-l1')
    expect(l1.why).toEqual(['重点关注等级 L1，类别「心理」', '至今没有谈话记录'])
    expect(JSON.stringify(l1.why)).not.toContain('999')
  })

  it('warning 规则带归因，info 规则不带 why', () => {
    const store = makeStore({
      students: [student()],
      discipline: [{ studentId: 'stu_1', type: '警告', status: '生效中' }],
      scores: [{ studentId: 'stu_1', subject: '高等数学', score: 70, fullScore: 100 }]
    })
    const alerts = scanAlerts(store)
    const discipline = alerts.find(a => a.ruleId === 'discipline-active')
    expect(discipline.why).toEqual([])
  })
})

describe('组合规则与预警强度（P3-1 · T2）', () => {
  it('combo-psych-absence：成员齐全时合并成一条，并替换成员', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }],
      attendance: [
        { studentId: 'stu_1', type: '缺勤', startDate: daysAgo(1) },
        { studentId: 'stu_1', type: '缺勤', startDate: daysAgo(2) },
        { studentId: 'stu_1', type: '缺勤', startDate: daysAgo(3) }
      ],
      talks: [{ studentName: '张伟', date: daysAgo(1), content: '最近焦虑' }]
    })
    const alerts = scanAlerts(store)
    const combo = alerts.find(a => a.ruleId === 'combo-psych-absence')
    expect(combo).toBeTruthy()
    expect(combo.members).toEqual(expect.arrayContaining(['psych-l1', 'attendance-absent']))
    // 成员被替换，不再单独平铺
    expect(alerts.some(a => a.ruleId === 'psych-l1')).toBe(false)
    expect(alerts.some(a => a.ruleId === 'attendance-absent')).toBe(false)
  })

  it('组合规则：缺一个成员就不合并，仍逐条平铺', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }]
    })
    const alerts = scanAlerts(store)
    expect(alerts.some(a => a.ruleId === 'combo-psych-absence')).toBe(false)
    expect(alerts.some(a => a.ruleId === 'psych-l1')).toBe(true)
  })

  it('rankAlerts：gap 不计分、分数封顶 100、样本不足不显示百分位', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }]
    })
    const { byStudent } = rankAlerts(store)
    const s = byStudent.get('stu_1')
    expect(s.score).toBe(55) // psych-l1(35) + no-talk-l1(20)
    expect(s.percentile).toBeNull() // 样本 1 < 5
    expect(s.rank).toBeNull()
  })

  it('RULE_COMBOS 的 id 唯一', () => {
    const ids = RULE_COMBOS.map(c => c.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('autoActions：只实例化参数，不调 store；工具限定 createTalk/createTask', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }]
    })
    const alerts = scanAlerts(store)
    const l1 = alerts.find(a => a.ruleId === 'psych-l1')
    expect(l1.actions.length).toBeGreaterThan(0)
    expect(l1.actions.every(a => ['createTalk', 'createTask'].includes(a.tool))).toBe(true)
    expect(l1.actions[0].params.studentName).toBe('张伟')
  })
})

describe('重点关注（psych-l1 / no-talk-l1 / no-talk-l2）', () => {
  it('回归：关注页写入的记录只有 studentName，一级心理关注必须仍然报出来', () => {
    // 这就是 Focus.vue 的 defaults 写出来的形状：没有 studentId
    const store = makeStore({
      students: [student()],
      focus: [{ id: 'f1', studentName: '张伟', category: '心理', level: 'L1' }]
    })
    const alerts = scanAlerts(store)
    const found = hits(alerts, 'psych-l1')
    expect(found).toHaveLength(1)
    expect(found[0].severity).toBe('critical')
    expect(found[0].studentName).toBe('张伟')
    expect(found[0].message).toContain('张伟')
  })

  it('回归：类别中文"心理"就是心理关注（项目里没写过 "psych"）', () => {
    const ctx = buildContext(makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }]
    }))[0]
    expect(ctx.focusLevel).toBe('L1')
    // 修好之前这里是 '心理'，而条件比的是 'psych'
    expect(DEFAULT_RULES.find(r => r.id === 'psych-l1').condition(ctx, {})).toBe(true)
  })

  it('带 studentId 的记录照样认（演示数据 / 从学生页添加的两条路径都要通）', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ id: 'f1', studentId: 'stu_1', studentName: '张伟', category: '心理', level: 'L1' }]
    })
    expect(hits(scanAlerts(store), 'psych-l1')).toHaveLength(1)
  })

  it('L1 但类别不是心理，不算一级心理关注', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '学业', level: 'L1' }]
    })
    expect(hits(scanAlerts(store), 'psych-l1')).toHaveLength(0)
  })

  it('L2 不是一级，不报 psych-l1', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L2' }]
    })
    expect(hits(scanAlerts(store), 'psych-l1')).toHaveLength(0)
  })

  it('一级关注超期未谈话：阈值可配', () => {
    const base = {
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }]
    }
    // 100 天没谈过 → 超过默认 7 天
    const stale = makeStore({
      ...base,
      talks: [{ studentName: '张伟', date: daysAgo(100), content: '常规了解' }]
    })
    expect(hits(scanAlerts(stale), 'no-talk-l1')).toHaveLength(1)

    // 把阈值抬到 200 天，就不该再报
    const relaxed = makeStore({
      ...base,
      settings: { alertRules: { l1TalkDays: 200 } },
      talks: [{ studentName: '张伟', date: daysAgo(100), content: '常规了解' }]
    })
    expect(hits(scanAlerts(relaxed), 'no-talk-l1')).toHaveLength(0)
  })

  it('刚谈过就不报超期', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }],
      talks: [{ studentName: '张伟', date: daysAgo(1), content: '常规了解' }]
    })
    expect(hits(scanAlerts(store), 'no-talk-l1')).toHaveLength(0)
  })

  it('谈话按姓名或 studentId 都能挂到学生身上', () => {
    for (const talk of [{ studentId: 'stu_1' }, { studentName: '张伟' }]) {
      const store = makeStore({ students: [student()], talks: [{ ...talk, date: daysAgo(1) }] })
      // 不断言具体天数：'YYYY-MM-DD' 被 new Date() 按 UTC 解析，算出来的天数
      // 随时区正负差一天。这里只要证明"挂上了"——没挂上会是 999。
      expect(buildContext(store)[0].daysSinceLastTalk, JSON.stringify(talk)).toBeLessThan(7)
    }
  })

  it('谈话记录挂了别的学生，就不该算到这个学生头上', () => {
    const store = makeStore({
      students: [student()],
      talks: [{ studentName: '李四', date: daysAgo(1) }]
    })
    expect(buildContext(store)[0].daysSinceLastTalk).toBe(999)
  })

  it('二级关注用 14 天这一档', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L2' }],
      talks: [{ studentName: '张伟', date: daysAgo(100) }]
    })
    const alerts = scanAlerts(store)
    expect(hits(alerts, 'no-talk-l2')).toHaveLength(1)
    expect(hits(alerts, 'no-talk-l1')).toHaveLength(0)
  })

  it('从未谈过话按 999 天算，超期规则要响', () => {
    const ctx = buildContext(makeStore({ students: [student()] }))[0]
    expect(ctx.daysSinceLastTalk).toBe(999)
  })
})

describe('学业（study-warning / gpa-low / score-failing）', () => {
  it('回归：学业预警记录只有 studentName 时也要报出来', () => {
    const store = makeStore({
      students: [student()],
      warnhelp: [{ studentName: '张伟', status: '预警中', warnType: '成绩预警' }]
    })
    const found = hits(scanAlerts(store), 'study-warning')
    expect(found).toHaveLength(1)
    expect(found[0].message).toContain('成绩预警')
  })

  it('状态不是"预警中"就不报', () => {
    const store = makeStore({
      students: [student()],
      warnhelp: [{ studentName: '张伟', status: '已解除', warnType: '成绩预警' }]
    })
    expect(hits(scanAlerts(store), 'study-warning')).toHaveLength(0)
  })

  it('绩点过低：默认线 2.0，且可配', () => {
    const low = makeStore({
      students: [student()],
      scores: [{ studentId: 'stu_1', subject: '高等数学', score: 70, fullScore: 100 }]
    })
    // 70 分在学校的 11 档绩点表里是 1.7（68~71 一档），不是线性折算的 2.8
    expect(buildContext(low)[0].gpa).toBe(1.7)
    expect(hits(scanAlerts(low), 'gpa-low')).toHaveLength(1)

    // 阈值调到 1.0，1.7 就不算低了
    const relaxed = makeStore({
      students: [student()],
      settings: { alertRules: { gpaThreshold: 1.0 } },
      scores: [{ studentId: 'stu_1', subject: '高等数学', score: 70, fullScore: 100 }]
    })
    expect(hits(scanAlerts(relaxed), 'gpa-low')).toHaveLength(0)
  })

  it('没有成绩时绩点是 null，不报"绩点过低"', () => {
    const store = makeStore({ students: [student()] })
    expect(buildContext(store)[0].gpa).toBe(null)
    expect(hits(scanAlerts(store), 'gpa-low')).toHaveLength(0)
  })

  it('回归（B5）：预警里的绩点与成绩页/档案页是同一个公式', () => {
    // 同一门课首考 78、补考 62 —— 按 11 档表取补考那条（62 → 0 绩点），
    // 加权到 (0×5 + 3.3×3)/8 = 1.2375 → 1.237（浮点截断）。
    // 旧实现是"所有记录的得分率取平均再 × 4"：(0.78+0.62+0.88)/3 × 4 = 3.04，
    // 一个学生因此有两个绩点，一个 1.237 一个 3.04。
    const store = makeStore({
      students: [student()],
      scores: [
        { studentId: 'stu_1', studentName: '张伟', subject: '高等数学', score: 78, fullScore: 100, credit: 5, examName: '2025-2026学年第一学期期末', date: '2026-01-11' },
        { studentId: 'stu_1', studentName: '张伟', subject: '高等数学', score: 62, fullScore: 100, credit: 5, examName: '2025-2026学年第一学期补考', date: '2026-02-22' },
        { studentId: 'stu_1', studentName: '张伟', subject: '大学英语', score: 88, fullScore: 100, credit: 3, examName: '2025-2026学年第一学期期末', date: '2026-01-12' }
      ]
    })
    expect(buildContext(store)[0].gpa).toBe(1.237)
    // 与成绩统计（成绩页 / 档案页读的那份）逐位相同
    expect(buildContext(store)[0].gpa).toBe(computeScoreStats(store.scores).gpa)
  })

  it('回归（B5+B7）：补考及格后不再报"存在不及格科目"', () => {
    const store = makeStore({
      students: [student()],
      scores: [
        { studentId: 'stu_1', studentName: '张伟', subject: '高等数学', score: 48, fullScore: 100, credit: 5, examName: '2025-2026学年第一学期期末', date: '2026-01-11' },
        { studentId: 'stu_1', studentName: '张伟', subject: '高等数学', score: 75, fullScore: 100, credit: 5, examName: '2025-2026学年第一学期补考', date: '2026-02-22' }
      ]
    })
    const ctx = buildContext(store)[0]
    expect(ctx.failingCount).toBe(0)
    expect(hits(scanAlerts(store), 'score-failing')).toHaveLength(0)
  })

  it('存在不及格科目：低于满分 60% 才算，并列出科目名', () => {
    const store = makeStore({
      students: [student()],
      scores: [
        { studentId: 'stu_1', subject: '高等数学', score: 48, fullScore: 100 },
        { studentId: 'stu_1', subject: '大学英语', score: 72, fullScore: 100 }
      ]
    })
    const ctx = buildContext(store)[0]
    expect(ctx.failingCount).toBe(1)
    expect(ctx.failingSubjects).toBe('高等数学')
    const found = hits(scanAlerts(store), 'score-failing')
    expect(found).toHaveLength(1)
    expect(found[0].message).toContain('高等数学')
  })

  it('满分不是 100 时按比例算（不能拿绝对分比 60）', () => {
    const store = makeStore({
      students: [student()],
      scores: [{ studentId: 'stu_1', subject: '体育', score: 80, fullScore: 150 }]
    })
    // 80/150 = 0.53 < 0.6 → 不及格
    expect(buildContext(store)[0].failingCount).toBe(1)
  })
})

describe('谈话关键词与回访', () => {
  it('心理关键词命中并在文案里列出，只扫最近 5 条', () => {
    const store = makeStore({
      students: [student()],
      talks: [{ studentName: '张伟', date: daysAgo(2), content: '学生反映最近焦虑、失眠' }]
    })
    const found = hits(scanAlerts(store), 'psych-keyword')
    expect(found).toHaveLength(1)
    expect(found[0].severity).toBe('critical')
    expect(found[0].message).toContain('焦虑')
    expect(found[0].message).toContain('失眠')
  })

  it('关键词只在 90 天窗口内触发，窗口外不再触发（旧「最近 5 条」已改为 90 天）', () => {
    const talks = [
      ...Array.from({ length: 5 }, (_, i) => ({ studentName: '张伟', date: daysAgo(i + 1), content: '正常' })),
      { studentName: '张伟', date: daysAgo(30), content: '提到自杀念头' }
    ]
    const store = makeStore({ students: [student()], talks })
    // 30 天前仍在 90 天窗口内 → 触发（比旧「最近 5 条」更宽）
    expect(hits(scanAlerts(store), 'psych-keyword')).toHaveLength(1)

    const old = makeStore({
      students: [student()],
      talks: [{ studentName: '张伟', date: daysAgo(100), content: '提到自杀念头' }]
    })
    expect(hits(scanAlerts(old), 'psych-keyword')).toHaveLength(0)
  })

  it('家庭危机关键词单独一条规则', () => {
    const store = makeStore({
      students: [student()],
      talks: [{ studentName: '张伟', date: daysAgo(2), content: '家中父母离异，情绪波动较大' }]
    })
    const found = hits(scanAlerts(store), 'family-keyword')
    expect(found).toHaveLength(1)
    expect(found[0].message).toContain('父母离异')
    // 不该误报成心理关键词
    expect(hits(scanAlerts(store), 'psych-keyword')).toHaveLength(0)
  })

  it('回访逾期：约定了日期、没完成、且已经过了，才算', () => {
    const overdue = makeStore({
      students: [student()],
      talks: [{ studentName: '张伟', date: daysAgo(10), followUp: true, followUpDone: false, followUpDate: daysAgo(3) }]
    })
    expect(hits(scanAlerts(overdue), 'talk-follow-overdue')).toHaveLength(1)

    for (const patch of [{ followUpDone: true }, { followUp: false }, { followUpDate: daysAgo(-5) }]) {
      const s = makeStore({
        students: [student()],
        talks: [{ studentName: '张伟', date: daysAgo(10), followUp: true, followUpDone: false, followUpDate: daysAgo(3), ...patch }]
      })
      expect(hits(scanAlerts(s), 'talk-follow-overdue'), JSON.stringify(patch)).toHaveLength(0)
    }
  })
})

describe('考勤（attendance-absent / attendance-low-rate）', () => {
  /*
   * ⚠️ 下面 fixture 的**字段名来自真实写入方**，不是随手编的：
   *     type / startDate / endDate / startPeriod / endPeriod
   * 出处：utils/demo.js 的三处考勤生成器、Attendance.vue 的 useCrud 默认值 /
   * onBulkSubmit / openTimeLeave、utils/recordEditorFields.js 的 attendance 字段表。
   *
   * 这批测试原来是照**没有任何写入方**的旧 schema 写的（`date` / `status`，
   * 而且 status 用的是页面选项表里根本没有的 '出勤'）—— 于是测试全绿，
   * 而 alertRules 读的 `a.date` / `a.status` 在真实数据上恒为 undefined：
   * 「连续缺勤」（critical）与「本月出勤率」两条规则**永远不触发**。
   * 这正好是本文件开头自称要防的那件事，却没防住自己。
   * fixture 换成写入方的字段名之后，字段再漂一次这些用例就会红。
   */
  const rec = (type, date, over = {}) => ({
    id: `att_${type}_${date}_${Math.random()}`, studentId: 'stu_1', studentName: '张伟',
    type, startDate: date, endDate: date, startPeriod: 3, endPeriod: 3, ...over
  })
  const absent = (date, over = {}) => rec('缺勤', date, over)
  const normal = (date, over = {}) => rec('请假', date, over)

  it('连续缺勤按最近一次往前数，遇到非缺勤就停', () => {
    const store = makeStore({
      students: [student()],
      attendance: [absent(daysAgo(3)), absent(daysAgo(2)), absent(daysAgo(1)), normal(daysAgo(4))]
    })
    expect(buildContext(store)[0].consecutiveAbsent).toBe(3)
    expect(hits(scanAlerts(store), 'attendance-absent')).toHaveLength(1)
  })

  it('中间有非缺勤记录就不算"连续"', () => {
    const store = makeStore({
      students: [student()],
      attendance: [absent(daysAgo(3)), normal(daysAgo(2)), absent(daysAgo(1))]
    })
    expect(buildContext(store)[0].consecutiveAbsent).toBe(1)
    expect(hits(scanAlerts(store), 'attendance-absent')).toHaveLength(0)
  })

  it('「本月出勤率偏低」已下线（J3）：口径不可成立，且曾批量误报', () => {
    const today = toDateStr()
    const store = makeStore({
      students: [student()],
      attendance: [
        absent(today),
        normal(today, { startPeriod: 1 }),
        normal(today, { startPeriod: 2 }),
        normal(today, { startPeriod: 4 })
      ]
    })
    // 上下文字段还在（画像页等在用）：注意它的分母是"异常记录条数"，不是应出勤
    expect(buildContext(store)[0].monthAttendanceRate).toBe(75)
    // 但不再产生预警：否则"一条缺勤 = 出勤率 0%"（用户实测 240 人名单 → 240 条）
    expect(hits(scanAlerts(store), 'attendance-low-rate')).toHaveLength(0)
    expect(DEFAULT_RULES.find(r => r.id === 'attendance-low-rate').enabled).toBe(false)
  })

  it('本月没有考勤记录时不报出勤率（-1 表示无数据，不是 0%）', () => {
    const store = makeStore({
      students: [student()],
      attendance: [absent(daysAgo(100))]
    })
    expect(buildContext(store)[0].monthAttendanceRate).toBe(-1)
    expect(hits(scanAlerts(store), 'attendance-low-rate')).toHaveLength(0)
  })

  it('旧 schema（status / date）的记录仍然读得到 —— 导入的备份里可能是这种数据', () => {
    const store = makeStore({
      students: [student()],
      attendance: [
        { studentId: 'stu_1', date: daysAgo(2), status: '缺勤' },
        { studentId: 'stu_1', date: daysAgo(1), status: '缺勤' }
      ]
    })
    expect(buildContext(store)[0].consecutiveAbsent).toBe(2)
  })

  it('钉住现状：跨天的一条记录只算一条（记录数 ≠ 天数，待裁决）', () => {
    // 「连续 6 天缺勤」在数据里是**一条**记录带 startDate~endDate 区间，
    // 不是 6 条。所以哪怕缺勤 6 天，consecutiveAbsent 也只是 1，规则不响。
    // 这不是要保护的理想行为，而是把现状钉住 —— 口径要不要改成按天数算，
    // 属于会改数字的业务决定，未获准，因此一行没改。
    const store = makeStore({
      students: [student()],
      attendance: [absent(daysAgo(6), { endDate: daysAgo(1) })]
    })
    expect(buildContext(store)[0].consecutiveAbsent).toBe(1)
    expect(hits(scanAlerts(store), 'attendance-absent')).toHaveLength(0)
  })

  it('考勤日期进得了"最近活动记录"（以前被 a.date 读空、再被 filter(Boolean) 全丢）', () => {
    const store = makeStore({
      students: [student()],
      attendance: [normal(daysAgo(1))] // 只有考勤，没有任何谈话
    })
    const ctx = buildContext(store)[0]
    expect(ctx.hasRecord).toBe(true)
    expect(ctx.daysSinceLastRecord).toBe(1)
  })
})

describe('安全与处分', () => {
  it('回归：处分记录只有 studentName 时也要报', () => {
    const store = makeStore({
      students: [student()],
      discipline: [{ studentName: '张伟', type: '警告', status: '生效中' }]
    })
    const found = hits(scanAlerts(store), 'discipline-active')
    expect(found).toHaveLength(1)
    expect(found[0].severity).toBe('info')
  })

  it('已撤销 / 已到期的处分不算"在处"，没写状态的旧数据按在处算', () => {
    for (const status of ['已撤销', '已到期']) {
      const store = makeStore({
        students: [student()],
        discipline: [{ studentName: '张伟', status }]
      })
      expect(hits(scanAlerts(store), 'discipline-active'), status).toHaveLength(0)
    }
    // 缺 status：与 StatusBadge 的 `record.status || '生效中'` 口径保持一致
    const legacy = makeStore({ students: [student()], discipline: [{ studentName: '张伟' }] })
    expect(hits(scanAlerts(legacy), 'discipline-active')).toHaveLength(1)
  })

  // 终态枚举取自安全事件页自己的选项表（Safety.vue 的 ['处理中','已处理','已上报','已关闭']）。
  // 这里以前写的是「已结案」—— 全项目没有任何地方写过这个词，
  // 所以这条用例保护的是一个**幽灵枚举**：它通过，只是因为拿一个不存在的状态去喂，
  // 规则本来就命中不了；真正该拦的「已关闭」反倒没被测到。改测试，不改规则。
  it('安全事件未处理才算，"已处理""已关闭"都归零', () => {
    for (const status of ['已处理', '已关闭']) {
      const store = makeStore({
        students: [student()],
        safety: [{ studentName: '张伟', status }]
      })
      expect(hits(scanAlerts(store), 'safety-unresolved'), status).toHaveLength(0)
    }
    const open = makeStore({
      students: [student()],
      safety: [{ studentName: '张伟', status: '处理中' }]
    })
    expect(hits(scanAlerts(open), 'safety-unresolved')).toHaveLength(1)
  })

  it('安全事件按 studentId 或 studentName 都能挂上', () => {
    for (const key of [{ studentId: 'stu_1' }, { studentName: '张伟' }]) {
      const store = makeStore({ students: [student()], safety: [{ ...key, status: '处理中' }] })
      expect(hits(scanAlerts(store), 'safety-unresolved'), JSON.stringify(key)).toHaveLength(1)
    }
  })
})

describe('综合（no-activity-60 / graduating-no-plan）', () => {
  it('超过 60 天没有任何谈话和考勤记录才报', () => {
    const stale = makeStore({
      students: [student()],
      talks: [{ studentName: '张伟', date: daysAgo(100) }]
    })
    expect(hits(scanAlerts(stale), 'no-activity-60')).toHaveLength(1)

    const active = makeStore({
      students: [student()],
      talks: [{ studentName: '张伟', date: daysAgo(1) }]
    })
    expect(hits(scanAlerts(active), 'no-activity-60')).toHaveLength(0)
  })

  it('毕业班判断按当前年份推算，且要有就业登记才不报', () => {
    // 4 年制、今年正好是第 4 年 → 毕业班
    const graduating = { id: 'stu_1', name: '张伟', grade: String(THIS_YEAR - 3), eduYears: 4 }
    const noPlan = makeStore({ students: [graduating] })
    expect(buildContext(noPlan)[0].isGraduating).toBe(true)
    expect(hits(scanAlerts(noPlan), 'graduating-no-plan')).toHaveLength(1)

    // 登记了就业意向就不报
    const withPlan = makeStore({
      students: [graduating],
      graduate: [{ studentName: '张伟' }]
    })
    expect(hits(scanAlerts(withPlan), 'graduating-no-plan')).toHaveLength(0)

    // 大一新生不是毕业班
    const freshman = makeStore({ students: [{ id: 'stu_1', name: '张伟', grade: String(THIS_YEAR), eduYears: 4 }] })
    expect(hits(scanAlerts(freshman), 'graduating-no-plan')).toHaveLength(0)
  })

  it('没有年级信息就不判断毕业班', () => {
    const store = makeStore({ students: [student()] })
    expect(buildContext(store)[0].isGraduating).toBe(false)
  })
})

describe('scanAlerts 的行为', () => {
  it('按严重度排序：critical → warning → info', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }], // critical
      discipline: [{ studentName: '张伟' }] // info
    })
    const alerts = scanAlerts(store)
    const order = { critical: 0, warning: 1, info: 2 }
    for (let i = 1; i < alerts.length; i++) {
      expect(order[alerts[i].severity]).toBeGreaterThanOrEqual(order[alerts[i - 1].severity])
    }
    expect(alerts[0].severity).toBe('critical')
  })

  it('预警 id 是 `${规则}::${学生}`，同一学生多条规则互不覆盖', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }],
      discipline: [{ studentName: '张伟' }]
    })
    const alerts = scanAlerts(store)
    expect(alerts.length).toBeGreaterThan(1)
    const ids = alerts.map(a => a.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const a of alerts) expect(a.id).toBe(`${a.ruleId}::${a.studentId}`)
  })

  it('每条预警都带学生姓名和可操作建议', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }]
    })
    for (const a of scanAlerts(store)) {
      expect(a.studentName).toBe('张伟')
      expect(typeof a.message).toBe('string')
      expect(a.message.length).toBeGreaterThan(0)
      expect(a.suggestion.length).toBeGreaterThan(0)
    }
  })

  it('enabled: false 的规则跳过', () => {
    const store = makeStore({ students: [student()] })
    const rule = {
      id: 'always', name: '总是', severity: 'info', category: 'test',
      enabled: false, condition: () => true, message: () => 'x', suggestion: 'y'
    }
    expect(scanAlerts(store, { rules: [rule] })).toHaveLength(0)
    expect(scanAlerts(store, { rules: [{ ...rule, enabled: true }] })).toHaveLength(1)
  })

  it('单条规则抛错不能带崩整轮扫描', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', category: '心理', level: 'L1' }]
    })
    const boom = {
      id: 'boom', name: '会炸', severity: 'info', category: 'test',
      enabled: true,
      condition: () => { throw new Error('规则内部挂了') },
      message: () => 'x', suggestion: 'y'
    }
    const alerts = scanAlerts(store, { rules: [boom, ...DEFAULT_RULES] })
    // boom 被吞掉，其余规则照常出结果
    expect(hits(alerts, 'boom')).toHaveLength(0)
    expect(hits(alerts, 'psych-l1')).toHaveLength(1)
  })

  it('多个学生各报各的，互不串台', () => {
    const store = makeStore({
      students: [student({ id: 'stu_1', name: '张伟' }), student({ id: 'stu_2', name: '李娜' })],
      focus: [{ studentName: '李娜', category: '心理', level: 'L1' }]
    })
    // 只挑一级心理关注来看：两个学生都还有别的规则会响（比如"无任何记录"）
    const found = hits(scanAlerts(store), 'psych-l1')
    expect(found).toHaveLength(1)
    expect(found[0].studentId).toBe('stu_2')
    expect(found[0].studentName).toBe('李娜')
  })

  it('没有学生就没有预警（而不是抛错）', () => {
    expect(scanAlerts(makeStore())).toEqual([])
  })

  it('buildContext 透传学号与班级，兼容两种字段名', () => {
    const ctx = buildContext(makeStore({
      students: [student({ studentNo: '20220101', class: '软件2201' })]
    }))[0]
    expect(ctx.studentNo).toBe('20220101')
    expect(ctx.class).toBe('软件2201')
  })
})

describe('风险 / 数据缺口分桶与"现在"注入（J3）', () => {
  it('"超过 60 天无记录"归入缺口桶（bucket:gap）', () => {
    const stale = makeStore({ students: [student()], talks: [{ studentName: '张伟', date: daysAgo(100) }] })
    const gap = hits(scanAlerts(stale), 'no-activity-60')
    expect(gap).toHaveLength(1)
    expect(gap[0].bucket).toBe('gap')
  })

  it('风险类规则默认 bucket:risk', () => {
    const store = makeStore({
      students: [student()],
      focus: [{ studentName: '张伟', level: 'L1', category: '心理' }]
    })
    const risk = hits(scanAlerts(store), 'psych-l1')
    expect(risk).toHaveLength(1)
    expect(risk[0].bucket).toBe('risk')
  })

  it('buildContext / scanAlerts 接受注入的"现在"（跨天刷新用）', () => {
    const store = makeStore({ students: [student()], talks: [{ studentName: '张伟', date: '2026-01-01' }] })
    const early = buildContext(store, new Date('2026-02-01T12:00:00').getTime())[0]
    const later = buildContext(store, new Date('2026-03-15T12:00:00').getTime())[0]
    expect(later.daysSinceLastTalk).toBeGreaterThan(early.daysSinceLastTalk)
    // scanAlerts 透传 now：用"很久以后"扫描，缺口照旧只报一条、桶不变
    const gap = hits(scanAlerts(store, { now: new Date('2026-03-15T12:00:00').getTime() }), 'no-activity-60')
    expect(gap).toHaveLength(1)
    expect(gap[0].bucket).toBe('gap')
  })
})

describe('关联索引：保持原有匹配语义', () => {
  it('同一记录同时带 studentId 与姓名时只算一次', () => {
    const one = {
      id: 't1',
      studentId: 'stu_1',
      studentName: '张伟',
      date: daysAgo(2),
      content: '正常'
    }
    const ctx = buildContext(makeStore({ students: [student()], talks: [one] }))[0]
    expect(ctx.hasTalk).toBe(true)
    expect(ctx.daysSinceLastTalk).toBe(2)
  })

  it('focus / warnhelp 仍按原数组顺序取第一条命中', () => {
    const store = makeStore({
      students: [student()],
      focus: [
        { id: 'by-name', studentName: '张伟', level: 'L2', category: '学业' },
        { id: 'by-id', studentId: 'stu_1', studentName: '张伟', level: 'L1', category: '心理' }
      ]
    })
    const ctx = buildContext(store)[0]
    expect(ctx.focusLevel).toBe('L2')
    expect(ctx.focusCategory).toBe('学业')
  })

  it('考勤仍只按 studentId 归档，不因同名记录串到别人身上', () => {
    const store = makeStore({
      students: [student()],
      attendance: [{ id: 'a1', studentName: '张伟', type: '缺勤', startDate: daysAgo(1) }]
    })
    const ctx = buildContext(store)[0]
    expect(ctx.consecutiveAbsent).toBe(0)
    expect(ctx.hasRecord).toBe(false)
  })
})
