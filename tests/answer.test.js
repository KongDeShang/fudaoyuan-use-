import { describe, it, expect } from 'vitest'
import {
  answerQuestion,
  helpText,
  maskName,
  isPsychCrisis,
  isPsychWatch
} from '../src/renderer/src/utils/ai/answer.js'
import { extractNumbers, verifyNumbersSubset, normalizeNarrated } from '../src/renderer/src/utils/ai/narrateValidators.js'
import { aggregateRates } from '../src/renderer/src/utils/scoreStats.js'
import { taskOverview } from '../src/renderer/src/utils/taskStats.js'
import { employmentStats } from '../src/renderer/src/utils/graduateStats.js'

/**
 * 确定性层（规则引擎算数字）。
 *
 * 这里最该锁住的不是"某个数字对不对"，而是**两层之间的接口**：
 * plain 是第二层数字校验的白名单来源，text 是给用户看的。两者一旦能分叉，
 * 数字校验就会把自己的正确答案判成违规（或者反过来放行模型编的数字）。
 * 所以第一组用例专门钉这个不变量，而不是逐个数字去断言。
 */

// 假 store 与评测集（tests/eval.test.js）**共用同一份**，见 tests/fixtures/aiStore.js
import { makeStore, emptyStore, dayOffset } from './fixtures/aiStore.js'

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
  summary: '生成本月的总结',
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
    expect(a.text).toContain('不在本机工作台的数据范围里')
    expect(a.failureGuide.code).toBe('UNPARSED')
  })

  it('helpText() 仍保留欢迎块用的静态说明', () => {
    expect(helpText()).toContain('我能直接答')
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

/* ───────────────────────── 5. 隐私开关已删除：一律显示全名 ───────────────────────── */

describe('answer.js · 姓名展示', () => {
  it('maskName 工具保留姓氏（工具本身仍可用，但规则层已不再调用）', () => {
    expect(maskName('张伟')).toBe('张*')
    expect(maskName('欧阳修')).toBe('欧**')
    expect(maskName('丁')).toBe('丁')
    expect(maskName('')).toBe('')
  })

  it('默认输出直接显示全名（隐私开关已删除，数据纯本机）', () => {
    const a = answerQuestion('哪些学生需要重点关注', makeStore())
    expect(a.text).toContain('张伟')
    expect(a.text).not.toContain('张*')
  })

  it('兼容旧参数 maskNames: false，行为不变', () => {
    const focus = answerQuestion('哪些学生需要重点关注', makeStore(), { maskNames: false })
    expect(focus.text).toContain('张伟')

    const warn = answerQuestion('学业预警的学生有几个', makeStore(), { maskNames: false })
    expect(warn.text).toContain('丁一')
  })

  it('心理记录同样显示全名', () => {
    const a = answerQuestion('有没有心理危机的学生', makeStore())
    expect(a.text).toContain('张伟')
    expect(a.text).toContain('王芳')
  })
})

/* ───────────────────────── 6. 各意图的数字口径 ───────────────────────── */

describe('answer.js · 口径', () => {
  it('成绩：分母是"有分数的记录"，并在结论里自证', () => {
    const a = answerQuestion('班里的成绩情况怎么样', makeStore())
    expect(a.plain).toContain('按 4 条有分数的成绩计算')
    // (78.5+52+91+66)/4 = 71.875 → 71.9%
    expect(a.plain).toContain('平均得分率 71.9%')
    // 及格 3/4，优秀 1/4
    expect(a.plain).toContain('及格率 75%，优秀率 25%')
    expect(a.plain).toContain('不及格 1 条，涉及 1 名学生')
  })

  it('成绩：缺满分按百分制 100 计，而不是整条剔除（B3）', () => {
    // 与成绩页（Scores.vue academicPct / scoreStats.fullScoreOf）同一口径。
    // 旧实现把没填满分的记录整条丢掉，于是导入的"只有分数没有满分"的成绩表
    // 在 AI 这里算不出任何东西，成绩页却算得好好的。
    const store = makeStore({
      scores: [
        { id: 'sc1', studentName: '张伟', score: 80 },
        { id: 'sc2', studentName: '丁一', score: 50 }
      ]
    })
    const a = answerQuestion('成绩怎么样', store)
    expect(a.narratable).toBe(true)
    expect(a.plain).toContain('2 条未填满分，按百分制 100 计')
    expect(a.plain).toContain('平均得分率 65.0%')
    expect(a.plain).toContain('及格率 50%，优秀率 0%')
    expect(a.plain).toContain('不及格 1 条，涉及 1 名学生')
  })

  it('成绩：没填分数的记录不进分母（旧写法按 0 分算）', () => {
    // 「重修中」的演示数据就是 score: '' 这种形状，旧写法 `s.score || 0`
    // 把它当成 0 分，凭空造出一条不及格。
    const store = makeStore({
      scores: [
        { id: 'sc1', studentName: '张伟', score: '90', fullScore: '100' },
        { id: 'sc2', studentName: '张伟', score: '', fullScore: '100' }
      ]
    })
    const a = answerQuestion('成绩怎么样', store)
    expect(a.plain).toContain('按 1 条有分数的成绩计算')
    expect(a.plain).toContain('平均得分率 90.0%')
    expect(a.plain).toContain('没有不及格记录')
  })

  it('成绩：优秀率按得分率判，不按绝对分（与成绩页统一到 EXCELLENT_RATIO）', () => {
    // 满分 80 考 70（87.5%）算优秀 —— 成绩页旧写法按绝对分判 `>= 85`，
    // 这种卷子在页面上不算优秀，AI 这边算，同一个班两个优秀率。
    const a = answerQuestion('成绩怎么样', makeStore({
      scores: [{ id: 'sc1', studentName: '张伟', score: '70', fullScore: '80' }]
    }))
    expect(a.plain).toContain('优秀率 100%')
    // 反过来也一样：满分 200 考 90 分（45%）不算优秀，
    // 而按绝对分 `90 >= 85` 会被算进去。
    const b = answerQuestion('成绩怎么样', makeStore({
      scores: [{ id: 'sc1', studentName: '张伟', score: '90', fullScore: '200' }]
    }))
    expect(b.plain).toContain('及格率 0%，优秀率 0%')
  })

  it('成绩：三个率与 scoreStats.aggregateRates 逐字相同（只有一个出口）', () => {
    // 这条钉的是"AI 不再自己 filter().length 算一遍" ——
    // 旧写法在这里内联了优秀率公式并硬编码 0.85。
    const scores = [
      { id: 'sc1', studentName: '张伟', score: '90', fullScore: '100' },
      { id: 'sc2', studentName: '张伟', score: '30', fullScore: '50' },
      { id: 'sc3', studentName: '丁一', score: '', fullScore: '100' },
      { id: 'sc4', studentName: '丁一', score: '59', fullScore: '100' }
    ]
    const r = aggregateRates(scores)
    const a = answerQuestion('成绩怎么样', makeStore({ scores }))
    expect(a.plain).toContain(`平均得分率 ${r.avgRate.toFixed(1)}%`)
    expect(a.plain).toContain(`及格率 ${r.passRate}%，优秀率 ${r.excellentRate}%`)
    expect(a.plain).toContain(`不及格 ${r.failed} 条`)
  })

  it('成绩：一条都没填分数时算不出得分率，如实说明', () => {
    const store = makeStore({ scores: [{ id: 'sc', studentName: '张伟', score: '', fullScore: 100 }] })
    const a = answerQuestion('成绩怎么样', store)
    expect(a.narratable).toBe(false)
    expect(a.plain).toContain('还没有填分数')
  })

  it('成绩：没有数据时指向真实存在的页面', () => {
    const a = answerQuestion('班里的成绩情况怎么样', emptyStore())
    expect(a.isEmpty).toBe(true)
    expect(a.text).toContain('成绩管理')
  })

  it('待办：逾期判定与任务页/首页同一处（taskStats），不含已完成项', () => {
    const a = answerQuestion('有多少待办任务逾期了', makeStore())
    expect(a.plain).toContain('工作任务共 3 项')
    expect(a.plain).toContain('待办 1 项，进行中 1 项，已完成 1 项')
    // k1 逾期（P0），k3 已完成不算逾期
    expect(a.plain).toContain('已逾期 1 项，其中高优先级 1 项')
  })

  it('待办：四个数与 taskStats.taskOverview 逐字相同（只有一个出口）', () => {
    // 这条钉的是"AI 不再自己 filter().length 算一遍"。
    // 旧写法用的是 dates.isOverdue（Date 比大小），而任务页和首页用的是
    // YYYY-MM-DD 字符串比大小 —— 截止日一旦不是零填充的（导入的表格常常是
    // 2026/10/5），同一批任务在页面和 AI 里逾期条数就不一样。
    const tasks = [
      { id: 'k1', title: 'a', status: 'todo', priority: 'P0', dueDate: dayOffset(-4) },
      { id: 'k2', title: 'b', status: 'doing', priority: 'P1', dueDate: dayOffset(5) },
      { id: 'k3', title: 'c', status: 'done', priority: 'P1', dueDate: dayOffset(-20) },
      // 斜杠日期：字符串比较下永不逾期（已知坏行为，已在 taskStats 注释里登记）。
      // 年份必须取今年 —— 逐字符比较时年份先分胜负，写死一个旧年份测的就不是斜杠了。
      { id: 'k4', title: 'd', status: 'todo', priority: 'P0', dueDate: `${dayOffset(0).slice(0, 4)}/1/1` }
    ]
    const o = taskOverview(tasks)
    const a = answerQuestion('有多少待办任务逾期了', makeStore({ tasks }))
    expect(a.plain).toContain(`工作任务共 ${o.total} 项`)
    expect(a.plain).toContain(`待办 ${o.todo} 项，进行中 ${o.doing} 项，已完成 ${o.done} 项`)
    expect(a.plain).toContain(`已逾期 ${o.overdue} 项，其中高优先级 ${o.overdueHigh} 项`)
    expect(o.overdue).toBe(1)   // 旧写法（Date 比大小）会数成 2 —— 把 k4 也算进去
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

  it('就业：四个数与 graduateStats.employmentStats 逐字相同（只有一个出口）', () => {
    // 这条钉的是"AI 不再照抄就业页那段四行公式"。
    // 以前两边各写一遍同样的算式，今天算出同一个数、没有任何测试会红 ——
    // 改一处漏一处之后，两边**看起来都还是对的**。
    const graduate = [
      { id: 'g1', studentName: '张伟', status: '已签约' },
      { id: 'g2', studentName: '丁一', status: '升学' },
      { id: 'g3', studentName: '李四', status: '待就业' },
      { id: 'g4', studentName: '王芳', status: '未就业' },
      { id: 'g5', studentName: '赵敏', status: '灵活就业' }
    ]
    const s = employmentStats(graduate)
    const a = answerQuestion('毕业生就业落实情况如何', makeStore({ graduate }))
    expect(a.plain).toContain(`就业去向共登记 ${s.total} 人`)
    expect(a.plain).toContain(`已签约 ${s.signed} 人，落实去向 ${s.employed} 人，落实率 ${s.rate}%`)
    expect(a.plain).toContain(`待就业 ${s.pending} 人`)
    expect(s.rate).toBe(60)   // 5 人里 3 人落实（已签约/升学/灵活就业）
  })

  it('考勤：复用 buildContext 的月缺勤占比与连续缺勤', () => {
    const a = answerQuestion('这个月考勤怎么样', makeStore())
    // s1 有 1 条异常（非缺勤）→ 缺勤占比 0%；s2 有 3 条全缺 → 100%
    expect(a.plain).toContain('本月有考勤记录的学生 2 名，平均缺勤占比 50%')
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
    const a = answerQuestion('生成本月的总结', makeStore())
    expect(a.plain).toContain('在册学生 4 名')
    expect(a.plain).toContain('本月完成谈话 2 人次，覆盖 2 名学生')
    expect(a.plain).toContain('学业预警中 1 条，一级重点关注 1 人，心理高危或危机 2 人')
    for (const name of ['张伟', '丁一', '李四', '王芳']) {
      expect(a.plain).not.toContain(name)
      expect(a.text).not.toContain(name)
    }
  })

  it('总结：超过 30 天没谈话的学生会被点出来', () => {
    const a = answerQuestion('生成本月的总结', makeStore())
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
    expect(a.plain).toContain('平均缺勤占比')
    // 标题把两块都列出来，用户看得出这是两件事的回答
    expect(a.title).toContain('成绩')
    expect(a.title).toContain('考勤')
  })

  it('ids 列出**全部**命中的意图 —— 光看 id 分不清答了几件事', () => {
    // id 只是第一个；评测集与"答了哪几个域"的展示都要 ids（见 tests/eval.test.js）
    const a = answerQuestion('成绩和考勤都怎么样', makeStore())
    expect(a.ids).toEqual(['scores', 'attendance'])
    expect(a.ids[0]).toBe(a.id)

    // 单意图时是 [id]，不是 undefined —— 调用方不必分两种情况
    const one = answerQuestion('班里的成绩情况怎么样', makeStore())
    expect(one.ids).toEqual(['scores'])

    // 兜底（help）也算一个"意图"
    expect(answerQuestion('今天天气怎么样', makeStore()).ids).toEqual(['help'])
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
    // 隐私开关已删除：结论里直接显示全名
    expect(a.text).toContain('丁一')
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
    // '生成本月的总结' 只命中 broad 的 summary；'工作总结'是具体意图（worksummary）
    expect(answerQuestion('生成本月的总结', makeStore()).id).toBe('summary')
    expect(answerQuestion('生成一份工作总结', makeStore()).id).toBe('worksummary')
  })

  it('单个意图命中时行为与合并前一致（id/内容都不变）', () => {
    const a = answerQuestion('班里的成绩情况怎么样', makeStore())
    expect(a.id).toBe('scores')
    expect(a.title).toBe('成绩分布') // 只有一块时不加分隔符
    expect(a.plain).not.toContain('缺勤占比')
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


/* ───────────────────────── 7. 学生信息与记录查询（按姓名直接取数） ───────────────────────── */

describe('answer.js · 学生信息查询', () => {
  it('「姓名 + 字段词」返回对应档案字段（完整显示，不脱敏）', () => {
    const a = answerQuestion('张伟的电话', makeStore())
    expect(a.id).toBe('studentInfo')
    expect(a.text).toContain('张伟')
    expect(a.text).toContain('计算机1班')
    expect(a.text).toContain('13800000001')
  })

  it('多个字段词一次返回（如「电话以及身份证号」）', () => {
    const a = answerQuestion('张伟的电话以及身份证号', makeStore())
    expect(a.text).toContain('电话')
    expect(a.text).toContain('13800000001')
    expect(a.text).toContain('530102200101010011')
  })

  it('宿舍/紧急联系人/家庭情况需要拼装，字段齐全', () => {
    const a = answerQuestion('张伟的宿舍', makeStore())
    expect(a.text).toContain('2号楼301')

    const b = answerQuestion('张伟的紧急联系人', makeStore())
    expect(b.text).toContain('张建国')
    expect(b.text).toContain('（父亲）')
    expect(b.text).toContain('13900000001')

    const c = answerQuestion('张伟的家庭情况', makeStore())
    expect(c.text).toContain('3 口人')
    expect(c.text).toContain('李秀英')
    expect(c.text).toContain('高血压，长期服药')
  })

  it('只给姓名时返回常用档案信息（force 路径）', () => {
    const a = answerQuestion('张伟', makeStore())
    expect(a.id).toBe('studentInfo')
    expect(a.text).toContain('学号')
    expect(a.text).toContain('2021001')
    expect(a.text).toContain('13800000001')
  })

  it('姓名在册名单里查不到 → 明确提示，不落兜底 help', () => {
    const a = answerQuestion('马娜的电话', makeStore())
    expect(a.id).toBe('studentInfo')
    expect(a.text).toContain('没有找到叫「马娜」的学生档案')
    expect(a.isEmpty).toBe(true)
  })

  it('重名学生：全部列出（带班级区分）', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张伟', studentNo: '2021001', class: '计算机1班', grade: '2021', phone: '13800000001' },
        { id: 's5', name: '张伟', studentNo: '2023001', class: '计算机3班', grade: '2023', phone: '13800000005' }
      ]
    })
    const a = answerQuestion('张伟的电话', store)
    expect(a.text).toContain('13800000001')
    expect(a.text).toContain('13800000005')
    expect(a.text).toContain('计算机1班')
    expect(a.text).toContain('计算机3班')
  })

  it('模糊写法「张*」也能匹配到学生', () => {
    const a = answerQuestion('张*的电话', makeStore())
    expect(a.id).toBe('studentInfo')
    expect(a.text).toContain('13800000001')
  })

  it('新增字段词：性别/班级/年龄（口语问法）', () => {
    const a = answerQuestion('张伟是男的女的', makeStore())
    expect(a.id).toBe('studentInfo')
    expect(a.text).toContain('性别：男')

    const b = answerQuestion('张伟在哪个班', makeStore())
    expect(b.id).toBe('studentInfo')
    expect(b.text).toContain('班级：计算机1班')

    const c = answerQuestion('张伟多大', makeStore())
    expect(c.id).toBe('studentInfo')
    expect(c.text).toContain('2001-01-01')
    expect(c.text).toContain('岁')
  })

  it('字段与业务域同时命中 → 合并回答（如「成绩和宿舍」）', () => {
    const a = answerQuestion('张伟的成绩和宿舍', makeStore())
    expect(a.id).toBe('studentMixed')
    // 宿舍字段 + 成绩记录都在，且宿舍只作为字段出现一次
    expect(a.text).toContain('2号楼301')
    expect(a.text).toContain('【成绩】共 1 条')
    expect(a.text).not.toContain('【宿舍管理】')
  })
})

describe('answer.js · 学生关联记录查询', () => {
  it('「姓名 + 域词」返回该生在该域的记录明细', () => {
    const a = answerQuestion('李四的处分', makeStore())
    expect(a.id).toBe('studentRecords')
    expect(a.text).toContain('【处分记录】共 1 条')
    expect(a.text).toContain('警告')
    expect(a.text).toContain('旷课')
  })

  it('点名了具体域但无记录 → 如实说「暂无记录」', () => {
    const a = answerQuestion('张伟的处分', makeStore())
    expect(a.id).toBe('studentRecords')
    expect(a.text).toContain('【处分记录】暂无记录')
  })

  it('「姓名 + 所有记录」遍历全部学生关联集合', () => {
    const a = answerQuestion('张伟的所有记录', makeStore())
    expect(a.id).toBe('studentRecords')
    expect(a.text).toContain('【谈话记录】共 1 条')
    expect(a.text).toContain('【考勤记录】共 1 条')
    expect(a.text).toContain('【党团发展】共 1 条')
  })

  it('「姓名 + 成绩」查该生成绩（统计意图的词表复用）', () => {
    const a = answerQuestion('张伟的成绩', makeStore())
    expect(a.id).toBe('studentRecords')
    expect(a.text).toContain('【成绩】共 1 条')
    expect(a.text).toContain('高等数学')
  })
})

describe('answer.js · 兜底的可点出口（E4 澄清式兜底）', () => {
  it('兜底回答最多给一个下一步，不再回填通用按钮清单', () => {
    const a = answerQuestion('今天天气怎么样', makeStore())
    expect(a.id).toBe('help')
    expect(a.suggest.length).toBeLessThanOrEqual(1)
    for (const q of a.suggest) {
      expect(typeof q.label).toBe('string')
      expect(typeof q.text).toBe('string')
    }
  })

  it('没有更贴近的引导时，可以用一个本页问法收尾', () => {
    const mine = [{ label: '本月考勤', text: '这个月考勤怎么样' }]
    const a = answerQuestion('今天天气怎么样', makeStore(), { suggest: mine })
    expect(a.suggest[0]).toEqual(mine[0])
    expect(a.suggest).toHaveLength(1)
  })

  it('suggest 是**问法**不是结论 —— 不进 text/plain，也不参与数字白名单', () => {
    const a = answerQuestion('推荐几本书', makeStore())
    expect(a.text).not.toContain('班里的成绩情况')
    expect(a.plain).not.toContain('班里的成绩情况')
    // 问法里带没带数字都不该影响"兜底回答不含数字"这条（那些数字不是结论）
    const b = answerQuestion('推荐几本书', makeStore(), {
      suggest: [{ label: '近30天', text: '近30天的考勤怎么样' }]
    })
    expect(extractNumbers(b.text)).toEqual([])
    expect(b.numbers).toEqual([])
  })

  it('形状不对的条目被丢掉，不会渲染成点不动的空按钮', () => {
    for (const bad of [[null], [{}], [{ label: 'x' }], [{ text: 'y' }], 'not-an-array', 42]) {
      const a = answerQuestion('推荐几本书', makeStore(), { suggest: bad })
      expect(Array.isArray(a.suggest)).toBe(true)
      expect(a.suggest.length).toBeLessThanOrEqual(1)
      for (const q of a.suggest) expect(q.label && q.text).toBeTruthy()
    }
  })

  it('泛问先请用户说清，跑题则如实说不在数据范围', () => {
    const vague = answerQuestion('我该怎么办', makeStore())
    expect(vague.clarify).toBe(true)
    expect(vague.text).toContain('你想查学生、成绩、考勤、谈话，还是待办')
    expect((vague.text.match(/[？?]/g) || []).length).toBe(1)

    const offTopic = answerQuestion('今天天气怎么样', makeStore())
    expect(offTopic.clarify).toBe(false)
    expect(offTopic.text).toContain('不在本机工作台的数据范围里')
    expect(offTopic.text).not.toContain('我能直接答')
    expect(offTopic.text).not.toContain('你是想问哪方面')
  })

  it('能答的问法一律不带 clarify 标记 —— 标记只属于兜底那一种回答', () => {
    for (const q of ['班里的成绩情况怎么样', '这个月考勤怎么样', '张伟的成绩']) {
      expect(answerQuestion(q, makeStore()).clarify, `${q} 被当成了泛问`).toBe(false)
    }
  })

  it('两边都还是"零数字、零 refs" —— 加出口没有把兜底变成另一种东西', () => {
    for (const q of ['我该怎么办', '这学期情况如何', '帮我看看有没有需要处理的事']) {
      const a = answerQuestion(q, makeStore())
      expect(a.id, q).toBe('help')
      expect(extractNumbers(a.text), `${q} 的兜底里出现了数字`).toEqual([])
      expect(a.refs, `${q} 的兜底指向了页面`).toEqual([])
    }
  })
})

describe('复合问题与指代', () => {
  it('当前班级范围能解析「这个班」，并拆成成绩+考勤', () => {
    const a = answerQuestion('帮我看这个班成绩和考勤', makeStore(), { context: { className: '计算机1班' } })
    expect(a.text).not.toContain('没有找到这个班级')
    expect(a.text).toContain('按当前筛选出的')
    expect(a.text).toContain('考勤')
  })
})
