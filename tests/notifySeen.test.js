import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 通知语义（v2.8）：已读 ≠ 已处理。
 *
 * 旧实现只有一个 `unread` 布尔值，打开面板就全部置 false：用户只是看了一眼，
 * 角标清零、预警也被当成处理完。现在拆成：
 *   · readAt     —— 看过，参与角标
 *   · resolvedAt —— 来源确实处理/解除，参与待处理
 * 打开面板不再自动已读；已读未处理的预警仍留在列表里。
 */

let center
let storage

function installStorage (seed = null) {
  const map = new Map()
  if (seed) map.set('wb:notifications', JSON.stringify(seed))
  storage = {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    clear: () => map.clear()
  }
  globalThis.localStorage = storage
}

beforeEach(async () => {
  installStorage()
  const { vi } = await import('vitest')
  vi.resetModules()
  center = await import('../src/renderer/src/utils/notifyCenter.js')
})

afterEach(() => { delete globalThis.localStorage })

const pushOne = (title, extra = {}) =>
  center.push({ type: 'alert', title, body: 'x', sig: `s:${title}`, sourceKey: `src:${title}`, ...extra })

describe('旧数据迁移：unread=false 只迁移成已读，不迁移成已处理', () => {
  it('没有 readAt / resolvedAt 的旧记录按 unread 布尔值迁移', async () => {
    installStorage([
      { id: 'a', type: 'alert', title: '已看过', body: '', route: '/', at: '2026-10-01T00:00:00.000Z', unread: false, sig: 'a' },
      { id: 'b', type: 'alert', title: '没看过', body: '', route: '/', at: '2026-10-02T00:00:00.000Z', unread: true, sig: 'b' }
    ])
    const { vi } = await import('vitest')
    vi.resetModules()
    const c = await import('../src/renderer/src/utils/notifyCenter.js')
    const list = c.listNotifications()
    const seen = list.find(n => n.id === 'a')
    const unseen = list.find(n => n.id === 'b')
    expect(seen.readAt).toBeTruthy()
    expect(seen.resolvedAt).toBeNull()
    expect(unseen.readAt).toBeNull()
    expect(c.unreadCount()).toBe(1)
    expect(c.pendingCount()).toBe(2)
  })
})

describe('已读与已处理是两件事', () => {
  it('markRead 只清未读，不减少待处理', () => {
    pushOne('A'); pushOne('B')
    const a = center.listNotifications().find(n => n.title === 'A')
    expect(center.markRead(a.id)).toBe(true)
    expect(center.unreadCount()).toBe(1)
    expect(center.pendingCount()).toBe(2)
    expect(center.listNotifications().find(n => n.id === a.id).resolvedAt).toBeNull()
  })

  it('markResolved 同时标记已读，并减少待处理', () => {
    pushOne('A')
    const a = center.listNotifications()[0]
    expect(center.markResolved(a.id)).toBe(true)
    const after = center.listNotifications().find(n => n.id === a.id)
    expect(after.readAt).toBeTruthy()
    expect(after.resolvedAt).toBeTruthy()
    expect(center.unreadCount()).toBe(0)
    expect(center.pendingCount()).toBe(0)
  })

  it('全部已读不会把任何一条变成已处理', () => {
    pushOne('A'); pushOne('B')
    expect(center.markAllRead()).toBe(2)
    expect(center.unreadCount()).toBe(0)
    expect(center.pendingCount()).toBe(2)
    expect(center.listNotifications().every(n => !n.resolvedAt)).toBe(true)
  })

  it('清空已读会删掉已读和已处理的条目，未读条目保留', () => {
    pushOne('A'); pushOne('B')
    const [a, b] = center.listNotifications()
    center.markRead(a.id)
    center.markResolved(b.id)
    expect(center.clearRead()).toBe(2)
    expect(center.listNotifications()).toEqual([])

    pushOne('C')
    center.markRead(center.listNotifications()[0].id)
    pushOne('D')
    expect(center.clearRead()).toBe(1)
    expect(center.listNotifications().map(n => n.title)).toEqual(['D'])
  })

  it('只看未读是列表筛选，不修改数据', () => {
    pushOne('A'); pushOne('B')
    center.markRead(center.listNotifications()[0].id)
    const only = center.listNotifications({ onlyUnread: true })
    expect(only).toHaveLength(1)
    expect(center.listNotifications()).toHaveLength(2)
  })
})

describe('同一来源更新，而不是不断堆积', () => {
  it('同一 sourceKey 命中人数变化 → 更新同一条并重新变回未读', () => {
    center.push({ type: 'alert', title: '预警：学业预警', body: '2 人命中', sig: '2', sourceKey: 'alert:study' })
    const first = center.listNotifications()[0]
    center.markRead(first.id)
    expect(center.unreadCount()).toBe(0)

    expect(center.push({ type: 'alert', title: '预警：学业预警', body: '3 人命中', sig: '3', sourceKey: 'alert:study' })).toBe(true)
    const list = center.listNotifications()
    expect(list).toHaveLength(1)
    expect(list[0].body).toBe('3 人命中')
    expect(list[0].readAt).toBeNull()
  })

  it('来源消失时自动标为已处理；已读本身不会触发这个动作', () => {
    center.push({ type: 'alert', title: '预警：学业预警', body: '2 人命中', sig: '2', sourceKey: 'alert:study' })
    const id = center.listNotifications()[0].id
    center.markRead(id)
    expect(center.listNotifications()[0].resolvedAt).toBeNull()

    center.scanNotifications({})
    expect(center.listNotifications()[0].resolvedAt).toBeTruthy()
  })

  it('信息采集通知不参与来源消失自动处理（它是一次性事件）', () => {
    center.push({ type: 'feeds', title: '信息采集', body: 'x', sig: 'feed:k', sourceKey: 'feed:k' })
    center.scanNotifications({})
    expect(center.listNotifications()[0].resolvedAt).toBeNull()
  })
})

describe('顶栏接线：打开面板不再自动全部已读', () => {
  const src = readFileSync(
    new URL('../src/renderer/src/components/layout/AppHeader.vue', import.meta.url),
    'utf8'
  )

  it('面板没有 @show 自动已读，也不再用 markAllSeen', () => {
    expect(src).not.toContain('@show="onPanelOpen"')
    expect(src).not.toContain('markAllSeen')
    expect(src).not.toMatch(/@show="[^"]*ackAll/)
  })

  it('有明确的「全部已读 / 清空已读 / 只看未读」三个动作', () => {
    expect(src).toContain('全部已读')
    expect(src).toContain('清空已读')
    expect(src).toContain('只看未读')
    expect(src).toMatch(/function onAckAll \(\)/)
    expect(src).toMatch(/function onClearRead \(\)/)
  })

  it('点条目只标记已读，处理/解除是独立动作', () => {
    expect(src).toMatch(/if \(markRead\(n\.id\)\) tick\.value\+\+/)
    expect(src).toMatch(/function onResolve \(n\)/)
    expect(src).toMatch(/markResolved\(n\.id\)/)
    expect(src).toContain('标记已处理')
  })

  it('列表同时显示「已读待处理」与「已处理」，角标只读未读数', () => {
    expect(src).toContain('已读待处理')
    expect(src).toContain('已处理')
    expect(src).toMatch(/const badgeCount = computed\(\(\) => \(tick\.value, unreadCount\(\)\)\)/)
    expect(src).toMatch(/const pendingTotal = computed\(\(\) => \(tick\.value, pendingCount\(\)\)\)/)
  })

  it('tick 订阅仍在', () => {
    expect(src).toMatch(/stopNotifyWatch = onNotifyChange\(\(\) => \{ tick\.value\+\+ \}\)/)
  })
})
