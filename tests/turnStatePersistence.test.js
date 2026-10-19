import { describe, it, expect } from 'vitest'
import { toStoredMessages, loadMessages } from '../src/renderer/src/utils/ai/conversation.js'

describe('轮次与部分结果落盘', () => {
  it('turnId、route 和 partial 字段能往返', () => {
    const stored = toStoredMessages([{
      id: 1,
      role: 'assistant',
      authority: '完成一部分',
      turnId: 7,
      route: 'pra',
      routeIntent: 'complex-query',
      routeReasons: ['比较或趋势'],
      partial: true,
      partialNote: '已先返回部分结果'
    }])
    expect(stored[0]).toMatchObject({
      turnId: 7,
      route: 'pra',
      routeIntent: 'complex-query',
      routeReasons: ['比较或趋势'],
      partial: true,
      partialNote: '已先返回部分结果'
    })
    const loaded = loadMessages([{ messages: stored }]).messages[0]
    expect(loaded).toMatchObject(stored[0])
  })

  it('读回脏数据时只保留合法形状', () => {
    const loaded = loadMessages([{
      messages: [{
        id: 1,
        role: 'assistant',
        authority: 'a',
        turnId: 'bad',
        route: { x: 1 },
        routeReasons: ['ok', { bad: true }, 3],
        partial: 'yes',
        partialNote: { x: 1 }
      }]
    }]).messages[0]
    expect(loaded.turnId).toBe(0)
    expect(loaded.route).toBe('')
    expect(loaded.routeReasons).toEqual(['ok'])
    expect(loaded.partial).toBe(true)
    expect(loaded.partialNote).toBe('[object Object]')
  })
})
