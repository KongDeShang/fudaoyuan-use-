import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * 采集通知（批次八 · 10c）。
 *
 * ── 这里最要紧的一件事：签名 ─────────────────────────────────────────
 * 通知中心按 `sig` 去重，同签名只更新时间戳。签名若做错，表现有两种，都很坏：
 *   · 签名太细（把时间戳、随机数掺进去）→ 每跑一轮多刷一条一模一样的通知，
 *     用户三天后就学会无视铃铛；
 *   · 签名太粗（比如只用来源名）→ 下午真的来了新条目，却因为"上午已经提醒过
 *     这个来源"而默默把它并进旧通知里，用户永远不知道。
 * 所以下面把"同一批重复推不新增"和"不同一批一定新增"两边都钉住。
 *
 * push 被换成假的：这里验的是**判据**（标题/正文/签名怎么算出来的），
 * 真 notifyCenter 的去重行为在文件末尾那一组用真模块走一遍。
 */

vi.mock('../src/renderer/src/utils/notifyCenter.js', () => ({
  push: vi.fn(() => true)
}))

const { push } = await import('../src/renderer/src/utils/notifyCenter.js')
const { feedNoticePayload, pushFeedNotice } = await import('../src/renderer/src/utils/feeds/notice.js')

beforeEach(() => {
  vi.mocked(push).mockReset()
  vi.mocked(push).mockReturnValue(true)
})

/** 一条 runCheck 产出的新条目（形状抄 increment.planNewItems） */
function row(o = {}) {
  return { key: 'k1||2026-07-01', title: '关于开展暑期社会实践的通知', date: '2026-07-01', sourceName: '校教务处', ...o }
}

describe('一条通知的内容', () => {
  it('没有条目就没有通知 —— 返回 null，调用方据此不推', () => {
    expect(feedNoticePayload([])).toBeNull()
    expect(feedNoticePayload(null)).toBeNull()
    expect(feedNoticePayload(undefined)).toBeNull()
    // 数组里混着空值也要能兜住
    expect(feedNoticePayload([null, undefined])).toBeNull()
  })

  it('标题说明有几条，正文给出第一条的标题/日期/来源', () => {
    const p = feedNoticePayload([row()])
    expect(p.type).toBe('feeds')
    expect(p.title).toBe('信息采集：发现 1 条新条目')
    expect(p.body).toBe('《关于开展暑期社会实践的通知》 · 2026-07-01 · 校教务处')
    // 点它落到「信息采集」页 —— 三个动作在那儿
    expect(p.route).toBe('/feeds')
  })

  it('多条时正文写「等 N 条」，而不是把 N 条标题都塞进去（下拉只有一行）', () => {
    const p = feedNoticePayload([
      row(),
      row({ key: 'k2||2026-07-03', title: '关于评选优秀学生干部的通知', date: '2026-07-03' })
    ])
    expect(p.title).toBe('信息采集：发现 2 条新条目')
    expect(p.body).toContain('《关于开展暑期社会实践的通知》')
    expect(p.body).toContain('等 2 条')
    expect(p.body).not.toContain('优秀学生干部')
  })

  it('条目自己没带来源名时，用传进来的兜底来源', () => {
    const p = feedNoticePayload([row({ sourceName: '' })], { sourceName: '校教务处公告' })
    expect(p.body).toContain('校教务处公告')
  })

  it('标题没抓到也照样通知 —— 但写明「（无标题）」，不留一个空的《》', () => {
    const p = feedNoticePayload([row({ title: '' })])
    expect(p.body).toContain('（无标题）')
    expect(p.body).not.toContain('《》')
  })

  it('日期来源一个都没有时不留一个孤零零的「 · 」', () => {
    const p = feedNoticePayload([row({ date: '', sourceName: '' })])
    expect(p.body).toBe('《关于开展暑期社会实践的通知》')
  })

  it('正文与标题里的空白会被剪掉（抓来的标题常带换行与缩进）', () => {
    const p = feedNoticePayload([row({ title: '  带空白的标题  ', date: ' 2026-07-01 ', sourceName: ' 校教务处 ' })])
    expect(p.body).toBe('《带空白的标题》 · 2026-07-01 · 校教务处')
  })
})

describe('签名：同一批只响一次，换了一批一定要响', () => {
  it('同一批重复推（手动重跑、工具重现）签名不变 → 通知中心只更新时间戳', () => {
    const a = feedNoticePayload([row()])
    const b = feedNoticePayload([row()])
    expect(a.sig).toBe(b.sig)
  })

  it('顺序不同但集合相同 → 同签名（否则重跑一次会因为顺序抖动刷一条新的）', () => {
    const r1 = row({ key: 'k1' })
    const r2 = row({ key: 'k2' })
    expect(feedNoticePayload([r1, r2]).sig).toBe(feedNoticePayload([r2, r1]).sig)
  })

  it('**条数相同但换了一批** → 签名必须不同', () => {
    // 这是这一组里最要紧的一条：上午 3 条、下午又来 3 条别的。
    // 若签名按数量算，下午那批只会改动上午那条的时间戳 —— 用户看到的是
    // "还是那 3 条"，而实际上多了 3 条新的。
    const morning = feedNoticePayload([row({ key: 'a' }), row({ key: 'b' }), row({ key: 'c' })])
    const afternoon = feedNoticePayload([row({ key: 'd' }), row({ key: 'e' }), row({ key: 'f' })])
    expect(morning.title).toBe(afternoon.title) // 标题一样（都是 3 条）…
    expect(morning.sig).not.toBe(afternoon.sig) // …但签名必须分得开
  })

  it('下午那批里只要有一条是新的，签名就该变', () => {
    const morning = feedNoticePayload([row({ key: 'a' }), row({ key: 'b' })])
    const afternoon = feedNoticePayload([row({ key: 'a' }), row({ key: 'b' }), row({ key: 'c' })])
    expect(morning.sig).not.toBe(afternoon.sig)
  })

  it('没有 key 时退回 id；两者都没有则该条不参与签名', () => {
    expect(feedNoticePayload([row({ key: '', id: 'fi_x' })]).sig).toBe('feed:fi_x')
    expect(feedNoticePayload([row({ key: '', id: '' })]).sig).toBe('feed:')
  })
})

describe('pushFeedNotice：签名空的时候根本不推', () => {
  it('有 key 时推，并把内容原样交给通知中心', () => {
    expect(pushFeedNotice([row()])).toBe(true)
    expect(push).toHaveBeenCalledTimes(1)
    const arg = vi.mocked(push).mock.calls[0][0]
    expect(arg.type).toBe('feeds')
    expect(arg.route).toBe('/feeds')
    expect(arg.title).toBe('信息采集：发现 1 条新条目')
  })

  it('条目一条 key/id 都没有（sig 退化成 "feed:"）时**不推**', () => {
    // 这种条目在库里也没法去重（increment.js 的 planNewItems 会跳过它们），
    // 推出去只会是一条"每次都响、点进去什么都没有"的通知。
    expect(pushFeedNotice([row({ key: '', id: '' })])).toBe(false)
    expect(push).not.toHaveBeenCalled()
  })

  it('空数组不推', () => {
    expect(pushFeedNotice([])).toBe(false)
    expect(push).not.toHaveBeenCalled()
  })

  it('push 说"这条已经有了"时原样返回 false（调用方别把 false 当成失败）', () => {
    vi.mocked(push).mockReturnValue(false)
    expect(pushFeedNotice([row()])).toBe(false)
  })
})

describe('接上真的通知中心：同一批推两次，铃铛里只有一条', () => {
  it('第二次推返回 false，条数不变', async () => {
    // 这一组特意用**真模块**：先撤掉上面那个 push 替身，再重置模块缓存，
    // 好拿到一份空的 notifications。上面验的是判据，这里验的是判据交出去
    // 之后真的只响一次。
    vi.doUnmock('../src/renderer/src/utils/notifyCenter.js')
    vi.resetModules()
    globalThis.localStorage = {
      getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {}
    }
    const real = await import('../src/renderer/src/utils/feeds/notice.js')
    const center = await import('../src/renderer/src/utils/notifyCenter.js')
    const before = center.listNotifications().length

    expect(real.pushFeedNotice([row()])).toBe(true)
    expect(center.listNotifications().length).toBe(before + 1)
    expect(real.pushFeedNotice([row()])).toBe(false)
    expect(center.listNotifications().length).toBe(before + 1)

    // 换个 key 集合就是新的一条
    expect(real.pushFeedNotice([row({ key: 'k2' })])).toBe(true)
    expect(center.listNotifications().length).toBe(before + 2)

    const top = center.listNotifications()[0]
    expect(top.type).toBe('feeds')
    expect(top.unread).toBe(true)
    expect(top.route).toBe('/feeds')
  })
})
