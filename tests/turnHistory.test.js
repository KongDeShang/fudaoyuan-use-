import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore'

/**
 * 发给模型的近三轮历史（模块 J）。
 *
 * 这条链路上原来有个**看不见**的洞：`summarizeAnswer` 读的是 `msg.text` /
 * `msg.lines`，而消息上根本没有这两个字段（结论在 `authority` 上）——
 * 于是每一轮历史都退化成光秃秃一个 `答：`。没有任何一处会报错：
 * 气泡里的结论好好的，模型只是从此拿不到上一句，指代问法
 * （「那他的成绩呢」）答得莫名其妙，而屏幕上一切正常。
 *
 * 这里钉住"答：后面必须是那段真结论"，并且**走一遍落盘读回**——
 * 会话重开之后接着问，是这条链路真正在用的那一刻。
 */

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__mockStore
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: { confirm: () => Promise.resolve(), prompt: () => Promise.resolve({ value: '' }) }
}))

import { buildTurnHistory } from '../src/renderer/src/utils/ai/chatSession'
import { toStoredMessages, loadMessages } from '../src/renderer/src/utils/ai/conversation'

const Q1 = '本月谈话记录有多少条'
const A1 = '本月谈话记录共 42 条，涉及 18 名学生。'

beforeEach(() => { globalThis.__mockStore = makeStore() })

describe('buildTurnHistory：近三轮问答应答', () => {
  it('「答：」后面是那段真结论，不是一个空壳', () => {
    const h = buildTurnHistory([
      { id: 1, role: 'user', content: Q1 },
      { id: 2, role: 'assistant', authority: A1, cards: [] },
      { id: 3, role: 'user', content: '那他的成绩呢' }
    ])
    expect(h).toEqual([`问：${Q1}`, `答：${A1}`])
  })

  it('会话落盘再读回来，历史里照样带结论（重开接着问走的就是这条路）', () => {
    const stored = toStoredMessages([
      { id: 1, role: 'user', content: Q1 },
      { id: 2, role: 'assistant', authority: A1, cards: [] }
    ])
    const { messages } = loadMessages([{ messages: stored }])
    const h = buildTurnHistory([...messages, { id: 3, role: 'user', content: '那他的成绩呢' }])
    expect(h).toEqual([`问：${Q1}`, `答：${A1}`])
  })

  it('长结论压成一行、截到 120 字加省略号', () => {
    const long = '这是一段很长的结论。'.repeat(30)
    const h = buildTurnHistory([
      { id: 1, role: 'user', content: Q1 },
      { id: 2, role: 'assistant', authority: `${long}\n\n第二段` },
      { id: 3, role: 'user', content: '接着说' }
    ])
    expect(h[1].startsWith('答：这是一段很长的结论。')).toBe(true)
    expect(h[1]).toMatch(/^答：.{120}…$/)
  })

  it('最多近三轮（6 行），当前这一问不在里面', () => {
    const msgs = []
    for (let i = 0; i < 5; i += 1) {
      msgs.push({ id: i * 2 + 1, role: 'user', content: `问${i}` })
      msgs.push({ id: i * 2 + 2, role: 'assistant', authority: `答${i}` })
    }
    msgs.push({ id: 99, role: 'user', content: '当前这句' })
    const h = buildTurnHistory(msgs)
    expect(h).toHaveLength(6)
    expect(h[0]).toBe('问：问2')
    expect(h[2]).toBe('问：问3')
    expect(h[4]).toBe('问：问4')
    expect(h[5]).toBe('答：答4')
    expect(h.join('\n')).not.toContain('当前这句')
  })
})
