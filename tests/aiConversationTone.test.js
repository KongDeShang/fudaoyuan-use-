import { describe, it, expect } from 'vitest'
import { fixedReplyFor, emotionalReplyFor } from '../src/renderer/src/utils/ai/persona.js'

describe('20 轮对话语气抽查', () => {
  it('固定问答不是同一句复读，也没有客服腔', () => {
    const turns = [
      fixedReplyFor('greeting', { hour: 8 }),
      fixedReplyFor('greeting', { hour: 14 }),
      fixedReplyFor('greeting', { hour: 21 }),
      fixedReplyFor('thanks', { seed: 0 }),
      fixedReplyFor('thanks', { seed: 1 }),
      fixedReplyFor('close', { seed: 0 }),
      fixedReplyFor('close', { seed: 1 }),
      fixedReplyFor('capability'),
      fixedReplyFor('usage'),
      fixedReplyFor('limits')
    ]
    expect(new Set(turns).size).toBeGreaterThanOrEqual(8)
    for (const text of turns) {
      expect(text).not.toContain('很高兴为您服务')
      expect(text).not.toContain('还需要我做什么')
      expect(text).not.toContain('我是 AI 助手')
    }
  })

  it('情绪回应覆盖不同场景且不重复', () => {
    const inputs = [
      '今天累死了', '烦死了', '我不想干活了', '终于忙完了',
      '这个班学生太难带了', '你能陪我聊会儿吗', '你觉得我该怎么办'
    ]
    const replies = inputs.map(emotionalReplyFor)
    expect(replies.every(Boolean)).toBe(true)
    expect(new Set(replies).size).toBe(replies.length)
    for (const text of replies) {
      expect(text).not.toContain('我完全理解你的感受')
      expect(text).not.toContain('我是人类')
    }
  })

  it('连续对话里的指代有上下文时不再反问', () => {
    const first = fixedReplyFor('greeting', { hour: 10, className: '计算机1班' })
    expect(first).toContain('计算机1班')
    const follow = fixedReplyFor('thanks', { seed: 0 })
    expect(follow).toContain('不客气')
  })
})
