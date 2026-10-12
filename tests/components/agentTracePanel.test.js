// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import AgentTracePanel from '../../src/renderer/src/components/ai/AgentTracePanel.vue'
import { TRACE_STEP_MS } from '../../src/renderer/src/utils/ai/agentTrace.js'

/**
 * 推理过程面板 —— 第 5 期组件测试基建的**第一个**用例。
 *
 * 它能成为第一个不是偶然：这个组件只认一个 prop（transcript），
 * 不用拖路由、store、element-plus 那一大串 —— 而它要保证的事又很实在：
 * 过程**如实**摆出来（包括失败的那一步），而不是被美化成一句「已完成分析」。
 *
 * 2.3.1 渐显：步骤不是整块冒出来，而是逐条揭示（revealed 递增驱动）。
 * jsdom 里没有 matchMedia，组件里那句 `window.matchMedia && …` 会安全短路，
 * 于是走 setInterval 路径 —— 正好让用例用假时钟控制渐显节奏。
 */

const action = (toolId, args, thought) => ({ role: 'action', toolId, args, thought })
const obs = (text, ok) => ({ role: 'observation', toolId: 'x', text, ok })

const mountWith = (trace) => mount(AgentTracePanel, { props: { trace } })

describe('AgentTracePanel', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('没有过程就**不画**（不摆一个空壳让人以为有内容）', () => {
    expect(mountWith([]).find('details').exists()).toBe(false)
    expect(mountWith([]).text()).toBe('')
  })

  it('摘要写明有几条', () => {
    const w = mountWith([action('class.score', { className: '计算机1班' }, '先看成绩'), obs('参与统计 2 科次', true)])
    expect(w.find('summary').text()).toContain('3 步')   // 思路 + 动作 + 结果
  })

  it('每一步都出现在列表里：思路 / 动作 / 结果', () => {
    const w = mountWith([
      action('class.score', { className: '计算机1班' }, '先看成绩'),
      obs('计算机1班：参与统计 2 科次', true)
    ])
    const items = w.findAll('.agent-trace__item')
    expect(items).toHaveLength(3)
    expect(items[0].classes()).toContain('agent-trace__item--thought')
    expect(items[0].text()).toContain('先看成绩')
    expect(items[1].classes()).toContain('agent-trace__item--action')
    // 2.3.1 说人话：面板不摆英文 toolId，换成动作短语
    expect(items[1].text()).not.toContain('class.score')
    expect(items[1].text()).toContain('查了相关数据')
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

  describe('步骤渐显（2.3.1）', () => {
    it('挂载后**第一步立即出现**，其余还在等揭示（不是整块冒出来）', async () => {
      vi.useFakeTimers()
      const w = mountWith([
        action('class.score', { className: '计算机1班' }, '先看成绩'),
        obs('参与统计 2 科次', true)
      ])
      await w.vm.$nextTick()  // onMounted 里 revealed=1，等 DOM 刷新
      const items = w.findAll('.agent-trace__item')
      expect(items).toHaveLength(3)  // 全部在 DOM 里（占位稳定）
      expect(items[0].classes()).toContain('is-revealed')
      expect(items[1].classes()).not.toContain('is-revealed')
      expect(items[2].classes()).not.toContain('is-revealed')
    })

    it('每过一个渐显间隔多揭示一条，最后一步也亮起来', async () => {
      vi.useFakeTimers()
      const w = mountWith([
        action('a.one', {}, '第一步'),
        action('b.two', {}, '第二步'),
        obs('完成', true)
      ])
      await w.vm.$nextTick()
      // 两个 action 各拆成 思路+调用 两行，加一个观察 = 5 个条目
      const items = () => w.findAll('.agent-trace__item')
      expect(items()).toHaveLength(5)
      expect(items()[0].classes()).toContain('is-revealed')
      // 逐个间隔推进：每 TRACE_STEP_MS 多一条亮起来
      for (let i = 1; i < 5; i += 1) {
        vi.advanceTimersByTime(TRACE_STEP_MS)
        await w.vm.$nextTick()
        expect(items()[i].classes()).toContain('is-revealed')
        if (i < 4) expect(items()[i + 1].classes()).not.toContain('is-revealed')
      }
      // 全部揭示后定时器停下，不再多跑（推进再多时间也不变）
      const before = items().map(x => x.classes().join(' '))
      vi.advanceTimersByTime(5000)
      await w.vm.$nextTick()
      expect(items().map(x => x.classes().join(' '))).toEqual(before)
    })
  })
})
describe('AgentTracePanel 不显示来源标签（"像人一样说话"专项）', () => {
  it('面板里没有「本机规则 / 本地模型」这类来源标签', () => {
    // 曾经有过（阶段 2 加的）："这段过程是谁产的"。但那是实现细节，
    // 用户要的是"它怎么想到的"，不是"谁算的"。
    const w = mount(AgentTracePanel, { props: { trace: [action('attendance.context', null, '先看考勤')] } })
    expect(w.find('.agent-trace__source').exists()).toBe(false)
    expect(w.text()).not.toContain('本机规则')
    expect(w.text()).not.toContain('本地模型')
  })

  it('传了 source 也不显示（接口留着、界面不出字）', () => {
    const w = mount(AgentTracePanel, { props: { trace: [action('x', null, '想')], source: 'model' } })
    expect(w.text()).not.toContain('本地模型')
  })
})

