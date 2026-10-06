import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 打开通知面板之后，还看得出哪几条是新的吗（审查 D1）。
 *
 * 原来的行为是「@show = ackAll」：面板一打开，每条都 unread=false，角标清零。
 * 于是列表首次渲染时粗体、蓝图标、未读圆点**一个都不出现**——用户看到的
 * 是一份看不出新旧的列表，等于铃铛白响。
 *
 * 修法是让通知中心把"清之前还标着未读的 id"交回来（markAllSeen），
 * 面板拿它在本次打开期间继续高亮。下面先验这个契约，再验顶栏真的接了它。
 */

let center

beforeEach(async () => {
  // notifyCenter 是模块级数组 + localStorage，按 feedsNotice 那套换掉存储再
  // 重新 import，每条用例拿到干净的一份。
  globalThis.localStorage = {
    getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {}
  }
  const { vi } = await import('vitest')
  vi.resetModules()
  center = await import('../src/renderer/src/utils/notifyCenter.js')
})

afterEach(() => { delete globalThis.localStorage })

const pushOne = (title) => center.push({ type: 'alert', title, body: 'x', sig: `s:${title}` })

describe('markAllSeen：清角标，但把"哪几条是新的"交回来', () => {
  it('返回的正是清之前未读的那几条，且清完 unreadCount 归零', () => {
    pushOne('A'); pushOne('B'); pushOne('C')
    expect(center.unreadCount()).toBe(3)

    const ids = center.markAllSeen()

    expect(ids).toHaveLength(3)
    expect(center.unreadCount()).toBe(0)
    // 交回来的必须是真 id（面板按 id 高亮），不是名字或序号
    const all = center.listNotifications().map(n => n.id)
    expect([...ids].sort()).toEqual([...all].sort())
  })

  it('已经点开读过的那条不在返回里（只标真正的新消息）', () => {
    pushOne('A'); pushOne('B')
    const first = center.listNotifications()[0]
    center.ackOne(first.id)

    const ids = center.markAllSeen()

    expect(ids).toEqual([center.listNotifications().find(n => n.id !== first.id).id])
  })

  it('没有未读时返回空数组（面板不必假装有新的）', () => {
    expect(center.markAllSeen()).toEqual([])
    pushOne('A')
    center.markAllSeen()
    expect(center.markAllSeen()).toEqual([])
  })

  it('是"先取再清"：返回值不受清空影响，也不返回两次', () => {
    pushOne('A')
    const ids = center.markAllSeen()
    expect(ids).toHaveLength(1)
    expect(center.markAllSeen()).toEqual([])
  })

  it('同签名重复推只更新时间戳，不会凭空多出一条"新的"', () => {
    pushOne('A')
    pushOne('A')
    expect(center.markAllSeen()).toHaveLength(1)
  })

  it('ackAll 仍然是"全都读过"，不会把 id 交出去（「全部已读」按钮用）', () => {
    pushOne('A'); pushOne('B')
    const ids = center.ackAll()
    expect(ids).toBeUndefined()
    expect(center.unreadCount()).toBe(0)
  })
})

describe('顶栏接线：打开面板留下来的高亮，别只看 unread 一位', () => {
  const src = readFileSync(
    new URL('../src/renderer/src/components/layout/AppHeader.vue', import.meta.url),
    'utf8'
  )

  it('面板打开走 onPanelOpen / markAllSeen，不再直接 ackAll 完事', () => {
    expect(src).toMatch(/@show="onPanelOpen"/)
    expect(src).toMatch(/import \{[^}]*markAllSeen[^}]*\} from '\.\.\/\.\.\/utils\/notifyCenter'/)
    expect(src).toMatch(/newlyIds\.value = markAllSeen\(\)/)
    expect(src, '打开面板不该再裸调 ackAll').not.toMatch(/@show="[^"]*ackAll/)
  })

  it('列表的新旧标记读 isNew(n)，不是 n.unread', () => {
    expect(src).toMatch(/function isNew \(n\) \{\s*return n\.unread \|\| newlyIds\.value\.includes\(n\.id\)/)
    expect(src).toMatch(/'notify-item--unread': isNew\(n\)/)
    expect(src).toMatch(/v-if="isNew\(n\)"/)
    // 高亮若还挂在 n.unread 上，就等于没改
    expect(src).not.toMatch(/'notify-item--unread': n\.unread/)
    expect(src).not.toMatch(/v-if="n\.unread"/)
  })

  it('点掉一条就从"新的"里移出；「全部已读」清空整份', () => {
    expect(src).toMatch(/newlyIds\.value = newlyIds\.value\.filter\(id => id !== n\.id\)/)
    expect(src).toMatch(/function onAckAll \(\) \{\s*ackAll\(\)\s*newlyIds\.value = \[\]/)
  })

  it('面板头上写明有几条新（角标已清，不给个交代就没处看）', () => {
    expect(src).toMatch(/newCount/);
    expect(src).toMatch(/\{\{ newCount \}\} 条新/)
  })

  it('tick 的订阅还在（去掉它，会话中新命中的预警就再也不冒出来了）', () => {
    expect(src).toMatch(/stopNotifyWatch = onNotifyChange\(\(\) => \{ tick\.value\+\+ \}\)/)
  })
})
