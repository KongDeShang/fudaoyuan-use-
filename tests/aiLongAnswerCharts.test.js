import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')
const has = rel => existsSync(new URL(rel, root))

describe('AI 长回答与聊天内图表', () => {
  // 回答图表随消息模板抽到 AiMessageList：两边一起读，断言原样
  const panel = read('src/renderer/src/components/ai/AiChatPanel.vue') +
    read('src/renderer/src/components/ai/AiMessageList.vue')

  it('聊天不再提供独立完整报告入口', () => {
    expect(panel).not.toContain('查看完整报告')
    expect(panel).not.toContain('openReport')
    expect(panel).not.toContain('wantsReport')
  })

  it('长内容继续留在同一聊天正文，不做跳页', () => {
    expect(panel).toContain('shownLines(msg)')
    expect(panel).not.toContain('materializeReportCards')
  })

  it('回答图表挂载交互式组件，并注册柱状图', () => {
    expect(has('src/renderer/src/components/ai/AiAnswerChart.vue')).toBe(true)
    expect(panel).toContain('<AiAnswerChart')
    expect(read('src/renderer/src/utils/echartsSlim.js')).toContain('BarChart')
    const chart = read('src/renderer/src/components/ai/AiAnswerChart.vue')
    expect(chart).toContain('tooltip')
    expect(chart).toContain('查看数据')
    expect(chart).toContain('ai-answer-chart__insight')
    expect(chart).toContain('prefers-reduced-motion')
  })

  it('DataPanel 复用同一图表组件', () => {
    expect(read('src/renderer/src/components/analysis/DataPanel.vue')).toContain('<AiAnswerChart')
  })
})
