import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * 采集条目的处置：归档 / 忽略（批次八 · 10c）。
 *
 * ── 这一批最怕的是「静默地什么都没做」 ───────────────────────────────
 * 「归档」按下去而政策库里没有东西，和「归档成功了」在界面上长得一模一样；
 * 用户要到下次去政策库翻的时候才发现。所以下面每一组都直接验**库里的数组**，
 * 不验返回值就收工。
 *
 * 另外两条判据是"做过的判断不能替用户重做"：
 *   · 分类留空（＝未分类）、状态留空（＝未标注）—— 源类型映射到政策分类
 *     是编的（见 utils/feeds/archive.js 的文件头）
 *   · 没有标题的条目不摆归档按钮，而不是摆一个点下去往库里塞垃圾的按钮
 */

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  ElMessageBox: { confirm: vi.fn().mockResolvedValue('confirm') }
}))

const {
  POLICY_UNCLASSIFIED_TO, canArchive, archivedPolicyOf, archiveFeedItem, ignoreFeedItem
} = await import('../src/renderer/src/utils/feeds/archive.js')
const { CATEGORY_UNCLASSIFIED } = await import('../src/renderer/src/utils/policy.js')

/** 一个够用的假 store：只带归档会碰的那几个面 */
function makeStore({ sources = [], items = [] } = {}) {
  return {
    policy: [],
    feedSources: sources,
    feedItems: items,
    logs: [],
    dirty: [],
    addLog(entry) { this.logs.push(entry); return true },
    markDirty(name) { this.dirty.push(name) },
    markDirtySoon(/* name */) {}
  }
}

/** 一条采集回来的待处理条目 */
function item(o = {}) {
  return {
    id: 'fi_1', key: '关于评选优秀学生干部的通知||2026-07-03', title: '关于评选优秀学生干部的通知',
    url: 'https://jwc.example.edu/info/1024/1002.htm', date: '2026-07-03',
    sourceId: 'fs_1', sourceName: '校教务处', status: 'new', ...o
  }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('能不能归档：判据是标题非空', () => {
  it('有标题就能', () => {
    expect(canArchive(item())).toBe(true)
  })

  it('标题是空白（空格/换行）不能 —— 进库里就是一张没头没尾的卡片', () => {
    expect(canArchive(item({ title: '   ' }))).toBe(false)
    expect(canArchive(item({ title: '\n\t' }))).toBe(false)
    expect(canArchive(item({ title: '' }))).toBe(false)
  })

  it('没有 title 字段、或者整个条目是空的，一律不能', () => {
    expect(canArchive({})).toBe(false)
    expect(canArchive(null)).toBe(false)
    expect(canArchive(undefined)).toBe(false)
  })

  it('日期缺了不影响归档 —— 政策库本来就有没填日期的记录（导入那条路也会留空）', () => {
    expect(canArchive(item({ date: '' }))).toBe(true)
  })
})

describe('归档：政策库里真的多了一条', () => {
  it('建出记录、推进库、并把条目标成已归档', () => {
    const store = makeStore({ items: [item()] })
    const it0 = store.feedItems[0]

    const res = archiveFeedItem(store, it0, { sourceName: '校教务处' })

    expect(res.ok).toBe(true)
    expect(res.already).toBeFalsy()
    expect(store.policy).toHaveLength(1)

    const rec = store.policy[0]
    expect(rec.id).toMatch(/^pol_/)
    expect(rec.title).toBe('关于评选优秀学生干部的通知')
    expect(rec.date).toBe('2026-07-03')
    expect(rec.sourceUrl).toBe('https://jwc.example.edu/info/1024/1002.htm')
    expect(rec.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(res.record).toBe(rec)

    // 条目那一侧（库里那份和传进来的那份都要动 —— 界面拿的是后者）
    expect(store.feedItems[0].status).toBe('archived')
    expect(store.feedItems[0].policyId).toBe(rec.id)
    expect(it0.status).toBe('archived')
    expect(archivedPolicyOf(store, it0)).toBe(rec)
  })

  it('分类留空（＝未分类）、状态留空（＝未标注）—— 不替用户给文件盖「现行」的章', () => {
    const store = makeStore({ items: [item()] })
    archiveFeedItem(store, store.feedItems[0], { sourceName: '校教务处' })
    expect(store.policy[0].category).toBe('')
    expect(store.policy[0].status).toBe('')
  })

  it('记录字段与 Policy.vue 的编辑器默认值同形 —— 归档进去的条目要能被正常编辑', () => {
    const store = makeStore({ items: [item()] })
    archiveFeedItem(store, store.feedItems[0], { sourceName: '校教务处' })
    const keys = Object.keys(store.policy[0]).sort()
    expect(keys).toEqual([
      'category', 'content', 'createdAt', 'date', 'docNo', 'effectiveDate', 'id',
      'issuer', 'notes', 'revision', 'sourceUrl', 'status', 'summary', 'tags', 'title'
    ].sort())
  })

  it('备注只写"归档"这件事本身：出处 + 日期', () => {
    const store = makeStore({ items: [item()] })
    archiveFeedItem(store, store.feedItems[0], { sourceName: '校教务处' })
    const notes = store.policy[0].notes
    expect(notes).toContain('信息采集')
    expect(notes).toContain('校教务处')
    expect(notes).toMatch(/\d{4}-\d{2}-\d{2} 归档/)
    // 这里原先还跟着一句「正文尚未抓取」。10d 接上归档即抓正文之后，那句在
    // 抓成功时就成了一句**假话** —— 而备注是用户核对这条记录时唯一会读的地方。
    // 抓取结果现在由 enrich 接在后面（见 tests/feedsEnrich.test.js）。
    expect(notes).not.toContain('正文尚未抓取')
  })

  it('来源名取不到时写「（来源已删除）」，与列表里那一列用的是同一个说法', () => {
    const store = makeStore({ items: [item({ sourceName: '' })] })
    archiveFeedItem(store, store.feedItems[0])
    expect(store.policy[0].notes).toContain('（来源已删除）')
  })

  it('记一条操作日志，且日志里看得见它是从信息采集来的', () => {
    const store = makeStore({ items: [item()] })
    archiveFeedItem(store, store.feedItems[0], { sourceName: '校教务处' })
    expect(store.logs).toHaveLength(1)
    const log = store.logs[0]
    expect(log.action).toBe('添加')
    expect(log.module).toBe('政策智库')
    expect(log.target).toBe('关于评选优秀学生干部的通知')
    // 日志页只渲染 detail，不渲染 extra 里加的键 —— 出处必须写在 detail 上
    expect(log.detail).toBe('关于评选优秀学生干部的通知（来自信息采集）')
  })

  it('把两个集合都标脏（政策库多了一条、采集条目改了状态）', () => {
    const store = makeStore({ items: [item()] })
    archiveFeedItem(store, store.feedItems[0])
    expect(store.dirty).toContain('policy')
    expect(store.dirty).toContain('feedItems')
  })

  it('政策库与采集条目两个集合分别标脏，不重复标同一个', () => {
    const store = makeStore({ items: [item()] })
    archiveFeedItem(store, store.feedItems[0])
    expect(store.dirty.filter((d) => d === 'policy')).toHaveLength(1)
  })
})

describe('重复归档：不再建第二条', () => {
  it('点第二次返回 already，库里还是一条', () => {
    const store = makeStore({ items: [item()] })
    const it0 = store.feedItems[0]
    const first = archiveFeedItem(store, it0)
    const second = archiveFeedItem(store, it0)

    expect(second.ok).toBe(true)
    expect(second.already).toBe(true)
    expect(second.record).toBe(first.record)
    expect(store.policy).toHaveLength(1)
  })

  it('去重靠条目自己带着 policyId —— 界面传进来的就是 store 里那一份，所以第二次必然是 already', () => {
    // 这里刻意钉住的是**实现所依赖的前提**，而不是"两次点击都安全"这个结论：
    // 政策库里那条记录已经带上了 id，条目也回了写。界面渲染待处理行时取的正是
    // store.feedItems 里的对象（Feeds.vue 的 items），所以这条链是闭合的。
    // 若哪天有人改成"另拷贝一份条目对象传给归档"，下面第一句就会红 ——
    // 那正是在提醒他：拷贝件不带 policyId，去重会失效。
    const store = makeStore({ items: [item()] })
    archiveFeedItem(store, store.feedItems[0])
    expect(store.feedItems[0].policyId).toBeTruthy()
    const again = archiveFeedItem(store, store.feedItems[0])
    expect(again.already).toBe(true)
    expect(store.policy).toHaveLength(1)
  })

  it('政策记录被删掉之后再归档一次，会重新建一条（而不是指向一个不存在的 id）', () => {
    const store = makeStore({ items: [item()] })
    const it0 = store.feedItems[0]
    archiveFeedItem(store, it0)
    store.policy.length = 0 // 用户在政策库把这条删了
    const again = archiveFeedItem(store, it0)
    expect(again.ok).toBe(true)
    expect(again.already).toBeFalsy()
    expect(store.policy).toHaveLength(1)
    expect(it0.policyId).toBe(store.policy[0].id)
  })
})

describe('归档失败时说得出话，不抛', () => {
  it('没有标题 → ok:false 且库里没多东西', () => {
    const store = makeStore({ items: [item({ title: '  ' })] })
    const res = archiveFeedItem(store, store.feedItems[0])
    expect(res.ok).toBe(false)
    expect(res.reason).toContain('标题')
    expect(store.policy).toHaveLength(0)
    expect(store.feedItems[0].status).toBe('new') // 状态不能被动过
    expect(store.dirty).toHaveLength(0)
  })

  it('store 或条目为空 → ok:false，不抛', () => {
    expect(archiveFeedItem(null, item()).ok).toBe(false)
    expect(archiveFeedItem(makeStore(), null).ok).toBe(false)
  })

  it('数据还没加载出来（policy 不是数组）→ ok:false，不抛', () => {
    const store = makeStore()
    store.policy = undefined
    expect(archiveFeedItem(store, item()).ok).toBe(false)
  })

  it('条目已经在 store 里找不到了（列表刷新过）也不炸', () => {
    const store = makeStore({ items: [] })
    const res = archiveFeedItem(store, item())
    expect(res.ok).toBe(true)
    expect(store.policy).toHaveLength(1)
  })
})

describe('忽略：不删记录，只是不再待处理', () => {
  it('状态改成 ignored，两个集合都标脏，条数不变', () => {
    const store = makeStore({ items: [item()] })
    const it0 = store.feedItems[0]
    expect(ignoreFeedItem(store, it0)).toBe(true)
    expect(it0.status).toBe('ignored')
    expect(store.feedItems).toHaveLength(1)
    expect(store.dirty).toContain('feedItems')
  })

  it('忽略不会往政策库里放东西', () => {
    const store = makeStore({ items: [item()] })
    ignoreFeedItem(store, store.feedItems[0])
    expect(store.policy).toHaveLength(0)
    expect(store.logs).toHaveLength(0)
  })

  it('store 或条目为空 → false，不抛', () => {
    expect(ignoreFeedItem(null, item())).toBe(false)
    expect(ignoreFeedItem(makeStore(), null)).toBe(false)
  })
})

describe('归档之后的去向链接', () => {
  it('直达政策库的「未分类」那一格 —— 分类留空就得给一条找到它的路', () => {
    expect(POLICY_UNCLASSIFIED_TO).toEqual({ path: '/policy', query: { category: CATEGORY_UNCLASSIFIED } })
    expect(CATEGORY_UNCLASSIFIED).toBe('__unclassified__')
  })
})

describe('archivedPolicyOf', () => {
  it('条目没有 policyId → null', () => {
    expect(archivedPolicyOf(makeStore(), item())).toBeNull()
  })

  it('记录已被删除 → null（界面据此不再显示「在政策库」）', () => {
    const store = makeStore({ items: [item({ policyId: 'pol_gone' })] })
    expect(archivedPolicyOf(store, store.feedItems[0])).toBeNull()
  })

  it('store 为空 → null，不抛', () => {
    expect(archivedPolicyOf(null, item({ policyId: 'pol_1' }))).toBeNull()
  })
})
