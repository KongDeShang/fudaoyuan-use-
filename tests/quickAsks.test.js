import { describe, it, expect } from 'vitest'
import {
  DEFAULT_QUICK_ASKS, PAGE_ASKS, QUICK_ASK_LIMIT, normalizeRoute, quickAsksFor, hasPageAsks
} from '../src/renderer/src/utils/ai/pageContext.js'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { makeStore, emptyStore } from './fixtures/aiStore.js'
import { buildScope, scopedStoreForAi } from '../src/renderer/src/ai-core/classScope.js'

/**
 * 快捷问法。这一组只钉一件事：**按钮点下去必须真答得出来**。
 *
 * 这一排按钮出现在三个地方（输入区上方、「试试」、兜底回答里），用户对它的信任是
 * 一次性的 —— 点两下都回"这个问题我暂时还答不了"，第三下他就再也不点了，
 * 而这时候他本来只是想问成绩。所以"每条问法都命中一个真实意图"不是锦上添花，
 * 是这个功能成立的前提。
 *
 * 办法是把问法真的扔进 answerQuestion 里跑一遍，看落不落到 help。加问法的人
 * 不用自觉，兜底就红。
 */

const store = makeStore()

describe('快捷问法 · 路由归一', () => {
  it('去掉查询串、hash、末尾斜杠，空值归一到 /', () => {
    expect(normalizeRoute('/scores')).toBe('/scores')
    expect(normalizeRoute('/scores/')).toBe('/scores')
    expect(normalizeRoute('/scores?class=24安全1班')).toBe('/scores')
    expect(normalizeRoute('/scores#top')).toBe('/scores')
    expect(normalizeRoute('')).toBe('/')
    expect(normalizeRoute(null)).toBe('/')
    expect(normalizeRoute(undefined)).toBe('/')
  })

  it('子路由不向父级回退 —— 学生详情页给的是通用清单，不是学生档案页的清单', () => {
    // 回退会给出"哪些学生需要重点关注"这类只在列表页成立的问法，
    // 而用户此刻看的是某一个具体的人
    expect(hasPageAsks('/students/s1')).toBe(false)
    expect(quickAsksFor('/students/s1').map(q => q.text))
      .toEqual(DEFAULT_QUICK_ASKS.slice(0, QUICK_ASK_LIMIT).map(q => q.text))
  })
})

describe('快捷问法 · 取哪几条', () => {
  it('有贴身问法的页面：贴身的排前面，不够的用通用清单补齐', () => {
    const list = quickAsksFor('/attendance')
    expect(list[0].label).toBe('本月考勤')
    expect(list.map(q => q.text)).toContain('这个月考勤怎么样')
    // 补齐后仍是一整排，不会只剩两条
    expect(list.length).toBe(QUICK_ASK_LIMIT)
    // 贴身的在前、通用在后：补齐来的第一条必须是默认清单的第一条
    expect(list.map(q => q.text).indexOf(DEFAULT_QUICK_ASKS[0].text))
      .toBeGreaterThan(0)
  })

  it('名单外的页面（设置、本地模型……）给通用清单', () => {
    expect(hasPageAsks('/settings')).toBe(false)
    expect(quickAsksFor('/settings').map(q => q.text))
      .toEqual(DEFAULT_QUICK_ASKS.slice(0, QUICK_ASK_LIMIT).map(q => q.text))
  })

  it('同一句问法不重复出现，且不超过上限', () => {
    for (const route of ['/home', '/students', '/scores', '/psych', '/settings']) {
      const texts = quickAsksFor(route).map(q => q.text)
      expect(new Set(texts).size, `${route} 的问法有重复`).toBe(texts.length)
      expect(texts.length).toBeLessThanOrEqual(QUICK_ASK_LIMIT)
      expect(texts.length, `${route} 一条都没给`).toBeGreaterThan(0)
    }
  })

  it('返回的是副本 —— 调用方改了不会污染下一个人拿到的清单', () => {
    const a = quickAsksFor('/scores')
    a[0].label = '改坏了'
    a.push({ label: '多出来的', text: 'x' })
    expect(quickAsksFor('/scores')[0].label).not.toBe('改坏了')
    expect(quickAsksFor('/scores').length).toBe(QUICK_ASK_LIMIT)
    expect(DEFAULT_QUICK_ASKS[0].label).not.toBe('改坏了')
  })
})

describe('快捷问法 · 点下去必须真答得出来', () => {
  it('每一个页面的每一条问法都命中真实意图（落回 help 就是骗人）', () => {
    const bad = []
    for (const [route, asks] of Object.entries(PAGE_ASKS)) {
      for (const q of asks) {
        const a = answerQuestion(q.text, store)
        // 帮自己兜底的问法不算：用户点的是"我该问什么"，不该再得到一份"我能答什么"
        if (a.id === 'help') bad.push(`${route} → 「${q.text}」落到了兜底`)
        // 全名脱敏的问法也不行：用户点它是为了看数字，不是为了"查无此人"
        if (a.id === 'studentInfo' && a.isEmpty) bad.push(`${route} → 「${q.text}」查无此人`)
      }
    }
    expect(bad, `\n  ${bad.join('\n  ')}\n`).toEqual([])
  })

  it('通用清单同理 —— 它在每个页面都会被摆到用户面前', () => {
    for (const q of DEFAULT_QUICK_ASKS) {
      const a = answerQuestion(q.text, store)
      expect(a.id, `通用问法「${q.text}」落到了兜底`).not.toBe('help')
    }
  })

  it('标签不重复、不超长（一排按钮挤成两行就失去"给个引子"的意义）', () => {
    const all = [...DEFAULT_QUICK_ASKS, ...Object.values(PAGE_ASKS).flat()]
    for (const q of all) {
      expect(q.label.trim().length, `「${q.text}」的标签是空的`).toBeGreaterThan(0)
      expect(q.label.length, `标签太长：${q.label}`).toBeLessThanOrEqual(5)
      expect(q.text.trim().length, `「${q.label}」的问法是空的`).toBeGreaterThan(0)
    }
  })

  it('空库里也不抛错 —— 页面上没有数据不是按钮失效的理由', () => {
    const s = emptyStore()
    for (const q of [...DEFAULT_QUICK_ASKS, ...Object.values(PAGE_ASKS).flat()]) {
      expect(() => answerQuestion(q.text, s), `「${q.text}」在空库上抛错了`).not.toThrow()
    }
  })
})

/* ══════════════ 批次二 · 2A：没有数据的问法不摆出来 ══════════════ */

const ALL_ASKS = [
  ...Object.entries(PAGE_ASKS).flatMap(([route, asks]) => asks.map(q => ({ route, ...q }))),
  ...DEFAULT_QUICK_ASKS.map(q => ({ route: '(default)', ...q }))
]
/** 登记里出现过的集合名，用来核对"是不是写了不存在的集合" */
const KNOWN_COLLECTIONS = new Set(Object.keys(makeStore()))

describe('快捷问法 · 数据可用性', () => {
  it('不传 store = 老行为，一条都不筛（老调用方、评测集逐字不变）', () => {
    expect(quickAsksFor('/finance').map(q => q.text)).toContain('困难生有几个')
    expect(quickAsksFor('/finance').length).toBe(QUICK_ASK_LIMIT)
  })

  it('传了 store：没有数据的问法不出现，别的照旧', () => {
    const s = makeStore()
    s.finance = []
    const texts = quickAsksFor('/finance', QUICK_ASK_LIMIT, { store: s }).map(q => q.text)
    expect(texts).not.toContain('困难生有几个')
    expect(texts).not.toContain('资助情况')
    // 缺口用通用清单补上，不会因为筛掉两条就只剩一排空缺
    expect(texts.length).toBeGreaterThan(0)
    expect(texts).toContain('班里的成绩情况怎么样')
  })

  it('requires 是数组时**每一份**都要有（「考勤和谈话情况」少一边就只剩半句）', () => {
    const s = makeStore()
    s.talks = []
    expect(quickAsksFor('/attendance', QUICK_ASK_LIMIT, { store: s }).map(q => q.text))
      .not.toContain('考勤和谈话情况')
    // 考勤还在 → 只依赖考勤的那两条不受牵连
    expect(quickAsksFor('/attendance', QUICK_ASK_LIMIT, { store: s }).map(q => q.text))
      .toContain('这个月考勤怎么样')
  })

  it('作用域 store（班委端）：只按本班数据判断"有没有"，外班记录不算可用', () => {
    // 缺陷批 2 补漏（2026-11-18）：面板把作用域 store 传给问法推荐，
    // 外班记录不能撑起一条"点了必然查不到"的问法。
    const s = makeStore({ settings: { cadreWorkspace: { name: '计算机1班' } } })
    const scoped = scopedStoreForAi(s, buildScope('计算机1班', s.students))
    // fixture 里 warnhelp 是丁一（1班）+ 李四（2班）：把本班那条去掉，只留外班
    s.warnhelp = [{ id: 'w2', studentName: '李四', warnType: '学分预警', status: '已帮扶', date: '2025-09-10' }]
    expect(quickAsksFor('/warnhelp', QUICK_ASK_LIMIT, { store: scoped }).map(q => q.text))
      .not.toContain('学业预警的学生有几个')
    // 本班有记录时照常出现（作用域不能把该推的也筛掉）
    s.warnhelp = [{ id: 'w1', studentName: '丁一', warnType: '成绩预警', status: '预警中', date: '2025-09-10' }]
    expect(quickAsksFor('/warnhelp', QUICK_ASK_LIMIT, { store: scoped }).map(q => q.text))
      .toContain('学业预警的学生有几个')
  })

  it('requiresAny：只要有一份数据就留着（跨栏目汇总不该被单个空栏目拖走）', () => {
    const s = makeStore()
    for (const k of ['scores', 'talks', 'warnhelp', 'focus', 'attendance', 'graduate', 'discipline']) s[k] = []
    // 只剩 safety 有数据，「有什么风险提醒吗」仍然答得出来
    expect(quickAsksFor('/home', QUICK_ASK_LIMIT, { store: s }).map(q => q.text))
      .toContain('有什么风险提醒吗')
    s.safety = []
    expect(quickAsksFor('/home', QUICK_ASK_LIMIT, { store: s }).map(q => q.text))
      .not.toContain('有什么风险提醒吗')
  })

  it('集合不是数组（没加载 / 名字写错）一律当空，不当"有"', () => {
    const s = makeStore()
    delete s.finance
    expect(quickAsksFor('/finance', QUICK_ASK_LIMIT, { store: s }).map(q => q.text))
      .not.toContain('困难生有几个')
  })

  it('⚠️ 每一条问法都登记了依赖 —— 漏登记的那条会在空库上杵着，点了什么都没有', () => {
    const missing = ALL_ASKS.filter(q => !q.requires && !q.requiresAny).map(q => `${q.route} → ${q.text}`)
    expect(missing, `\n  ${missing.join('\n  ')}\n`).toEqual([])
  })

  it('⚠️ 登记的并非"想当然"，而是**真的读了那份数据**（照着实况逐条核）', () => {
    // 这条是防"按所在页面想当然地登记"：站到 /scores 页就写 requires: 'scores'，
    // 可「学业预警的学生有几个」读的其实是 warnhelp 记录 —— 登记错了，
    // 清空 scores 它照样留着，而清空 warnhelp 它才该消失。
    // 办法：把登记的集合全清空，答案必须有变化；没变化说明依赖写错了。
    const bad = []
    for (const q of ALL_ASKS) {
      const keys = q.requires ? (Array.isArray(q.requires) ? q.requires : [q.requires]) : (q.requiresAny || [])
      const s = makeStore()
      for (const k of keys) s[k] = []
      const full = answerQuestion(q.text, makeStore())
      const cut = answerQuestion(q.text, s)
      if (cut.plain === full.plain) bad.push(`${q.route} → 「${q.text}」清空 ${keys.join('/')} 后答案没变`)
    }
    expect(bad, `\n  ${bad.join('\n  ')}\n`).toEqual([])
  })

  it('登记里不出现不存在的集合名（写错了会让它永远不出现）', () => {
    const bad = []
    for (const q of ALL_ASKS) {
      const keys = q.requires ? (Array.isArray(q.requires) ? q.requires : [q.requires]) : (q.requiresAny || [])
      for (const k of keys) if (!KNOWN_COLLECTIONS.has(k)) bad.push(`${q.route} → ${q.text} → ${k}`)
    }
    expect(bad, `\n  ${bad.join('\n  ')}\n`).toEqual([])
  })

  it('不登记学生名册 —— 那是所有问法共同的前提，登记了会让整排按钮一起消失', () => {
    for (const q of ALL_ASKS) {
      const keys = q.requires ? (Array.isArray(q.requires) ? q.requires : [q.requires]) : (q.requiresAny || [])
      expect(keys, `${q.text} 登记了 students`).not.toContain('students')
    }
  })
})

describe('快捷问法 · 时间信号', () => {
  const on = (iso, route = '/scores', store = makeStore()) =>
    quickAsksFor(route, QUICK_ASK_LIMIT, { store, now: new Date(`${iso}T09:00:00`) })

  it('不传 now 就没有时间信号 —— 否则同一份代码周一和周二给出不同清单', () => {
    expect(quickAsksFor('/scores', QUICK_ASK_LIMIT, { store: makeStore() })[0].label).toBe('课程情况')
    expect(on('2026-10-05')[0].label).toBe('本周待办')
  })

  it('五种信号各命中一次，且都带一句说得出为什么的推荐理由', () => {
    const at = (iso) => on(iso)[0]
    expect(at('2026-03-02').label).toBe('开学摸底')   // 3 月开学初
    expect(at('2026-09-01').label).toBe('开学摸底')   // 9 月开学初
    expect(at('2026-06-15').label).toBe('期末考勤')   // 6 月期末
    expect(at('2026-12-07').label).toBe('期末考勤')   // 12 月期末
    expect(at('2026-04-15').label).toBe('期中提醒')   // 4 月期中
    expect(at('2026-05-02').label).toBe('月度总结')   // 月初
    expect(at('2026-10-05').label).toBe('本周待办')   // 10 月的一个周一
    for (const iso of ['2026-03-02', '2026-06-15', '2026-04-15', '2026-05-02', '2026-10-05']) {
      expect(at(iso).reason, `${iso} 的信号没有理由`).toBeTruthy()
    }
  })

  it('学期节点优先于周一 —— 9 月 7 日既是开学初又是周一，留信息量大的那条', () => {
    expect(on('2026-09-07')[0].label).toBe('开学摸底')
  })

  it('没有时间信号的问法列时，页面清单原样不动', () => {
    // 2 月既不是开学初也不是期末/期中，那天只看页面清单
    const list = on('2026-02-11')
    expect(list.map(q => q.text)).toContain('班里的成绩情况怎么样')
    expect(list.every(q => q.reason === null)).toBe(true)
  })

  it('时间信号自己没有数据就顺延到下一条命中的信号，不硬推一个空的', () => {
    const s = makeStore()
    s.attendance = []
    // 6 月 15 日是期末，但一条考勤都没有 → 不能推「这个月考勤怎么样」
    const list = quickAsksFor('/scores', QUICK_ASK_LIMIT, { store: s, now: new Date('2026-06-15T09:00:00') })
    expect(list.map(q => q.text)).not.toContain('这个月考勤怎么样')
    expect(list[0].label).not.toBe('期末考勤')
  })

  it('所有信号都没数据时不硬加一条，页面清单照给', () => {
    const s = makeStore()
    s.tasks = []
    // 10 月 5 日只有「本周待办」命中，tasks 为空 → 一条时间信号都不加
    const list = quickAsksFor('/tasks', QUICK_ASK_LIMIT, { store: s, now: new Date('2026-10-05T09:00:00') })
    expect(list[0].reason).toBeNull()
    expect(list[0].label).not.toBe('本周待办')
  })

  it('时间信号的问法不许和页面清单里的重复（同一排按钮出现两个一样的字）', () => {
    const texts = on('2026-10-05', '/tasks').map(q => q.text)
    expect(new Set(texts).size).toBe(texts.length)
  })

  it('时间信号也要占上限的名额，不会多挤出一个按钮', () => {
    expect(on('2026-10-05', '/scores').length).toBeLessThanOrEqual(QUICK_ASK_LIMIT)
  })

  it('时间信号用的句子必须是**已经在册**的问法 —— 顺手编一句没人验证过的就是骗人', () => {
    const known = new Set(ALL_ASKS.map(q => q.text))
    for (const iso of ['2026-03-02', '2026-06-15', '2026-04-15', '2026-05-02', '2026-10-05']) {
      expect(known.has(on(iso)[0].text), `${iso} 的信号不在册`).toBe(true)
    }
  })
})
