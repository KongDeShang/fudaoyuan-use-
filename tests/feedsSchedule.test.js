import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * 定时抓取与增量检测（批次八 · 10b）。
 *
 * ── 这里测什么、不测什么 ─────────────────────────────────────────────
 * **测**：去重与"该不该跑"这两件判错不报错的事 —— 同一篇通知提醒三次、
 * 或者一条源再也不跑了，都要过好几周才有人发现。计划里 10b 的验收是
 * 「同一页面重复抓取不产生重复提醒；新增条目才提醒」，这两条在这里有直接的
 * 用例（见 "重复抓取" 那一组）。
 *
 * **不测**：extractItems —— 它要真的 DOMParser，而 vitest 的 environment 是
 * `node`（vite.config.mjs 里写死的），仓库里也没有 jsdom/linkedom。
 * 那条路走真应用的探针。所以下面把 fetch 与 extract 都换成假的：
 * 要验的是**这一条链**（取回 → 解析 → 比对 → 入库 → 记回检查时间），
 * 而不是解析器本身。
 *
 * 时钟一律由调用方传进来（`now`），这里也照做 —— 不 mock Date.now，
 * 只把时间当参数递进去。用假时钟会让"忘了传 now"这种错在测试里看不出来。
 */

vi.mock('../src/renderer/src/utils/ebridge.js', () => ({
  fetchFeedPage: vi.fn(),
  scheduleFeeds: vi.fn(async (p) => ({ ok: true, armed: !!p.enabled })),
  onFeedTick: vi.fn(() => () => {}),
  // 「连接外部网络」开关（批次八 · 8B）：autoCheck 在 start() 里靠它
  // 订阅"开关被打开了"，好把欠下的那一轮补上
  onNetChanged: vi.fn(() => () => {})
}))
vi.mock('../src/renderer/src/utils/feeds/extract.js', async (importOriginal) => ({
  ...(await importOriginal()),
  extractItems: vi.fn()
}))

const { fetchFeedPage, scheduleFeeds, onFeedTick, onNetChanged } = await import('../src/renderer/src/utils/ebridge.js')
const { extractItems } = await import('../src/renderer/src/utils/feeds/extract.js')
const { contentHash, planNewItems, isActioned, ITEM_STATUS_LABELS, describeCheck, CHECK_OUTCOMES } =
  await import('../src/renderer/src/utils/feeds/increment.js')
const {
  INTERVAL_OPTIONS, DEFAULT_INTERVAL_DAYS, MIN_INTERVAL_DAYS, MAX_INTERVAL_DAYS, FAIL_ALERT_STREAK,
  clampIntervalDays, isDue, dueSources, checkableSources, nextDueAt, scheduleSummary, failAdvice,
  runCheck, runDueChecks, runAllChecks, applyCheckResult
} = await import('../src/renderer/src/utils/feeds/runCheck.js')
const { itemKey } = await import('../src/renderer/src/utils/feeds/extract.js')
const { hasAutoSources, createFeedAutoCheck } = await import('../src/renderer/src/utils/feeds/autoCheck.js')

const HOUR = 3600000
const DAY = 24 * HOUR
/** 一个固定的"现在"。所有时间比较都相对它，不用真时钟 */
const T0 = 1759600000000

beforeEach(() => {
  vi.mocked(fetchFeedPage).mockReset()
  vi.mocked(extractItems).mockReset()
  vi.mocked(scheduleFeeds).mockReset()
  vi.mocked(scheduleFeeds).mockImplementation(async (p) => ({ ok: true, armed: !!p.enabled }))
  vi.mocked(onFeedTick).mockReset()
  vi.mocked(onFeedTick).mockImplementation(() => () => {})
  vi.mocked(onNetChanged).mockReset()
  vi.mocked(onNetChanged).mockImplementation(() => () => {})
})

/** 一个够用的假 store：只带 runCheck 会碰的那几个面 */
function makeStore(sources = []) {
  return {
    feedSources: sources,
    feedItems: [],
    marks: [],
    markDirty(part) { this.marks.push(part) }
  }
}

function src(over = {}) {
  return {
    id: 'feed_1',
    name: '教务处通知',
    listUrl: 'https://a.example/list',
    encoding: 'auto',
    dateFormat: 'auto',
    enabled: true,
    intervalDays: 1,
    selectors: { row: '.item', title: 'a', link: 'a', date: '.date' },
    ...over
  }
}

const OK_PAGE = { ok: true, url: 'https://a.example/list', status: 200, html: '<html></html>', encoding: 'utf-8', bytes: 100 }
const item = (title, date) => ({ title, date, url: 'https://a.example/n/1.htm' })

/** fetch 成功 + 解析出给定条目 */
function page(items) {
  vi.mocked(fetchFeedPage).mockResolvedValue(OK_PAGE)
  vi.mocked(extractItems).mockReturnValue({ ok: true, items, stats: {}, kind: 'rule' })
}

/* ─────────────────── 指纹：为什么不是对 HTML 取 hash ─────────────────── */

describe('contentHash', () => {
  it('只认标题与日期：换个顺序、换个链接都算"同一页"', () => {
    const a = [item('通知一', '2026-07-01'), item('通知二', '2026-07-02')]
    const b = [
      { ...item('通知二', '2026-07-02'), url: 'https://a.example/n/2.htm?from=index' },
      item('通知一', '2026-07-01')
    ]
    expect(contentHash(a)).toBe(contentHash(b))
  })

  it('标题或日期变了就是"另一页"', () => {
    const base = [item('通知一', '2026-07-01')]
    expect(contentHash(base)).not.toBe(contentHash([item('通知一（修订）', '2026-07-01')]))
    expect(contentHash(base)).not.toBe(contentHash([item('通知一', '2026-07-09')]))
  })

  it('空的一页也有稳定的指纹', () => {
    expect(contentHash([])).toBe('0|')
    expect(contentHash([])).toBe(contentHash(null))
  })
})

/* ─────────────────── 去重：同一篇只提醒一次 ─────────────────── */

describe('planNewItems', () => {
  it('第一次见到的一律算新的，带上 firstSeen 与 status', () => {
    const r = planNewItems([item('通知一', '2026-07-01')], [], { sourceId: 'feed_1', now: T0 })
    expect(r.added).toHaveLength(1)
    expect(r.added[0]).toMatchObject({ sourceId: 'feed_1', firstSeen: T0, status: 'new', title: '通知一', date: '2026-07-01' })
    expect(r.added[0].key).toBeTruthy()
  })

  it('已经有过的条目**不会**再算新的（这就是"重复抓取不重复提醒"）', () => {
    const first = planNewItems([item('通知一', '2026-07-01')], [], { sourceId: 'feed_1', now: T0 })
    const second = planNewItems([item('通知一', '2026-07-01')], first.added, { sourceId: 'feed_1', now: T0 + DAY })
    expect(second.added).toEqual([])
    expect(second.known).toBe(1)
  })

  it('去重是**全局**的：教务处和学院两个源抓到同一条，只留一条', () => {
    const fromJwc = planNewItems([item('关于暑期社会实践的通知', '2026-07-01')], [], { sourceId: 'feed_jwc', now: T0 })
    // 学院页上那条标题一样（可能带首尾空白）、日期一样 —— 就是同一篇
    const fromXy = planNewItems(
      [item(' 关于暑期社会实践的通知 ', '2026-07-01')],
      fromJwc.added,
      { sourceId: 'feed_xy', now: T0 }
    )
    expect(fromXy.added).toEqual([])
  })

  it('同一轮里出现两次（页面上真有两条一模一样的）也只留一条', () => {
    const r = planNewItems([item('通知一', '2026-07-01'), item('通知一', '2026-07-01')], [], { now: T0 })
    expect(r.added).toHaveLength(1)
  })

  it('标题和日期都空的不是一条条目，跳过', () => {
    const r = planNewItems([item('', ''), item('通知一', '2026-07-01')], [], { now: T0 })
    expect(r.added).toHaveLength(1)
    expect(r.added[0].title).toBe('通知一')
  })

  it('已有条目**没有** key 字段（旧数据）时按标题+日期现算，照样认得出是同一篇', () => {
    // 只在"有 key"时读 key、没有时才现算 —— 顺着写会更简单，但那样
    // 10a 之前（或别的入口写进来）的条目一条都无法参与去重，表现是
    // "同一篇通知又被提醒了一次"，而它看起来完全正常。
    const r = planNewItems(
      [item('通知一', '2026-07-01')],
      [{ title: '通知一', date: '2026-07-01' }],
      { now: T0 }
    )
    expect(r.added).toEqual([])
    expect(r.known).toBe(1)
  })
})

describe('状态', () => {
  it('归档 / 忽略算"处置过了"，待处理 / 已提醒不算', () => {
    expect(isActioned({ status: 'archived' })).toBe(true)
    expect(isActioned({ status: 'ignored' })).toBe(true)
    expect(isActioned({ status: 'new' })).toBe(false)
    expect(isActioned({ status: 'notified' })).toBe(false)
    expect(isActioned({})).toBe(false)
  })

  it('四个状态都有中文名', () => {
    expect(Object.keys(ITEM_STATUS_LABELS).sort()).toEqual(['archived', 'ignored', 'new', 'notified'])
  })
})

describe('describeCheck —— 四种结果四句话', () => {
  it('"没抓到"和"没有新的"不许说成同一句', () => {
    const texts = CHECK_OUTCOMES.map((k) => describeCheck(k, { count: 2, error: '超时' }))
    expect(new Set(texts).size).toBe(CHECK_OUTCOMES.length)
    expect(describeCheck('added', { count: 3 })).toContain('3')
    expect(describeCheck('failed', { error: '对方返回 404（不是 200）' })).toContain('404')
  })

  it('没见过的 outcome 也要给一句人话，不能是 undefined', () => {
    expect(describeCheck('something-else')).toBe('检查完成')
  })
})

/* ─────────────────── 该不该跑 ─────────────────── */

describe('检查频率', () => {
  it('选项本身就是下限：最短那一档就是 10e 说的 6 小时', () => {
    const values = INTERVAL_OPTIONS.map((o) => o.value)
    expect(Math.min(...values)).toBe(MIN_INTERVAL_DAYS)
    expect(MIN_INTERVAL_DAYS).toBe(0.25)
    // 每隔一档都有中文名，界面上不会出现一个空的选项
    expect(INTERVAL_OPTIONS.every((o) => o.label)).toBe(true)
  })

  it('垃圾值落到默认值，越界值夹到区间里', () => {
    expect(clampIntervalDays(undefined)).toBe(DEFAULT_INTERVAL_DAYS)
    expect(clampIntervalDays('每天')).toBe(DEFAULT_INTERVAL_DAYS)
    expect(clampIntervalDays(0)).toBe(DEFAULT_INTERVAL_DAYS)
    expect(clampIntervalDays(-3)).toBe(DEFAULT_INTERVAL_DAYS)
    expect(clampIntervalDays(0.01)).toBe(MIN_INTERVAL_DAYS)
    expect(clampIntervalDays(999)).toBe(MAX_INTERVAL_DAYS)
    expect(clampIntervalDays(7)).toBe(7)
  })
})

describe('isDue', () => {
  it('没开自动检查的一条都不跑', () => {
    expect(isDue(src({ enabled: false, lastChecked: 0 }), T0)).toBe(false)
  })

  it('规则不完整的也不跑（跑了只会得到一条"解析失败"）', () => {
    expect(isDue(src({ listUrl: '', lastChecked: 0 }), T0)).toBe(false)
    expect(isDue(src({ selectors: { row: '' }, lastChecked: 0 }), T0)).toBe(false)
  })

  it('从没检查过算到期 —— 刚配好的源应该马上看一眼，而不是先等一天', () => {
    expect(isDue(src({ lastChecked: 0 }), T0)).toBe(true)
    expect(isDue(src({ lastChecked: undefined }), T0)).toBe(true)
  })

  it('按各自的频率算到期', () => {
    expect(isDue(src({ intervalDays: 1, lastChecked: T0 - 23 * HOUR }), T0)).toBe(false)
    expect(isDue(src({ intervalDays: 1, lastChecked: T0 - 25 * HOUR }), T0)).toBe(true)
    // 6 小时那一档
    expect(isDue(src({ intervalDays: 0.25, lastChecked: T0 - 5 * HOUR }), T0)).toBe(false)
    expect(isDue(src({ intervalDays: 0.25, lastChecked: T0 - 7 * HOUR }), T0)).toBe(true)
  })

  it('dueSources 只挑到期的那些', () => {
    const list = [
      src({ id: 'a', lastChecked: T0 - 2 * DAY }),
      src({ id: 'b', lastChecked: T0 - 1 * HOUR }),
      src({ id: 'c', enabled: false, lastChecked: 0 })
    ]
    expect(dueSources(list, T0).map((s) => s.id)).toEqual(['a'])
  })

  it('checkableSources 是另一份名单：配好了就算，不看开关也不看到期', () => {
    const list = [
      src({ id: 'a', lastChecked: T0 - 2 * DAY }),
      src({ id: 'b', lastChecked: T0 - 1 * HOUR }),
      src({ id: 'c', enabled: false, lastChecked: 0 }),
      src({ id: 'd', listUrl: '' })
    ]
    expect(checkableSources(list).map((s) => s.id)).toEqual(['a', 'b', 'c'])
  })

  it('nextDueAt：没有可跑的源时是 null，界面据此说"没开自动检查"', () => {
    expect(nextDueAt([], T0)).toBe(null)
    expect(nextDueAt([src({ enabled: false })], T0)).toBe(null)
    expect(nextDueAt([src({ lastChecked: T0 - 1 * HOUR, intervalDays: 1 })], T0)).toBe(T0 - HOUR + DAY)
  })
})

describe('scheduleSummary', () => {
  it('说得清"下次大概什么时候"', () => {
    expect(scheduleSummary({ lastChecked: 0 })).toBe('还没检查过')
    // 刚查过不久：一天那一档，下次还有约 24 小时
    expect(scheduleSummary({ lastChecked: T0 - 30 * 60000, intervalDays: 1 }, T0)).toBe('24 小时后检查')
    // 一小时以内用分钟说
    expect(scheduleSummary({ lastChecked: T0 - 5.5 * HOUR, intervalDays: 0.25 }, T0)).toBe('30 分钟后检查')
    // 超过两天用天说
    expect(scheduleSummary({ lastChecked: T0 - 2 * DAY, intervalDays: 7 }, T0)).toBe('5 天后检查')
    expect(scheduleSummary({ lastChecked: T0 - 25 * HOUR, intervalDays: 1 }, T0)).toBe('已到期，等待检查')
  })
})

describe('hasAutoSources', () => {
  it('半成品（开着但规则不全）不算 —— 不因为一条填了一半的源就白开一个钟', () => {
    expect(hasAutoSources([])).toBe(false)
    expect(hasAutoSources([src({ enabled: false })])).toBe(false)
    expect(hasAutoSources([src({ enabled: true, listUrl: '' })])).toBe(false)
    expect(hasAutoSources([src({ enabled: true })])).toBe(true)
  })
})

/* ─────────────────── 结果写回源 ─────────────────── */

describe('applyCheckResult', () => {
  it('成功时记下检查时间与指纹', () => {
    const store = makeStore([src()])
    applyCheckResult(store, store.feedSources[0], { outcome: 'unchanged', hash: '2|a\nb' }, T0)
    expect(store.feedSources[0]).toMatchObject({ lastChecked: T0, lastHash: '2|a\nb', failStreak: 0 })
    expect(store.marks).toContain('feedSources')
  })

  it('失败时也记检查时间（否则一直失败的源会被每一拍重试，等于连发），但**不动指纹**', () => {
    const store = makeStore([src({ lastChecked: T0 - DAY, lastHash: '2|a\nb' })])
    applyCheckResult(store, store.feedSources[0], { outcome: 'failed', error: '超时' }, T0)
    expect(store.feedSources[0].lastChecked).toBe(T0)
    // 写进去就等于宣称"这一页现在是空的"，下一次真抓到东西时就全被当成新的
    expect(store.feedSources[0].lastHash).toBe('2|a\nb')
    expect(store.feedSources[0].failStreak).toBe(1)
  })

  it('连续失败累计、成功清零', () => {
    const store = makeStore([src()])
    const row = store.feedSources[0]
    for (const t of [T0, T0 + HOUR, T0 + 2 * HOUR]) applyCheckResult(store, row, { outcome: 'failed', error: 'x' }, t)
    expect(row.failStreak).toBe(FAIL_ALERT_STREAK)
    applyCheckResult(store, row, { outcome: 'unchanged', hash: 'h' }, T0 + 3 * HOUR)
    expect(row.failStreak).toBe(0)
  })

  it('记录已被别处删掉时不炸，如实返回 0', () => {
    const store = makeStore([])
    expect(applyCheckResult(store, src(), { outcome: 'failed' }, T0)).toBe(0)
  })

  it('失败时把"是哪一类、原话是什么"一起记在源上（10e：界面上的建议要按类给）', () => {
    const store = makeStore([src()])
    const row = store.feedSources[0]
    applyCheckResult(store, row, {
      outcome: 'failed',
      kind: 'blocked',
      error: '对方返回的是一个人机验证页（不是你要的通知页）—— 这个应用不会绕过它，请手动打开这个地址看看，或者换一个源'
    }, T0)
    expect(row.lastFailKind).toBe('blocked')
    expect(row.lastError).toContain('人机验证')
  })

  it('再成功一次就把失败痕迹擦掉 —— 界面不许挂一句过期的原因', () => {
    const store = makeStore([src()])
    const row = store.feedSources[0]
    applyCheckResult(store, row, { outcome: 'failed', kind: 'blocked', error: '被挡住了' }, T0)
    applyCheckResult(store, row, { outcome: 'unchanged', hash: 'h' }, T0 + HOUR)
    expect(row.failStreak).toBe(0)
    // 留着它的话，一条其实正常的源旁边会一直挂着一句"被挡住了"，
    // 而用户没有任何办法判断它还在不在发生
    expect(row.lastError).toBe('')
    expect(row.lastFailKind).toBe('')
  })
})

/* ─────────────────── 连续失败时给什么建议（10e）─────────────────── */

describe('failAdvice：建议要按"怎么坏的"给', () => {
  it('被反爬挡下来时**不叫用户改规则** —— 规则本来就没写错', () => {
    const a = failAdvice('blocked')
    expect(a).toContain('不会绕过')
    expect(a).not.toContain('测试规则')
  })

  it('限流是另一档建议：调长间隔（有回头路），不是"换个源"', () => {
    const a = failAdvice('rate-limit')
    expect(a).toContain('间隔')
    expect(a).not.toContain('不会绕过')
    expect(a).not.toBe(failAdvice('blocked'))
  })

  it('解析不出来才叫用户重新测试规则', () => {
    expect(failAdvice('parse')).toContain('重新测试规则')
  })

  it('地址不对与连不上是两种建议（一个要改地址，一个先等等）', () => {
    expect(failAdvice('protocol')).toContain('地址')
    expect(failAdvice('timeout')).toContain('等等')
    expect(failAdvice('ENOTFOUND')).toBe(failAdvice('timeout')) // Node 的网络错误码归这一类
    expect(failAdvice('')).toBe(failAdvice('timeout'))
  })

  it('每一种都说得出一句能做的话（不出现空串或 undefined）', () => {
    for (const k of ['blocked', 'rate-limit', 'protocol', 'redirect', 'parse', 'http', 'too-large', 'timeout', 'network', '']) {
      expect(failAdvice(k), k).toBeTruthy()
      expect(failAdvice(k)).not.toMatch(/undefined/)
    }
  })
})

/* ─────────────────── 整条链：抓 → 解析 → 比对 → 入库 ─────────────────── */

describe('runCheck / runDueChecks', () => {
  it('第一次检查：抓到两条就入库两条', async () => {
    page([item('通知一', '2026-07-01'), item('通知二', '2026-07-02')])
    const store = makeStore([src()])
    const r = await runCheck(store, store.feedSources[0], T0)
    expect(r.outcome).toBe('added')
    expect(r.added).toHaveLength(2)
    expect(store.feedItems).toHaveLength(2)
    expect(store.marks).toContain('feedItems')
  })

  it('**同一页面再抓一次不产生重复条目**（10b 的验收第一条）', async () => {
    page([item('通知一', '2026-07-01'), item('通知二', '2026-07-02')])
    const store = makeStore([src()])
    const row = store.feedSources[0]

    const first = await runCheck(store, row, T0)
    applyCheckResult(store, row, first, T0)
    const second = await runCheck(store, row, T0 + DAY)

    expect(first.outcome).toBe('added')
    expect(second.outcome).toBe('unchanged') // 指纹一样，连比对都不用做
    expect(store.feedItems).toHaveLength(2)
  })

  it('指纹一样时不碰 feedItems —— 这是"最少动作"的那条路', async () => {
    page([item('通知一', '2026-07-01')])
    const store = makeStore([src({ lastHash: '' })])
    const row = store.feedSources[0]
    const first = await runCheck(store, row, T0)
    applyCheckResult(store, row, first, T0)
    store.marks.length = 0
    await runCheck(store, row, T0 + DAY)
    // 一次都没写 feedItems：不然每 6 小时都会在库上写一遍（markDirty → 落盘）
    expect(store.marks).toEqual([])
  })

  it('页面变了但没有新条目 → changed-no-new，且**不入库**', async () => {
    page([item('通知一', '2026-07-01')])
    const store = makeStore([src()])
    const row = store.feedSources[0]
    const first = await runCheck(store, row, T0)
    applyCheckResult(store, row, first, T0)

    // 页面上多了一条**已经见过**的（比如别的源先抓到过），外加原有那条
    store.feedItems.push({
      key: itemKey(item('通知三', '2026-07-03')),
      title: '通知三',
      date: '2026-07-03',
      status: 'new'
    })
    page([item('通知一', '2026-07-01'), item('通知三', '2026-07-03')])
    const second = await runCheck(store, row, T0 + DAY)

    expect(second.outcome).toBe('changed-no-new')
    expect(second.added).toEqual([])
    expect(store.feedItems).toHaveLength(2)
  })

  it('新增条目才提醒（10b 的验收第二条）', async () => {
    page([item('通知一', '2026-07-01')])
    const store = makeStore([src()])
    const row = store.feedSources[0]
    const first = await runCheck(store, row, T0)
    applyCheckResult(store, row, first, T0)

    // 第二天页面上多了今天这条
    page([item('通知四', '2026-07-03'), item('通知一', '2026-07-01')])
    const second = await runCheck(store, row, T0 + DAY)

    expect(second.outcome).toBe('added')
    expect(second.added).toHaveLength(1)
    expect(second.added[0].title).toBe('通知四')
    expect(store.feedItems).toHaveLength(2)
  })

  it('抓不到就是 failed，带得出原因', async () => {
    vi.mocked(fetchFeedPage).mockResolvedValue({ ok: false, kind: 'http', status: 404, error: '对方返回 404（不是 200）' })
    const store = makeStore([src()])
    const r = await runCheck(store, store.feedSources[0], T0)
    expect(r.outcome).toBe('failed')
    expect(r.error).toContain('404')
    expect(store.feedItems).toHaveLength(0)
  })

  it('失败的那一类要一路传出去（10e）—— 提示条只能靠它给对建议', async () => {
    vi.mocked(fetchFeedPage).mockResolvedValue({
      ok: false, kind: 'blocked', status: 403, error: '对方拦下了这次访问（HTTP 403），给的是一个验证页 —— ……'
    })
    const store = makeStore([src()])
    const r = await runCheck(store, store.feedSources[0], T0)
    expect(r.kind).toBe('blocked')
    expect(failAdvice(r.kind)).toContain('不会绕过')

    // 一路到"跑一轮"的那份小结里也要有 —— App.vue 的提示条读的是那个
    const summary = await runDueChecks(store, T0)
    expect(summary.failed[0].kind).toBe('blocked')
  })

  it('解析失败也是 failed —— "抓到了但一条都没匹配上"不能被当成"没有新条目"', async () => {
    vi.mocked(fetchFeedPage).mockResolvedValue(OK_PAGE)
    vi.mocked(extractItems).mockReturnValue({ ok: false, kind: 'empty', error: '页面里没找到 .item', items: [], stats: {} })
    const store = makeStore([src()])
    const r = await runCheck(store, store.feedSources[0], T0)
    expect(r.outcome).toBe('failed')
    expect(r.error).toContain('.item')
    // 规则过期这一类与"被挡住了"要分得开：两者的建议完全相反
    expect(r.kind).toBe('parse')
  })

  it('runDueChecks 只跑到期的源，并按颗兜住失败', async () => {
    const store = makeStore([
      src({ id: 'a', name: '到期的一条', lastChecked: 0 }),
      src({ id: 'b', name: '刚查过的一条', lastChecked: T0 - 60000, intervalDays: 1 }),
      src({ id: 'c', name: '没开自动的', enabled: false, lastChecked: 0 })
    ])
    page([item('通知一', '2026-07-01')])
    const summary = await runDueChecks(store, T0)

    expect(summary.ran).toBe(1) // b 没到期、c 没开
    expect(summary.added).toBe(1)
    expect(store.feedSources.find((s) => s.id === 'a').lastChecked).toBeGreaterThan(0)
    expect(store.feedSources.find((s) => s.id === 'b').lastChecked).toBe(T0 - 60000)
    expect(store.feedSources.find((s) => s.id === 'c').lastHash).toBeUndefined()
  })

  it('立即检查（runAllChecks）不看间隔、也不看「自动检查」那个开关', async () => {
    // 按钮上写着"立即"，回一句"还没到期"是说不通的；而 enabled:false 那一档
    // 在界面上写的是「仅手动」—— 连手动点名都不抓它，这一档就没有意义了
    const store = makeStore([
      src({ id: 'a', name: '刚查过的', lastChecked: T0 - 60000, intervalDays: 7 }),
      src({ id: 'b', name: '只手动的', enabled: false, lastChecked: 0 }),
      src({ id: 'c', name: '规则不全的', listUrl: '' })
    ])
    page([item('通知一', '2026-07-01')])

    const summary = await runAllChecks(store, T0)
    expect(summary.ran).toBe(2) // a 与 b；c 规则都不全，抓也是白抓
    expect(store.feedItems).toHaveLength(1) // 第二条没抓到新的（同一条通知）
  })

  it('一条源失败不影响同轮的其它源', async () => {
    const store = makeStore([
      src({ id: 'a', name: '好的一条', lastChecked: 0 }),
      src({ id: 'b', name: '坏的一条', lastChecked: 0, listUrl: 'https://b.example/list' })
    ])
    vi.mocked(fetchFeedPage).mockImplementation(async (p) => (
      p.url.includes('b.example')
        ? { ok: false, kind: 'timeout', error: '超过 15 秒没有响应' }
        : OK_PAGE
    ))
    vi.mocked(extractItems).mockReturnValue({ ok: true, items: [item('通知一', '2026-07-01')], stats: {} })

    const summary = await runDueChecks(store, T0)
    expect(summary.ran).toBe(2)
    expect(summary.added).toBe(1)
    expect(summary.failed).toHaveLength(1)
    expect(summary.failed[0]).toMatchObject({ name: '坏的一条', streak: 1 })
    // 好的一条照样入库、照样记了检查时间
    expect(store.feedItems).toHaveLength(1)
    expect(store.feedSources.find((s) => s.id === 'a').lastChecked).toBeTruthy()
    // 坏的这条也记了检查时间 —— 否则下一拍又会重试它，等于对着连不上的地址连发
    expect(store.feedSources.find((s) => s.id === 'b').lastChecked).toBeTruthy()
  })
})

/* ─────────────────── 该不该武装那个钟 ─────────────────── */

describe('createFeedAutoCheck', () => {
  /** 攒下来的退订函数，用来验 stop() 真的退了订 */
  let offs
  function makeChecker({ canAuto = true, sources = [src()], ...rest } = {}) {
    offs = []
    vi.mocked(onFeedTick).mockImplementation(() => {
      const off = vi.fn()
      offs.push(off)
      return off
    })
    page([item('通知一', '2026-07-01')])
    const store = makeStore(sources)
    const ctl = createFeedAutoCheck({ store, canAutoFetch: () => canAuto, ...rest })
    return { store, ctl }
  }

  it('标准版 + 一条开着自动检查的源 → 武装，并且**立刻先跑一轮**', async () => {
    const { ctl } = makeChecker()
    await ctl.refresh()
    expect(vi.mocked(scheduleFeeds)).toHaveBeenCalledWith({ enabled: true })
    expect(ctl.isArmed()).toBe(true)
    // 刚配好的源 lastChecked 是空的，isDue 判定为到期 —— 不等 60 秒的心跳
    expect(vi.mocked(fetchFeedPage)).toHaveBeenCalledTimes(1)
  })

  it('**基础版不武装那个钟**，哪怕源开着自动检查', async () => {
    // policy.autoFetch 在基础版是 level:'manual'（`ok` 仍为 true）——
    // 按 ok 判会让基础版也开钟，界面一切正常而学校公告悄悄不再被检查
    const { ctl } = makeChecker({ canAuto: false })
    await ctl.refresh()
    expect(ctl.isArmed()).toBe(false)
    expect(vi.mocked(scheduleFeeds)).not.toHaveBeenCalled()
    expect(vi.mocked(fetchFeedPage)).not.toHaveBeenCalled()
  })

  it('没有开着的源就不开钟 —— 不为一条填了一半的源白养一个定时器', async () => {
    const { ctl } = makeChecker({ sources: [src({ enabled: false })] })
    await ctl.refresh()
    expect(ctl.isArmed()).toBe(false)
    expect(vi.mocked(scheduleFeeds)).not.toHaveBeenCalled()
  })

  it('最后一条自动源被关掉 → 钟必须停下来', async () => {
    const { store, ctl } = makeChecker()
    await ctl.refresh()
    store.feedSources[0].enabled = false
    await ctl.refresh()
    expect(vi.mocked(scheduleFeeds)).toHaveBeenLastCalledWith({ enabled: false })
    expect(ctl.isArmed()).toBe(false)
  })

  it('主进程说没武装上（网页版）就照它说的记 —— 界面不许显示"已开启"', async () => {
    vi.mocked(scheduleFeeds).mockResolvedValue({ ok: false, armed: false, reason: 'no-electron' })
    const { ctl } = makeChecker()
    await ctl.refresh()
    expect(ctl.isArmed()).toBe(false)
  })

  it('同一时刻只跑一轮：手动点的那次叠在心跳上不会抓两遍', async () => {
    // 一次抓取要几秒（网络），而心跳一分钟一次 —— 真的叠上就是
    // 对同一个地址同时发两次请求，还可能把同一批新条目算两遍
    const { ctl } = makeChecker({ runOnArm: false })
    // 注意顺序：makeChecker 里那次 page() 会重置 fetch 的 mock，
    // 所以这里要**在它之后**再挂自己的实现
    let release
    vi.mocked(fetchFeedPage).mockImplementation(() => new Promise((res) => { release = res }))
    vi.mocked(extractItems).mockReturnValue({ ok: true, items: [], stats: {} })

    const first = ctl.checkNow()
    const second = await ctl.checkNow() // 叠上来的那一次直接返回 null
    expect(second).toBe(null)

    // 批次八起 run() 里的第一个 await 是"先问网络开关"，所以要多放行几个
    // 微任务才轮得到那次抓取。守卫本身（`running`）仍然是同步置上的 ——
    // 上面那个 second 为 null 已经证明了这一点。
    for (let i = 0; i < 5 && typeof release !== 'function'; i++) await Promise.resolve()
    expect(typeof release).toBe('function')

    release({ ...OK_PAGE })
    await first
    expect(vi.mocked(fetchFeedPage)).toHaveBeenCalledTimes(1)
  })

  it('心跳只跑到期的，手动那一档才全跑（两边名单不同是故意的）', async () => {
    // 定时要克制（不去锤别人的服务器），手动是用户自己发的明确请求
    const { store, ctl } = makeChecker({ runOnArm: false })
    store.feedSources[0].lastChecked = Date.now() - 60000 // 刚查过
    page([])
    await ctl.run('tick')
    expect(vi.mocked(fetchFeedPage)).not.toHaveBeenCalled()

    await ctl.run('manual')
    expect(vi.mocked(fetchFeedPage)).toHaveBeenCalledTimes(1)
  })

  it('start 订了一次心跳，stop 把它退掉', async () => {
    const { ctl } = makeChecker({ runOnArm: false })
    ctl.start()
    expect(vi.mocked(onFeedTick)).toHaveBeenCalledTimes(1)
    await ctl.refresh()
    ctl.stop()
    expect(offs[0]).toHaveBeenCalledTimes(1)
    expect(ctl.isArmed()).toBe(false)
  })

  it('心跳到了就跑一轮到期的', async () => {
    const { ctl } = makeChecker({ runOnArm: false })
    ctl.start()
    // start() 才是订心跳的那一刻，回调要从这里取
    const tick = vi.mocked(onFeedTick).mock.calls[0][0]
    await ctl.refresh() // 先武装上
    await tick()
    expect(vi.mocked(fetchFeedPage)).toHaveBeenCalled()
  })
})

/* ─────────────────── 「连接外部网络」关着时（批次八 · 8B） ─────────────────── */

describe('createFeedAutoCheck · 外部网络关着', () => {
  /** 攒下来的退订函数，用来验 stop() 真的退了订 */
  let offs
  function makeChecker({ canAuto = true, sources = [src()], net = true, ...rest } = {}) {
    offs = []
    vi.mocked(onFeedTick).mockImplementation(() => {
      const off = vi.fn()
      offs.push(off)
      return off
    })
    page([item('通知一', '2026-07-01')])
    const store = makeStore(sources)
    const ensureNet = vi.fn(async () => net)
    const ctl = createFeedAutoCheck({
      store,
      canAutoFetch: () => canAuto,
      netEnabled: () => net,
      ensureNet,
      ...rest
    })
    return { store, ctl, ensureNet }
  }

  it('心跳（后台）关着就**跳过**，而且一次请求都不发', async () => {
    const { ctl } = makeChecker({ net: false, runOnArm: false })
    await ctl.run('tick')
    expect(vi.mocked(fetchFeedPage)).not.toHaveBeenCalled()
  })

  it('后台跳过时**不弹窗**（没人看着的定时器弹模态框是最糟的打扰）', async () => {
    const { ctl, ensureNet } = makeChecker({ net: false, runOnArm: false })
    await ctl.run('tick')
    await ctl.run('arm')
    // 这是整条功能最关键的一条纪律：后台那条路永远不许调 ensureNet
    expect(ensureNet).not.toHaveBeenCalled()
  })

  it('跳过时**不写 lastChecked** ⇒ 开关一打开就把欠下的补上', async () => {
    const { store, ctl } = makeChecker({ net: false, runOnArm: false })
    // 配成"刚查过"，本来不该到期
    store.feedSources[0].lastChecked = Date.now() - 60000
    const before = store.feedSources[0].lastChecked
    await ctl.run('tick')
    expect(store.feedSources[0].lastChecked).toBe(before)
    expect(ctl.lastSkipAt()).toBeGreaterThan(0)
  })

  it('「立即检查」关着时会问一次；用户同意「只这一次」就照跑', async () => {
    vi.mocked(onFeedTick).mockImplementation(() => () => {})
    page([item('通知一', '2026-07-01')])
    const store = makeStore([src()])
    const ensureNet = vi.fn(async () => true)
    const ctl = createFeedAutoCheck({
      store,
      canAutoFetch: () => true,
      netEnabled: () => false,
      ensureNet,
      runOnArm: false
    })
    await ctl.run('manual')
    expect(ensureNet).toHaveBeenCalledWith('feed')
    expect(vi.mocked(fetchFeedPage)).toHaveBeenCalledTimes(1)
    // 手动那一轮**不看间隔**：源是刚配好的，跑它是对的
    expect(ctl.lastSkipAt()).toBe(0)
  })

  it('弹窗挂着的当口再点一次「立即检查」：只跑一轮（守卫必须在 await 之前）', async () => {
    // 这条是**真抓到过的 bug**：把"先问网络开关"那一步放在 `running = true`
    // 之前，守卫就漏了 —— 第一下停在弹窗上、第二下看到 running 仍是 false，
    // 于是同一个地址被同时请求两次，同一批新条目也可能被算两遍。
    vi.mocked(onFeedTick).mockImplementation(() => () => {})
    page([item('通知一', '2026-07-01')])
    const store = makeStore([src()])
    let releaseNet
    const ensureNet = vi.fn(() => new Promise((res) => { releaseNet = res }))
    const ctl = createFeedAutoCheck({
      store,
      canAutoFetch: () => true,
      netEnabled: () => false,
      ensureNet,
      runOnArm: false
    })
    vi.mocked(extractItems).mockReturnValue({ ok: true, items: [], stats: {} })

    const first = ctl.run('manual')          // 停在"问开关"那一步
    const second = await ctl.run('manual')   // 叠上来的这一次必须被守卫挡住
    expect(second).toBe(null)
    expect(ensureNet).toHaveBeenCalledTimes(1)

    releaseNet(true)
    await first
    expect(vi.mocked(fetchFeedPage)).toHaveBeenCalledTimes(1)
  })

  it('「立即检查」用户点了取消 → 一轮都不跑', async () => {
    vi.mocked(onFeedTick).mockImplementation(() => () => {})
    page([item('通知一', '2026-07-01')])
    const store = makeStore([src()])
    const ctl = createFeedAutoCheck({
      store,
      canAutoFetch: () => true,
      netEnabled: () => false,
      ensureNet: async () => false
    })
    await ctl.run('manual')
    expect(vi.mocked(fetchFeedPage)).not.toHaveBeenCalled()
  })

  it('开关一打开就补跑一轮（start 里订了 net:changed）', async () => {
    let net = false
    vi.mocked(onFeedTick).mockImplementation(() => () => {})
    page([item('通知一', '2026-07-01')])
    const store = makeStore([src()])
    const ctl = createFeedAutoCheck({
      store,
      canAutoFetch: () => true,
      netEnabled: () => net,
      ensureNet: async () => true,
      runOnArm: false
    })
    ctl.start()
    const changed = vi.mocked(onNetChanged).mock.calls[0][0]
    // 还没开：这一轮什么都不做
    await changed()
    expect(vi.mocked(fetchFeedPage)).not.toHaveBeenCalled()
    // 打开之后：回调补跑
    net = true
    await changed()
    expect(vi.mocked(fetchFeedPage)).toHaveBeenCalledTimes(1)
  })

  it('stop() 把 net:changed 也退掉（不退的话一个事件处理两回）', async () => {
    let netOn = true
    const offNet = vi.fn()
    vi.mocked(onFeedTick).mockImplementation(() => () => {})
    vi.mocked(onNetChanged).mockImplementation(() => offNet)
    page([item('通知一', '2026-07-01')])
    const store = makeStore([src()])
    const ctl = createFeedAutoCheck({
      store,
      canAutoFetch: () => true,
      netEnabled: () => netOn,
      ensureNet: async () => true,
      runOnArm: false
    })
    ctl.start()
    expect(vi.mocked(onNetChanged)).toHaveBeenCalledTimes(1)
    netOn = false
    ctl.stop()
    expect(offNet).toHaveBeenCalledTimes(1)
  })
})
