import { describe, it, expect } from 'vitest'
import { buildHtmlReport, escHtml, wantsReport } from '../src/renderer/src/utils/ai/htmlReport'

describe('escHtml：本地数据也要转义，报告页不能有注入点', () => {
  it('转义 < > & " \' 五类字符', () => {
    expect(escHtml('<img onerror=alert(1)>')).toBe('&lt;img onerror=alert(1)&gt;')
    expect(escHtml('"双引号" & 与号')).toBe('&quot;双引号&quot; &amp; 与号')
    expect(escHtml("a'b")).toBe('a&#39;b')
  })
  it('null / undefined / 数字转成空串或字符串，不抛错', () => {
    expect(escHtml(null)).toBe('')
    expect(escHtml(undefined)).toBe('')
    expect(escHtml(0)).toBe('0')
  })
})

describe('wantsReport：值不值得开报告页', () => {
  it('正文少于 6 行且无卡片 → 不开（聊天框自己放得下）', () => {
    expect(wantsReport({ authority: 'a\nb\nc\nd\ne' })).toBe(false)
    expect(wantsReport({})).toBe(false)
    expect(wantsReport(null)).toBe(false)
  })
  it('正文 ≥6 行 → 开', () => {
    expect(wantsReport({ authority: 'a\nb\nc\nd\ne\nf' })).toBe(true)
  })
  it('带结构化卡片 → 开（卡片在聊天框里是迷你版，报告页看全）', () => {
    expect(wantsReport({ authority: '一行', cards: [{ kind: 'bars', rows: [] }] })).toBe(true)
  })
})

describe('buildHtmlReport：一份完整的零依赖 HTML 文档', () => {
  const base = {
    question: '24安全1班 和 24材料1班 的成绩对比',
    authority: '筛选条件：本月（2026-10-01 ~ 2026-10-31）\n24安全1班 比 24材料1班 平均分高 1.2 分',
    cards: [{
      kind: 'bars',
      title: '两个班的平均分对比',
      rows: [
        { label: '24安全1班', value: 80, text: '80 分' },
        { label: '24材料1班', value: 78.8, text: '78.8 分' }
      ],
      delta: '24安全1班 比 24材料1班 平均分高 1.2 分'
    }],
    refs: [{ label: '成绩管理', route: '/scores' }],
    time: '10:30'
  }

  it('是完整文档：DOCTYPE、html、lang、meta viewport、闭合标签', () => {
    const h = buildHtmlReport(base)
    expect(h.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(h).toContain('<html lang="zh-CN">')
    expect(h).toContain('name="viewport"')
    expect(h).toContain('</html>')
    expect(h).toContain('<title>')
  })

  it('正文每一行都在报告里（且被转义后出现）', () => {
    const h = buildHtmlReport(base)
    expect(h).toContain('筛选条件：本月（2026-10-01 ~ 2026-10-31）')
    expect(h).toContain('24安全1班 比 24材料1班 平均分高 1.2 分')
  })

  it('卡片的值逐字带进报告（与聊天框同一批数字，只摆不重算）', () => {
    const h = buildHtmlReport(base)
    expect(h).toContain('80 分')
    expect(h).toContain('78.8 分')
    expect(h).toContain('两个班的平均分对比')
    expect(h).toContain('class="card-delta"')
    expect(h).toContain('24安全1班 比 24材料1班 平均分高 1.2 分')
  })

  it('卡片有多少行就画多少行 —— 报告页**不**沿用聊天框那条 12 条上限', () => {
    // 报告页的存在理由就是"看全"（见本文件 wantsReport 那条用例与 htmlReport.js
    // 文件头）。原来卡片在数据层被截到 12 条，于是这里画的也是 12 根柱子：
    // 标题写着「取前 100 名」的图只有 12 根，页面上没有任何一处说明少了 88 条。
    const rows = Array.from({ length: 100 }, (_, i) => ({
      label: `学生${i + 1}`, value: 100 - i, text: `${100 - i} 分`
    }))
    const h = buildHtmlReport({
      authority: '按学生的加权平均分排名（取前 100 名，从高到低）：',
      cards: [{ kind: 'bars', title: '排名', unit: '分', rows }]
    })
    expect((h.match(/class="bar-row"/g) || [])).toHaveLength(100)
    // 概览三项也是按全部行算的（原来按那 12 行算，"项数"会印成 12）
    expect(h).toContain('<b>100</b><em>项</em>')
  })

  it('trend 卡片走 SVG 折线面积图，标签只留认年月的部分', () => {
    const h = buildHtmlReport({
      authority: '近 6 个月的趋势\n2026-05：0 条',
      cards: [{ kind: 'trend', title: '谈话趋势', unit: '次', points: [
        { label: '2026-05', value: 0, text: '0 次' },
        { label: '2026-10', value: 3, text: '3 次' }
      ] }]
    })
    expect(h).toContain('class="trend-svg"')
    expect(h).toContain('<linearGradient')
    expect(h).toContain('5月')
    expect(h).toContain('10月')
    expect(h).toContain('3 次')
  })

  it('页面入口 refs 渲染成链接，route 转义防注入', () => {
    const h = buildHtmlReport({ ...base, refs: [{ label: '成绩管理', route: '/scores" onclick="x' }] })
    expect(h).toContain('class="ref"')
    expect(h).not.toContain('onclick="x')
    expect(h).toContain('成绩管理')
  })

  it('question 出现在页头徽标与 h1，time 显示', () => {
    const h = buildHtmlReport(base)
    expect(h).toContain('权威结论 · 本机数据算出')
    expect(h).toContain('<h1 class="report-question">24安全1班 和 24材料1班 的成绩对比</h1>')
    expect(h).toContain('10:30')
  })
})
