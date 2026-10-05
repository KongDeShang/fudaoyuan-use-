import { describe, it, expect } from 'vitest'
import {
  DATE_FORMATS, parseDateText, normalizeTitle, itemKey, resolveLink, validateRule
} from '../src/renderer/src/utils/feeds/extract.js'

/**
 * 采集规则引擎里**纯的那一半**（批次八 · 10a）。
 *
 * ── extractItems 为什么不在这里 ──────────────────────────────────────
 * 它要 `DOMParser`，而 vitest 的 environment 是 `node`（vite.config.mjs:69），
 * 仓库里也没有 jsdom / linkedom 之类的替代品 —— 这个应用是离线优先的，
 * 为一个测试再引一个 HTML 解析器进来，等于为了"测一遍"而多背一份运行时依赖。
 * 真正该走的路是**用真的解析器测**：extractItems 由真实应用里的探针
 * （.tmp-probe/probe-8a.cjs）拿真 HTML 跑，那里是 Chromium 的 DOMParser。
 *
 * 留在这里的这几条都是纯函数，而它们恰好是"判错不会报错"的那几处：
 * 日期猜错会让同一条通知两次抓取算出两个 key（去重失效）、链接没归一
 * 会让相对地址直接存成打不开的字符串、规则校验与引擎各判一套就会出现
 * "界面放行、引擎不收"。
 */

describe('parseDateText', () => {
  it('认常见的年月日写法并统一补零', () => {
    expect(parseDateText('2026-07-01')).toBe('2026-07-01')
    expect(parseDateText('2026-7-1')).toBe('2026-07-01')
    expect(parseDateText('2026年7月1日')).toBe('2026-07-01')
    expect(parseDateText('2026/07/01')).toBe('2026-07-01')
    expect(parseDateText('2026.7.1')).toBe('2026-07-01')
  })

  it('能从一段文字里把日期挑出来', () => {
    expect(parseDateText('发布时间：2026年7月1日 09:30')).toBe('2026-07-01')
    expect(parseDateText('2026-07-01 教务处')).toBe('2026-07-01')
  })

  it('不合法的时间点一律返回空串，**不猜**', () => {
    // 猜错一个日期，同一篇通知在上一次和这一次抓取里就会算出两个 key，去重失效
    expect(parseDateText('2026-13-01')).toBe('')
    expect(parseDateText('2026-00-10')).toBe('')
    expect(parseDateText('2026-07-32')).toBe('')
    expect(parseDateText('1899-01-01')).toBe('')
    expect(parseDateText('')).toBe('')
    expect(parseDateText(null)).toBe('')
    expect(parseDateText(undefined)).toBe('')
  })

  it('只写月日（很多列表页省略年份）时不硬凑一个年份出来', () => {
    expect(parseDateText('07-01')).toBe('')
    expect(parseDateText('7月1日')).toBe('')
  })

  it('指定写法后就不认别的写法了', () => {
    expect(parseDateText('2026/07/01', 'iso')).toBe('')
    expect(parseDateText('2026-07-01', 'cn')).toBe('')
    expect(parseDateText('2026年7月1日', 'cn')).toBe('2026-07-01')
    expect(parseDateText('2026/07/01', 'slash')).toBe('2026-07-01')
  })

  it('写法取值非法时退回 auto，而不是静默什么都不认', () => {
    expect(parseDateText('2026-07-01', '不存在的写法')).toBe('2026-07-01')
  })

  it('DATE_FORMATS 是界面下拉与引擎共用的那一份清单', () => {
    expect(DATE_FORMATS).toEqual(['auto', 'iso', 'cn', 'slash'])
    for (const f of DATE_FORMATS) expect(typeof parseDateText('2026-07-01', f)).toBe('string')
  })
})

describe('normalizeTitle', () => {
  it('换行、连续空格、全角空格都压成一个空格并去首尾', () => {
    expect(normalizeTitle('  关于  开展\n\n暑期　社会实践 的通知  ')).toBe('关于 开展 暑期 社会实践 的通知')
  })

  it('空值给空串，不给 "null" / "undefined" 这种字符串', () => {
    expect(normalizeTitle(null)).toBe('')
    expect(normalizeTitle(undefined)).toBe('')
    expect(normalizeTitle('')).toBe('')
  })
})

describe('itemKey', () => {
  it('标题的空格与大小写不影响判重', () => {
    const a = itemKey({ title: '关于 2026 年暑假的通知', date: '2026-07-01' })
    const b = itemKey({ title: '关于2026年暑假的通知\n', date: '2026-07-01' })
    expect(a).toBe(b)
  })

  it('日期不同就是两条（同名通知两批发）', () => {
    expect(itemKey({ title: '通知', date: '2026-07-01' }))
      .not.toBe(itemKey({ title: '通知', date: '2026-07-02' }))
  })

  it('标题不同就是两条', () => {
    expect(itemKey({ title: '甲', date: '2026-07-01' }))
      .not.toBe(itemKey({ title: '乙', date: '2026-07-01' }))
  })

  it('与链接无关：同一篇通知换了跟踪参数、换了域名，仍算同一条', () => {
    const a = itemKey({ title: '关于评奖的通知', date: '2026-07-01', url: 'https://a.example/1?id=9' })
    const b = itemKey({ title: '关于评奖的通知', date: '2026-07-01', url: 'https://b.example/x.htm' })
    expect(a).toBe(b)
  })
})

describe('resolveLink', () => {
  it('相对地址按列表页地址补成绝对地址', () => {
    expect(resolveLink('/info/1024/5678.htm', 'https://a.example/news/list.htm'))
      .toBe('https://a.example/info/1024/5678.htm')
    expect(resolveLink('5678.htm', 'https://a.example/news/list.htm'))
      .toBe('https://a.example/news/5678.htm')
    expect(resolveLink('../x.htm', 'https://a.example/news/list.htm'))
      .toBe('https://a.example/x.htm')
  })

  it('已经是绝对地址就原样留下', () => {
    expect(resolveLink('https://b.example/x.htm', 'https://a.example/')).toBe('https://b.example/x.htm')
  })

  it('不是网页地址的一律给空串 —— 存进去就是"点了没反应"', () => {
    for (const bad of ['javascript:void(0)', '#', '#top', 'mailto:a@b.c', '', '   ']) {
      expect(resolveLink(bad, 'https://a.example/'), bad).toBe('')
    }
  })

  it('认不出的文字按相对路径补全 —— 与浏览器的行为一致，不靠猜', () => {
    // `href="not a url"` 在浏览器里也是"相对当前目录找这个路径"。这里**不**按
    // "有没有空格/像不像地址"去否掉它：那种启发式正好会把合法的中文文件名
    // （很多内网列表真的这么写）误判成"没有链接"，而"没有链接"和"地址写错了"
    // 在界面上长得一样。
    expect(resolveLink('not a url', 'https://a.example/')).toBe('https://a.example/not%20a%20url')
    expect(resolveLink('关于评选的通知.pdf', 'https://a.example/news/list.htm'))
      .toBe('https://a.example/news/' + encodeURIComponent('关于评选的通知.pdf'))
  })

  it('只锚点的 href 不能变成"列表页自己" —— 那会让整页条目链到同一个地址', () => {
    expect(resolveLink('#', 'https://a.example/news/list.htm')).toBe('')
    expect(resolveLink('#content', 'https://a.example/news/list.htm')).toBe('')
    // 但真的带路径的锚点还是有效链接
    expect(resolveLink('x.htm#a', 'https://a.example/news/list.htm')).toBe('https://a.example/news/x.htm#a')
  })

  it('补不出绝对地址（没有基准）时给空串，不硬拼', () => {
    expect(resolveLink('/info/1.htm', '')).toBe('')
  })
})

describe('validateRule', () => {
  const ok = { listUrl: 'https://a.example/list.htm', selectors: { row: '.news-list li' } }

  it('地址与「条目行」都齐了才放行', () => {
    expect(validateRule(ok)).toEqual({ ok: true, error: '' })
  })

  it('缺地址说缺地址', () => {
    expect(validateRule({ selectors: { row: 'li' } }).ok).toBe(false)
    expect(validateRule({ selectors: { row: 'li' } }).error).toContain('列表页地址')
    expect(validateRule({ listUrl: '   ', selectors: { row: 'li' } }).ok).toBe(false)
  })

  it('地址不完整时说清楚要用 http:// 或 https:// 开头', () => {
    const r = validateRule({ listUrl: 'www.a.edu.cn/list.htm', selectors: { row: 'li' } })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('http')
  })

  it('别的协议不收', () => {
    const r = validateRule({ listUrl: 'ftp://a.example/list', selectors: { row: 'li' } })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('http/https')
  })

  it('缺「条目行」时说清楚缺的是哪一栏', () => {
    const r = validateRule({ listUrl: 'https://a.example/list', selectors: { title: 'a' } })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('条目行')
  })

  it('只有「条目行」是必填，标题/链接/日期留空是合法的（走默认写法）', () => {
    const r = validateRule({ listUrl: 'https://a.example/list', selectors: { row: 'li', title: '', link: '', date: '' } })
    expect(r.ok).toBe(true)
  })

  it('空对象、null 也不崩', () => {
    expect(validateRule(null).ok).toBe(false)
    expect(validateRule(undefined).ok).toBe(false)
    expect(validateRule({}).ok).toBe(false)
  })
})
