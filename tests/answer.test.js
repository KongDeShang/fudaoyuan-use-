import { describe, it, expect } from 'vitest'
import {
  answerQuestion,
  helpText,
  maskName,
  isPsychCrisis,
  isPsychWatch
} from '../src/renderer/src/utils/ai/answer.js'
import { extractNumbers, verifyNumbersSubset, normalizeNarrated } from '../src/renderer/src/utils/ai/narrateValidators.js'
import { toDateStr } from '../src/renderer/src/utils/dates.js'

/**
 * 确定性层（规则引擎算数字）。
 *
 * 这里最该锁住的不是"某个数字对不对"，而是**两层之间的接口**：
 * plain 是第二层数字校验的白名单来源，text 是给用户看的。两者一旦能分叉，
 * 数字校验就会把自己的正确答案判成违规（或者反过来放行模型编的数字）。
 * 所以第一组用例专门钉这个不变量，而不是逐个数字去断言。
 */

/** 相对今天的日期字符串，让用例不随运行日期漂移 */
function dayOffset(n) {
  const d = new Date(toDateStr())
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

const MONTH = toDateStr().slice(0, 7)

/**
 * 一份"什么都有"的假 store。
 * 注意 focus / warnhelp / discipline / safety 只写 studentName —— 这是全项目既有约定
 * （useCrud 写出来的记录没有 studentId），buildContext 与各视图都按姓名匹配。
 * 假数据必须照抄这个形状，否则测出来的东西和线上不是一回事。
 */
function makeStore(overrides = {}) {
  const students = [
    { id: 's1', name: '张伟', studentNo: '2021001', class: '计算机1班', grade: '2021', eduYears: '4' },
    { id: 's2', name: '丁一', studentNo: '2021002', class: '计算机1班', grade: '2021', eduYears: '4' },
    { id: 's3', name: '李四', studentNo: '2021003', class: '计算机2班', grade: '2023', eduYears: '4' },
    { id: 's4', name: '王芳', studentNo: '2021004', class: '计算机2班', grade: '2023', eduYears: '4' }
  ]

  return {
    students,
    scores: [
      { id: 'sc1', studentId: 's1', studentName: '张伟', subject: '高等数学（一）', score: 78.5, fullScore: 100 },
      { id: 'sc2', studentId: 's2', studentName: '丁一', subject: '大学英语（二）', score: 52, fullScore: 100 },
      { id: 'sc3', studentId: 's3', studentName: '李四', subject: '数据结构', score: 91, fullScore: 100 },
      { id: 'sc4', studentId: 's4', studentName: '王芳', subject: '数据结构', score: 66, fullScore: 100 }
    ],
    // 本月内的谈话刻意用 `${MONTH}-NN` 而不是 dayOffset(-n)：
    // 后者在月初会落到上个月，让"本月完成 N 人次"随运行日期飘。下同。
    talks: [
      { id: 't1', studentId: 's1', studentName: '张伟', date: `${MONTH}-05`, followUp: true, followUpDone: false, followUpDate: dayOffset(2) },
      { id: 't2', studentId: 's2', studentName: '丁一', date: `${MONTH}-08`, followUp: true, followUpDone: false, followUpDate: dayOffset(-2) },
      // 40 天前必然落在上个月，可以安全用 offset
      { id: 't3', studentId: 's3', studentName: '李四', date: dayOffset(-40), followUp: false }
    ],
    tasks: [
      { id: 'k1', title: '完成学籍核对', status: 'todo', priority: 'P0', dueDate: dayOffset(-4) },
      { id: 'k2', title: '组织班会', status: 'doing', priority: 'P1', dueDate: dayOffset(5) },
      { id: 'k3', title: '上交总结', status: 'done', priority: 'P1', dueDate: dayOffset(-20) }
    ],
    warnhelp: [
      { id: 'w1', studentName: '丁一', warnType: '成绩预警', status: '预警中', date: dayOffset(-6) },
      { id: 'w2', studentName: '李四', warnType: '学分预警', status: '已帮扶', date: dayOffset(-20) }
    ],
    focus: [
      { id: 'f1', studentName: '张伟', level: 'L1', category: '心理' },
      { id: 'f2', studentName: '丁一', level: 'L2', category: '学业' },
      { id: 'f3', studentName: '李四', level: 'L3', category: '经济' }
    ],
    psych: [
      // 示例数据的 schema
      { id: 'p1', studentName: '张伟', level: '危机', scale: 'SCL-90', score: 280, relieved: false, date: dayOffset(-30) },
      // 「心理摸排」表单的 schema
      { id: 'p2', studentName: '王芳', riskLevel: '高危', scale: 'SDS', score: 62, date: dayOffset(-2) }
    ],
    attendance: [
      { id: 'a1', studentId: 's1', studentName: '张伟', date: `${MONTH}-03`, status: '出勤' },
      { id: 'a2', studentId: 's2', studentName: '丁一', date: `${MONTH}-03`, status: '缺勤' },
      { id: 'a3', studentId: 's2', studentName: '丁一', date: `${MONTH}-02`, status: '缺勤' },
      { id: 'a4', studentId: 's2', studentName: '丁一', date: `${MONTH}-01`, status: '缺勤' }
    ],
    graduate: [
      { id: 'g1', studentName: '张伟', status: '已签约', signDate: dayOffset(-10) },
      { id: 'g2', studentName: '丁一', status: '待就业' }
    ],
    // ── 只报条数/人数的域（口径未登记）──
    stay: [
      { id: 'st1', studentName: '李四', address: '校外某小区' },
      { id: 'st2', studentName: '王芳', address: '亲戚家' }
    ],
    dorm: [
      { id: 'd1', studentName: '张伟', room: '301', score: 95 },
      { id: 'd2', studentName: '丁一', room: '302', score: 88 }
    ],
    leave: [
      { id: 'lv1', studentName: '张伟', type: '事假', status: '已批准' }
    ],
    pcontact: [
      { id: 'pc1', studentName: '丁一', way: '电话', date: dayOffset(-3) }
    ],
    discipline: [
      { id: 'di1', studentName: '李四', level: '警告', reason: '旷课' }
    ],
    honor: [
      { id: 'ho1', studentName: '王芳', title: '三好学生' }
    ],
    finance: [
      { id: 'fi1', studentName: '李四', level: '一般困难' }
    ],
    party: [
      { id: 'pa1', studentName: '张伟', stage: '入党积极分子' }
    ],
    org: [
      { id: 'or1', studentName: '丁一', role: '团支书' }
    ],
    safety: [
      { id: 'sa1', studentName: '王芳', level: '一般', event: '宿舍用电' }
    ],
    comp: [
      { id: 'cp1', studentName: '张伟', name: '数学建模', award: '省级三等奖' }
    ],
    meeting: [
      { id: 'me1', title: '开学第一课', date: dayOffset(-5) }
    ],
    alumni: [
      { id: 'al1', studentName: '往届甲', year: '2020' }
    ],
    settings: {},
    ...overrides
  }
}

/** 一份全空的 store，用来验证"没数据"路径 */
function emptyStore() {
  return {
    students: [], scores: [], talks: [], tasks: [], warnhelp: [], focus: [],
    psych: [], attendance: [], graduate: [], discipline: [], safety: [], settings: {}
  }
}

/** 覆盖每一种意图的问法（每条都要求恰好命中它自己，宽泛意图不夹带） */
const QUESTIONS = {
  scores: '班里的成绩情况怎么样',
  psych: '有没有心理危机的学生',
  attendance: '这个月考勤怎么样',
  graduate: '毕业生就业落实情况如何',
  talks: '谈话和回访情况',
  tasks: '有多少待办任务逾期了',
  warnhelp: '学业预警的学生有几个',
  focus: '哪些学生需要重点关注',
  alerts: '有什么风险提醒吗',
  summary: '生成一份本月的工作总结',
  overview: '一共有多少学生',
  // ── 只报条数/人数的域 ──
  stay: '校外住宿有多少人',
  dorm: '宿舍检查情况',
  leave: '请假情况',
  pcontact: '家长联系记录',
  discipline: '有多少处分记录',
  honor: '评优情况',
  finance: '困难生有几个',
  party: '党员发展情况',
  org: '班团组织情况',
  safety: '安全事件',
  comp: '竞赛获奖情况',
  meeting: '班会开了几次',
  alumni: '往届校友情况'
}

/** 所有 refs 允许指向的真实页面（与 src/renderer/src/domains/ 下的目录一一对应） */
const KNOWN_ROUTES = new Set([
  '/students', '/scores', '/talks', '/tasks', '/focus', '/psych',
  '/attendance', '/graduate', '/warnhelp', '/ai',
  '/dorm', '/leave', '/pcontact', '/stay', '/discipline', '/honor',
  '/finance', '/party', '/org', '/safety', '/comp', '/meeting', '/alumni'
])

/* ───────────────────────── 1. 接口不变量（最要紧的一组） ───────────────────────── */

describe('answer.js · 两层之间的接口', () => {
  for (const [id, q] of Object.entries(QUESTIONS)) {
    it(`${id}：numbers 与 plain 同源，text 不越界`, () => {
      const a = answerQuestion(q, makeStore())
      expect(a.id).toBe(id)

      // numbers 必须就是 plain 的数字集合（不是"另一份手工维护的清单"）
      expect(a.numbers).toEqual(extractNumbers(a.plain))

      // 真正的契约：拿 plain 当白名单去校验 text，必须通过。
      // 这一条挂了，说明 text 里出现了 plain 里没有的数字 —— 数字校验会误杀自己。
      expect(verifyNumbersSubset(a.plain, a.text).ok).toBe(true)

      // text 每一行的数字都必须落在 numbers 里
      for (const n of extractNumbers(a.text)) {
        expect(a.numbers).toContain(n)
      }
    })
  }

  it('每个意图都产出非空 plain 与可读 text', () => {
    for (const q of Object.values(QUESTIONS)) {
      const a = answerQuestion(q, makeStore())
      expect(a.plain.length).toBeGreaterThan(0)
      expect(a.text.split('\n').length).toBeGreaterThan(0)
      expect(Array.isArray(a.refs)).toBe(true)
    }
  })

  it('refs 只指向真实注册的页面', () => {
    // 与 src/renderer/src/domains/ 下的目录名一一对应；写错路径等于把用户指向 404
    for (const q of Object.values(QUESTIONS)) {
      for (const ref of answerQuestion(q, makeStore()).refs) {
        expect(KNOWN_ROUTES.has(ref.route), `${q} 指向了不存在的路由 ${ref.route}`).toBe(true)
      }
    }
  })

  it('每条问法都声明 refs（有页面的域至少给一个入口）', () => {
    for (const [id, q] of Object.entries(QUESTIONS)) {
      const a = answerQuestion(q, makeStore())
      // summary/overview 是跨域合成，没有"自己的页面"，允许为空
      if (id === 'summary' || id === 'overview') continue
      expect(a.refs.length, `${id} 没给出可跳转的页面`).toBeGreaterThan(0)
    }
  })
})

/* ───────────────────────── 2. 意图分发 ───────────────────────── */

describe('answer.js · 意图分发', () => {
  it('「重点关注」归 focus，不会被 alerts 的「风险」截走', () => {
    expect(answerQuestion('哪些学生需要重点关注？', makeStore()).id).toBe('focus')
  })

  it('「预警」归 warnhelp（那是真实页面），「告警/提醒」归 alerts', () => {
    expect(answerQuestion('学业预警的学生有几个', makeStore()).id).toBe('warnhelp')
    expect(answerQuestion('有什么告警', makeStore()).id).toBe('alerts')
  })

  it('认不出来时不假装理解，也不编数字', () => {
    const a = answerQuestion('今天天气怎么样', makeStore())
    expect(a.id).toBe('help')
    expect(a.numbers).toEqual([])
    expect(a.text).toContain('理解不了')
  })

  it('helpText() 与兜底回答一致', () => {
    expect(helpText()).toBe(answerQuestion('随便说点什么', makeStore()).text)
  })
})

/* ───────────────────────── 3. 心理记录的两套 schema ───────────────────────── */

describe('answer.js · 心理记录两套 schema（本次移植查实的既有缺陷）', () => {
  it('isPsychCrisis 两套都认', () => {
    expect(isPsychCrisis({ level: '危机', relieved: false })).toBe(true)
    expect(isPsychCrisis({ riskLevel: '高危' })).toBe(true)
    expect(isPsychCrisis({ riskLevel: '中危' })).toBe(false)
    expect(isPsychCrisis({ level: '关注' })).toBe(false)
  })

  it('relieved 为真时两套都不算危机', () => {
    expect(isPsychCrisis({ level: '危机', relieved: true })).toBe(false)
    expect(isPsychCrisis({ riskLevel: '高危', relieved: true })).toBe(false)
  })

  it('isPsychWatch 认「关注」与「中危」', () => {
    expect(isPsychWatch({ level: '关注' })).toBe(true)
    expect(isPsychWatch({ riskLevel: '中危' })).toBe(true)
  })

  it('示例数据与表单数据各一条，两条都数得出来', () => {
    // 这是核心回归钉子：只认 p.level === '危机' 的老口径会漏掉表单录入的那条（王芳）
    const a = answerQuestion('有没有心理危机的学生', makeStore())
    expect(a.plain).toContain('2 条处于高危或危机状态')
  })

  it('心理记录带姓名，因此 narratable 必须为 false', () => {
    expect(answerQuestion('有没有心理危机的学生', makeStore()).narratable).toBe(false)
  })

  it('空心理数据时如实说明，不是回一句 0', () => {
    const a = answerQuestion('有没有心理危机的学生', emptyStore())
    expect(a.isEmpty).toBe(true)
    expect(a.plain).toContain('暂无心理摸排记录')
  })
})

/* ───────────────────────── 4. narratable：带姓名的结论不进叙述层 ───────────────────────── */

describe('answer.js · narratable 语义', () => {
  it('纯数字的结论可以送叙述层', () => {
    for (const q of ['班里的成绩情况怎么样', '有多少待办任务逾期了', '生成一份本月的工作总结', '毕业生就业落实情况如何']) {
      expect(answerQuestion(q, makeStore()).narratable).toBe(true)
    }
  })

  it('带真实姓名的结论一律不进叙述层', () => {
    // normalizeNarrated 的「一、二、」清洗规则在姓名密集文本里会误伤
    // （"丁一、李四" → "丁李四"），所以这些回答直接展示规则层原文
    for (const q of ['哪些学生需要重点关注', '学业预警的学生有几个', '有没有心理危机的学生', '这个月考勤怎么样']) {
      expect(answerQuestion(q, makeStore()).narratable).toBe(false)
    }
  })

  it('带姓名的结论不进叙述层，姓名在规则层原样保留', () => {
    const store = makeStore({
      focus: [
        { id: 'f1', studentName: '丁一', level: 'L1' },
        { id: 'f2', studentName: '李四', level: 'L1' }
      ]
    })
    const a = answerQuestion('哪些学生需要重点关注', store, { maskNames: false })
    expect(a.text).toContain('丁一、李四')
    expect(a.text).not.toContain('丁李四')
    expect(a.narratable).toBe(false)

    // 证明这个风险是真的、不是纸上谈兵：同一段文字一旦过了叙述层的清洗就会被打坏，
    // 而 narratable: false 的意义就是让它根本不经过那一层。
    const cleaned = normalizeNarrated('丁一、李四')
    expect(cleaned).not.toContain('丁一、李四')
    expect(cleaned).toBe('丁李四')
  })
})

/* ───────────────────────── 5. 隐私开关 ───────────────────────── */

describe('answer.js · 姓名脱敏', () => {
  it('maskName 保留姓氏，单字姓名不处理', () => {
    expect(maskName('张伟')).toBe('张*')
    expect(maskName('欧阳修')).toBe('欧**')
    expect(maskName('丁')).toBe('丁')
    expect(maskName('')).toBe('')
  })

  it('maskNames 默认开启：默认输出里没有全名', () => {
    const a = answerQuestion('哪些学生需要重点关注', makeStore())
    expect(a.text).toContain('张*')
    expect(a.text).not.toContain('张伟')
  })

  it('关掉 maskNames 后重点学生与预警名单显示全名', () => {
    const focus = answerQuestion('哪些学生需要重点关注', makeStore(), { maskNames: false })
    expect(focus.text).toContain('张伟')

    const warn = answerQuestion('学业预警的学生有几个', makeStore(), { maskNames: false })
    expect(warn.text).toContain('丁一')
  })

  it('心理记录不走隐私开关：无论如何都脱敏', () => {
    // 单字姓名「丁一」本身是两字，会脱敏成「丁*」；张伟 → 张*
    const a = answerQuestion('有没有心理危机的学生', makeStore(), { maskNames: false })
    expect(a.text).not.toContain('张伟')
    expect(a.text).not.toContain('王芳')
    expect(a.text).toContain('张*')
  })
})

/* ───────────────────────── 6. 各意图的数字口径 ───────────────────────── */

describe('answer.js · 口径', () => {
  it('成绩：分母是"填了满分的记录"，并在结论里自证', () => {
    const a = answerQuestion('班里的成绩情况怎么样', makeStore())
    expect(a.plain).toContain('已录入 4 条成绩，其中 4 条填写了满分')
    // (78.5+52+91+66)/4 = 71.875 → 71.9%
    expect(a.plain).toContain('平均得分率 71.9%')
    // 及格 3/4，优秀 1/4
    expect(a.plain).toContain('及格率 75%，优秀率 25%')
    expect(a.plain).toContain('不及格 1 条，涉及 1 名学生')
  })

  it('成绩：一条都没填满分时算不出得分率，如实说明', () => {
    const store = makeStore({ scores: [{ id: 'sc', studentName: '张伟', score: 80 }] })
    const a = answerQuestion('成绩怎么样', store)
    expect(a.narratable).toBe(false)
    expect(a.plain).toContain('都没有填写满分')
  })

  it('成绩：没有数据时指向真实存在的页面', () => {
    const a = answerQuestion('班里的成绩情况怎么样', emptyStore())
    expect(a.isEmpty).toBe(true)
    expect(a.text).toContain('成绩管理')
  })

  it('待办：逾期用 dates.isOverdue，不含已完成项', () => {
    const a = answerQuestion('有多少待办任务逾期了', makeStore())
    expect(a.plain).toContain('工作任务共 3 项')
    expect(a.plain).toContain('待办 1 项，进行中 1 项，已完成 1 项')
    // k1 逾期（P0），k3 已完成不算逾期
    expect(a.plain).toContain('已逾期 1 项，其中高优先级 1 项')
  })

  it('谈话：待回访与逾回访日期分开数', () => {
    const a = answerQuestion('谈话和回访情况', makeStore())
    expect(a.plain).toContain('共 3 条谈话记录，覆盖 3 名学生')
    expect(a.plain).toContain('本月完成 2 人次')
    // t1 待回访未到期，t2 待回访且已过期
    expect(a.plain).toContain('待回访 2 条，其中已逾回访日期 1 条')
  })

  it('重点学生：L1/L2/L3 分级计数', () => {
    const a = answerQuestion('哪些学生需要重点关注', makeStore())
    expect(a.plain).toContain('重点关注共 3 人：一级 1 人，二级 1 人，三级 1 人')
  })

  it('就业：落实率分母是登记总数，签约与落实分开说', () => {
    const a = answerQuestion('毕业生就业落实情况如何', makeStore())
    expect(a.plain).toContain('共登记 2 人')
    expect(a.plain).toContain('已签约 1 人，落实去向 1 人，落实率 50%')
    expect(a.plain).toContain('待就业 1 人')
  })

  it('考勤：复用 buildContext 的月出勤率与连续缺勤', () => {
    const a = answerQuestion('这个月考勤怎么样', makeStore())
    // s1 有 1 条出勤 → 100%；s2 有 3 条全缺 → 0%
    expect(a.plain).toContain('本月有考勤记录的学生 2 名，平均出勤率 50%')
    expect(a.plain).toContain('连续缺勤 3 次及以上的有 1 名')
  })

  it('考勤：本月无记录时如实说明', () => {
    const store = makeStore({ attendance: [] })
    const a = answerQuestion('这个月考勤怎么样', store)
    expect(a.isEmpty).toBe(true)
    expect(a.plain).toContain('本月还没有考勤记录')
  })

  it('概览：班级数按去重后的 class 统计', () => {
    const a = answerQuestion('一共有多少学生', makeStore())
    expect(a.plain).toContain('在册学生 4 名，分布在 2 个班级')
    expect(a.plain).toContain('重点关注 3 人')
  })

  it('总结：把几大块数字并成一段，且不带任何姓名', () => {
    const a = answerQuestion('生成一份本月的工作总结', makeStore())
    expect(a.plain).toContain('在册学生 4 名')
    expect(a.plain).toContain('本月完成谈话 2 人次，覆盖 2 名学生')
    expect(a.plain).toContain('学业预警中 1 条，一级重点关注 1 人，心理高危或危机 2 人')
    for (const name of ['张伟', '丁一', '李四', '王芳']) {
      expect(a.plain).not.toContain(name)
      expect(a.text).not.toContain(name)
    }
  })

  it('总结：超过 30 天没谈话的学生会被点出来', () => {
    const a = answerQuestion('生成一份本月的工作总结', makeStore())
    // s4 王芳没有任何谈话记录 → daysSinceLastTalk = 999
    expect(a.plain).toContain('超过 30 天没有谈话记录')
  })
})

/* ───────────────────────── 7. 空数据与异常路径 ───────────────────────── */

describe('answer.js · 兜底', () => {
  it('全空 store 下每种意图都不抛错', () => {
    for (const q of Object.values(QUESTIONS)) {
      expect(() => answerQuestion(q, emptyStore())).not.toThrow()
    }
  })

  it('store 缺集合时如实报错，而不是静默给个 0', () => {
    // buildContext 需要 store.students.map；缺了会抛，应被 intent 级 try/catch 兜住
    const a = answerQuestion('这个月考勤怎么样', { settings: {} })
    expect(a.plain).toContain('出错')
    expect(a.narratable).toBe(false)
  })

  it('空问题走兜底', () => {
    expect(answerQuestion('', makeStore()).id).toBe('help')
    expect(answerQuestion(null, makeStore()).id).toBe('help')
  })
})

/* ───────────────────────── 8. 多意图：一句话问好几件事 ───────────────────────── */

describe('answer.js · 多意图合并', () => {
  it('一句话问到两个具体域时，两块都答（命中即返回的老写法只答第一块）', () => {
    const a = answerQuestion('成绩和考勤都怎么样', makeStore())
    // 主意图是顺序上更靠前的 scores
    expect(a.id).toBe('scores')
    // 两块内容都在，不是只有成绩
    expect(a.plain).toContain('平均得分率')
    expect(a.plain).toContain('平均出勤率')
    // 标题把两块都列出来，用户看得出这是两件事的回答
    expect(a.title).toContain('成绩')
    expect(a.title).toContain('考勤')
  })

  it('合并后仍然满足接口不变量（plain 是 text 的唯一数字来源）', () => {
    const a = answerQuestion('成绩和考勤都怎么样', makeStore())
    expect(a.numbers).toEqual(extractNumbers(a.plain))
    expect(verifyNumbersSubset(a.plain, a.text).ok).toBe(true)
    for (const n of extractNumbers(a.text)) {
      expect(a.numbers).toContain(n)
    }
  })

  it('合并后 refs 去重且都指向真实页面', () => {
    const a = answerQuestion('谈话记录和待办任务', makeStore())
    expect(a.id).toBe('talks')
    const routes = a.refs.map(r => r.route)
    expect(routes).toContain('/talks')
    expect(routes).toContain('/tasks')
    // 同一个页面被两个意图都引用时只留一条
    expect(new Set(routes).size).toBe(routes.length)
  })

  it('只要有一段带姓名，整份就不进叙述层', () => {
    // 纯数字的 scores + 带姓名的 attendance（有连续缺勤学生）→ 整份不可叙述
    const a = answerQuestion('成绩和考勤都怎么样', makeStore())
    expect(a.containsNames).toBe(true)
    expect(a.narratable).toBe(false)
    // 结论里确实没漏出姓名（脱敏照旧生效）
    expect(a.text).not.toContain('丁一')
  })

  it('两段都不带姓名时可以进叙述层', () => {
    // scores 与 tasks 都是纯数字口径
    const a = answerQuestion('成绩和待办任务', makeStore())
    expect(a.containsNames).toBe(false)
    expect(a.narratable).toBe(true)
  })

  it('一段有数据一段没有时，说的是"这个域暂无 + 那个域有 N 条"，不整体报无数据', () => {
    const store = makeStore({ scores: [] })
    const a = answerQuestion('成绩和待办任务', store)
    expect(a.isEmpty).toBe(false) // tasks 有数据 → 整体不是"暂无数据"
    expect(a.plain).toContain('暂无成绩数据')
    expect(a.plain).toContain('工作任务共 3 项')
  })

  it('两段都没数据才算 isEmpty', () => {
    const a = answerQuestion('成绩和待办任务', emptyStore())
    expect(a.isEmpty).toBe(true)
  })

  it('宽泛意图不与具体意图合并 —— 「学生的预警」不夹带班级概况', () => {
    // 没有这条规则的话，凡是出现「学生」二字都会被塞一段"在册学生 N 名"
    const a = answerQuestion('学业预警的学生有几个', makeStore())
    expect(a.id).toBe('warnhelp')
    expect(a.plain).not.toContain('在册学生')
    expect(a.plain).not.toContain('分布在')
  })

  it('没有具体意图命中时，宽泛意图才出场', () => {
    expect(answerQuestion('一共有多少学生', makeStore()).id).toBe('overview')
    expect(answerQuestion('生成一份本月的工作总结', makeStore()).id).toBe('summary')
  })

  it('单个意图命中时行为与合并前一致（id/内容都不变）', () => {
    const a = answerQuestion('班里的成绩情况怎么样', makeStore())
    expect(a.id).toBe('scores')
    expect(a.title).toBe('成绩分布') // 只有一块时不加分隔符
    expect(a.plain).not.toContain('出勤率')
  })

  it('某个意图算崩时，其余部分的结论仍然给出来', () => {
    // 缺 students 会让 buildAttendance 抛；scores 不依赖它，应照常出数
    const a = answerQuestion('成绩和考勤都怎么样', { scores: [{ score: 80, fullScore: 100 }], settings: {} })
    expect(a.plain).toContain('平均得分率') // scores 正常
    expect(a.plain).toContain('出错')       // attendance 如实报错
    expect(a.narratable).toBe(false)
  })
})

/* ─────────────────── 9. 登记类域：只报条数与人数（口径未登记） ─────────────────── */

describe('answer.js · 登记类域计数', () => {
  it('报条数与涉及人数', () => {
    const a = answerQuestion('宿舍检查情况', makeStore())
    expect(a.id).toBe('dorm')
    expect(a.plain).toContain('宿舍管理共 2 条记录')
    expect(a.plain).toContain('涉及 2 名学生')
  })

  it('记录里没有 studentName 时不说"涉及 N 名学生"（没有这个字段就别硬凑口径）', () => {
    const a = answerQuestion('班会开了几次', makeStore())
    expect(a.id).toBe('meeting')
    expect(a.plain).toContain('主题班会共 1 条记录')
    expect(a.plain).not.toContain('名学生')
  })

  it('没有数据时如实说暂无，并给出可跳转的页面', () => {
    const a = answerQuestion('有多少处分记录', emptyStore())
    expect(a.isEmpty).toBe(true)
    expect(a.plain).toContain('暂无记过处分记录')
    expect(a.refs.map(r => r.route)).toContain('/discipline')
  })

  it('每个登记类域都答得出自己，不会互相串台', () => {
    const expectIds = {
      stay: '校外住宿有多少人', dorm: '宿舍检查情况', leave: '请假情况',
      pcontact: '家长联系记录', discipline: '有多少处分记录', honor: '评优情况',
      finance: '困难生有几个', party: '党员发展情况', org: '班团组织情况',
      safety: '安全事件', comp: '竞赛获奖情况', meeting: '班会开了几次',
      alumni: '往届校友情况'
    }
    for (const [id, q] of Object.entries(expectIds)) {
      expect(answerQuestion(q, makeStore()).id, `${q} 应归 ${id}`).toBe(id)
    }
  })

  it('「校外住宿」归 stay 不归 dorm —— 词表里 dorm 不含「住宿」', () => {
    // 「住宿」单独出现含义模糊（宿舍里住还是校外住），刻意不放进任何词表
    expect(answerQuestion('校外住宿有多少人', makeStore()).id).toBe('stay')
    const a = answerQuestion('宿舍管理怎么样', makeStore())
    expect(a.id).toBe('dorm')
    expect(a.plain).not.toContain('校外住宿')
  })

  it('「往届毕业生」同时命中 graduate 与 alumni 是**已知且有意**的重叠', () => {
    // 两者是"毕业生"这一话题的两拨人（在校落实率 / 往届校友），合并作答不算错。
    // 钉住它是为了以后有人觉得奇怪时，能看到这里已经说明过、不是漏网。
    const a = answerQuestion('往届毕业生情况', makeStore())
    expect(a.id).toBe('graduate') // 顺序上 graduate 在前
    expect(a.plain).toContain('落实率')        // graduate 的内容
    expect(a.plain).toContain('往届毕业生共')  // alumni 的内容
  })

  it('宽泛意图不与登记类域合并（「宿舍有多少人」不带班级概况）', () => {
    const a = answerQuestion('宿舍有多少人', makeStore())
    expect(a.id).toBe('dorm')
    expect(a.plain).not.toContain('在册学生')
  })
})
