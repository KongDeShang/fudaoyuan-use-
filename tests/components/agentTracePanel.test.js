// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import AgentTracePanel from '../../src/renderer/src/components/ai/AgentTracePanel.vue'

/**
 * 推理过程面板 —— 第 5 期组件测试基建的**第一个**用例。
 *
 * 它能成为第一个不是偶然：这个组件只认一个 prop（transcript），
 * 不用拖路由、store、element-plus 那一大串 —— 而它要保证的事又很实在：
 * 过程**如实**摆出来（包括失败的那一步），而不是被美化成一句「已完成分析」。
 */

const action = (toolId, args, thought) => ({ role: 'action', toolId, args, thought })
const obs = (text, ok) => ({ role: 'observation', toolId: 'x', text, ok })

const mountWith = (trace) => mount(AgentTracePanel, { props: { trace } })

describe('AgentTracePanel', () => {
  it('没有过程就**不画**（不摆一个空壳让人以为有内容）', () => {
    expect(mountWith([]).find('details').exists()).toBe(false)
    expect(mountWith([]).text()).toBe('')
  })

  it('摘要写明有几条', () => {
    const w = mountWith([action('class.score', { className: '计算机1班' }, '先看成绩'), obs('参与统计 2 科次', true)])
    expect(w.find('summary').text()).toContain('3 步')   // 思路 + 调用 + 结果
  })

  it('每一步都出现在列表里：思路 / 调用 / 结果', () => {
    const w = mountWith([
      action('class.score', { className: '计算机1班' }, '先看成绩'),
      obs('计算机1班：参与统计 2 科次', true)
    ])
    const items = w.findAll('.agent-trace__item')
    expect(items).toHaveLength(3)
    expect(items[0].classes()).toContain('agent-trace__item--thought')
    expect(items[0].text()).toContain('先看成绩')
    expect(items[1].classes()).toContain('agent-trace__item--action')
    expect(items[1].text()).toContain('class.score')
    expect(items[1].text()).toContain('计算机1班')
    expect(items[2].classes()).toContain('agent-trace__item--observation')
    expect(items[2].text()).toContain('参与统计 2 科次')
  })

  it('**失败的那一步标出来**（不是错误提示，是提醒读的人这一步没拿到东西）', () => {
    const w = mountWith([obs('工具 nope.nope 失败：没有这个工具', false)])
    expect(w.find('.agent-trace__item').classes()).toContain('is-fail')
    expect(mountWith([obs('一切正常', true)]).find('.agent-trace__item').classes()).not.toContain('is-fail')
  })

  it('不合契约的提醒照实显示', () => {
    const w = mountWith([{ role: 'notice', text: '（上一次输出不是约定的 JSON）' }])
    expect(w.find('.agent-trace__item').classes()).toContain('agent-trace__item--notice')
    expect(w.text()).toContain('JSON')
  })

  it('很长的过程文字会截断（面板是给人扫一眼的，不是日志）', () => {
    const long = '甲'.repeat(400)
    const w = mountWith([obs(long, true)])
    expect(w.find('.agent-trace__text').text().endsWith('…')).toBe(true)
    expect(w.find('.agent-trace__text').text().length).toBeLessThan(long.length)
  })
})
