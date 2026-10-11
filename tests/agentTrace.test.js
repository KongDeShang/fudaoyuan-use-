import { describe, it, expect } from 'vitest'
import { formatAgentTrace, minimalTraceFor } from '../src/renderer/src/utils/ai/agentTrace.js'

/**
 * 推理过程面板的整形（第 3 期收尾）。
 *
 * 这一层决定的只是"界面上看到什么"，但它守着一件事：**把过程如实摆出来**。
 * 所以用例里没有过滤、没有美化 —— 失败的结果也照原样出现在面板里。
 */

const action = (toolId, args, thought) => ({ role: 'action', toolId, args, thought })
const obs = (text, ok) => ({ role: 'observation', toolId: 'x', text, ok })

describe('formatAgentTrace', () => {
  it('非数组 / 空 → 空（面板不画）', () => {
    expect(formatAgentTrace(null)).toEqual([])
    expect(formatAgentTrace([])).toEqual([])
    expect(formatAgentTrace('x')).toEqual([])
  })
  it('一条动作 = 思路 + 调用两行（思路为空时只出调用那行）', () => {
    const withThought = formatAgentTrace([action('class.score', { className: '计算机1班' }, '先看成绩')])
    expect(withThought.map(i => i.kind)).toEqual(['thought', 'action'])
    expect(withThought[1].text).toContain('class.score')
    expect(withThought[1].text).toContain('计算机1班')
    expect(formatAgentTrace([action('task.summary', {})]).map(i => i.kind)).toEqual(['action'])
  })
  it('观察带上成败（面板按它上色，而不是从文案里找「失败」两个字）', () => {
    expect(formatAgentTrace([obs('计算机1班共 3 条考勤异常', true)])[0].ok).toBe(true)
    expect(formatAgentTrace([obs('工具 nope 失败：没有这个工具', false)])[0].ok).toBe(false)
  })
  it('不合契约的提醒也如实出现', () => {
    const items = formatAgentTrace([{ role: 'notice', text: '（上一次输出不是约定的 JSON）' }])
    expect(items[0].kind).toBe('notice')
    expect(items[0].text).toContain('JSON')
  })
  it('不认识的 role / 空条目直接跳过，不抛', () => {
    expect(formatAgentTrace([null, 'x', { role: '谜' }, { role: 'action' }]).map(i => i.kind)).toEqual(['action'])
  })
  it('太长的文字截断并写明（面板是给人扫一眼的）', () => {
    const long = '甲'.repeat(300)
    const item = formatAgentTrace([obs(long, true)], { maxChars: 20 })[0]
    expect(item.text).toHaveLength(21)   // 20 个字 + 一个省略号
    expect(item.text.endsWith('…')).toBe(true)
  })
  it('条数超限时**丢最早的**（用户关心的是最后到底查了什么）', () => {
    const items = formatAgentTrace([
      action('a.one', {}, ''), obs('一', true),
      action('b.two', {}, ''), obs('二', true)
    ], { maxItems: 2 })
    expect(items.map(i => i.text)).toEqual(['b.two', '二'])
  })
})

describe('minimalTraceFor（兜底思考过程）', () => {
  it('空答案也给出最短如实过程（面板永远不会因缺 trace 而空白）', () => {
    const steps = minimalTraceFor({})
    expect(steps.length).toBeGreaterThanOrEqual(2)
    expect(steps[0].role).toBe('action')
    expect(steps[1].role).toBe('observation')
    // 与 formatAgentTrace 完全兼容：整形成界面条目（action 拆成思路+调用两行）
    const items = formatAgentTrace(steps)
    expect(items.length).toBeGreaterThanOrEqual(steps.length)
    expect(items.map(i => i.kind)).toContain('thought')
    expect(items.map(i => i.kind)).toContain('observation')
  })
  it('refs/cards 数量如实写入过程，不编造', () => {
    const steps = minimalTraceFor({ refs: ['A', 'B'], cards: [{ title: 'x' }] })
    const texts = steps.map(s => s.text || '')
    expect(texts.some(t => t.includes('2 处'))).toBe(true)
    expect(texts.some(t => t.includes('1 张数据卡片'))).toBe(true)
    const noRefs = minimalTraceFor({ cards: [] })
    expect(noRefs.some(s => (s.text || '').includes('0 处'))).toBe(false)
  })
})
