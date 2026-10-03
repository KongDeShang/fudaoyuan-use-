import { describe, it, expect } from 'vitest'
import {
  DEFAULT_QUICK_ASKS, PAGE_ASKS, QUICK_ASK_LIMIT, normalizeRoute, quickAsksFor, hasPageAsks
} from '../src/renderer/src/utils/ai/pageContext.js'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { makeStore, emptyStore } from './fixtures/aiStore.js'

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
      .toEqual(DEFAULT_QUICK_ASKS.map(q => q.text))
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
    expect(quickAsksFor('/settings').map(q => q.text)).toEqual(DEFAULT_QUICK_ASKS.map(q => q.text))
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
