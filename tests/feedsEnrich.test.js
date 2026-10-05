import { describe, it, expect, vi } from 'vitest'
import { enrichPolicyRecord, enrichSummary } from '../src/renderer/src/utils/feeds/enrich.js'

/**
 * 归档之后的补全（批次八 · 10d）—— 调度这一层。
 *
 * 这里测的不是"正文认得准不准"（那要真的 DOMParser，见 feedsArticle 说明），
 * 而是**每一步失败写成哪句话、落到哪个字段**。这一层最容易的失败是静默的：
 * 抓失败了照样返回 ok、附件存不下来当没发生、备注里写一句"已归档"就完事 ——
 * 于是用户库里有条记录、没有正文，而他没有任何地方能看出是为什么。
 */

function makeStore(record = {}) {
  const store = {
    policy: [],
    feedItems: [],
    logs: [],
    dirty: [],
    markDirty(c) { this.dirty.push(c) },
    addLog(entry) { this.logs.push(entry) }
  }
  const rec = {
    id: 'pol1', title: '关于评选优秀学生干部的通知', date: '2026-10-04',
    notes: '来自信息采集「校教务处公告」，2026-10-05 归档。', content: '',
    category: '', status: '', sourceUrl: 'https://jwc.example.edu.cn/info/1024/1001.htm',
    ...record
  }
  store.policy.push(rec)
  return { store, rec }
}

const ITEM = { id: 'fi1', title: '关于评选优秀学生干部的通知', url: 'https://jwc.example.edu.cn/info/1024/1001.htm', date: '2026-10-04' }

/** 一整套假依赖。默认全部成功；要验哪条失败就覆盖哪一条 */
function deps(over = {}) {
  return {
    now: () => new Date('2026-10-05T02:00:00.000Z'),
    fetchPage: vi.fn(async () => ({ ok: true, url: ITEM.url, html: '<html></html>' })),
    extractArticle: vi.fn(() => ({
      ok: true, kind: 'container', text: '第一条 为做好评选工作，特制定本办法。', chars: 20,
      truncated: false, attachments: [], reason: '', container: '#vsb_content'
    })),
    fetchBinary: vi.fn(async () => ({ ok: true, bytes: new Uint8Array([37, 80, 68, 70]), filename: '通知文件.pdf' })),
    addFile: vi.fn(async () => ({ ok: true, name: '通知文件.pdf', storedName: 'abc-通知文件.pdf', ext: 'pdf', size: 4 })),
    parseDoc: vi.fn(async () => ({ ok: true, kind: 'pdf', pages: [{ n: 1, text: '第一条 为做好评选工作' }], chars: 11, truncated: false, note: '', at: '2026-10-05T02:00:00.000Z' })),
    makeFile: (bytes, name) => ({ name, size: bytes.length, arrayBuffer: async () => bytes }),
    ...over
  }
}

describe('enrichPolicyRecord：成功的路', () => {
  it('正文写进 content，来源写进 source，备注记下是"怎么"认出来的', async () => {
    const { store, rec } = makeStore()
    const r = await enrichPolicyRecord(store, rec, ITEM, { sourceName: '校教务处公告', deps: deps() })

    expect(r.ok).toBe(true)
    expect(rec.content).toContain('为做好评选工作')
    expect(r.chars).toBe(20)
    // 来源三样：站点名、我们抓的那个地址、"什么时候去抓过"
    expect(rec.source).toEqual({
      site: '校教务处公告',
      url: ITEM.url,
      fetchedAt: '2026-10-05T02:00:00.000Z'
    })
    // 认出来的方式是用户信不信这段文字的判据，必须写在备注里
    expect(rec.notes).toContain('正文 20 字')
    expect(rec.notes).toContain('页面自己标出的正文区')
    // 10c 那句出处还在（是接上，不是覆盖）
    expect(rec.notes).toContain('来自信息采集「校教务处公告」')
  })

  it('密度认出来的会如实说是"自动摘取"，不说成页面自己标的', async () => {
    const { store, rec } = makeStore()
    const d = deps({ extractArticle: vi.fn(() => ({ ok: true, kind: 'density', text: 'x'.repeat(120), chars: 120, attachments: [], truncated: false, reason: '', container: '' })) })
    await enrichPolicyRecord(store, rec, ITEM, { sourceName: '校教务处公告', deps: d })
    expect(rec.notes).toContain('按页面结构自动摘取')
    expect(rec.notes).not.toContain('页面自己标出的正文区')
  })

  it('附件下载 → 落盘 → 解析：file 与 parsed 都写进记录', async () => {
    const { store, rec } = makeStore()
    const d = deps({
      extractArticle: vi.fn(() => ({
        ok: true, kind: 'container', text: '正文', chars: 2, truncated: false, reason: '', container: '',
        attachments: [{ url: 'https://jwc.example.edu.cn/files/tz.pdf', name: '通知文件.pdf', ext: 'pdf', byHint: false }]
      }))
    })
    const r = await enrichPolicyRecord(store, rec, ITEM, { sourceName: '校教务处公告', deps: d })

    expect(d.fetchBinary).toHaveBeenCalledWith({ url: 'https://jwc.example.edu.cn/files/tz.pdf' })
    expect(d.addFile).toHaveBeenCalledTimes(1)
    expect(rec.file).toEqual({
      name: '通知文件.pdf', storedName: 'abc-通知文件.pdf', ext: 'pdf', size: 4,
      addedAt: '2026-10-05T02:00:00.000Z'
    })
    expect(rec.parsed.kind).toBe('pdf')
    expect(rec.parsed.chars).toBe(11)
    expect(r.attachment).toEqual({ name: '通知文件.pdf', chars: 11 })
    expect(rec.notes).toContain('已存，提取正文 11 字')
  })

  it('落盘名以主进程给的为准 —— 链接文字「点击下载」不能变成文件名', async () => {
    const { store, rec } = makeStore()
    const d = deps({
      extractArticle: vi.fn(() => ({
        ok: true, kind: 'container', text: '正文', chars: 2, truncated: false, reason: '', container: '',
        attachments: [{ url: 'https://jwc.example.edu.cn/download.jsp?id=9', name: '点击下载', ext: '', byHint: true }]
      })),
      fetchBinary: vi.fn(async () => ({ ok: true, bytes: new Uint8Array(4), filename: '关于评选的通知.docx' })),
      addFile: vi.fn(async (p) => ({ ok: true, name: p.name, storedName: 'x.docx', ext: 'docx', size: 4 })),
      parseDoc: vi.fn(async () => ({ ok: true, kind: 'docx', pages: [{ n: null, text: '正文一段' }], chars: 4, truncated: false }))
    })
    await enrichPolicyRecord(store, rec, ITEM, { sourceName: '校教务处公告', deps: d })
    expect(rec.file.name).toBe('关于评选的通知.docx')
    expect(rec.notes).not.toContain('点击下载')
  })

  /**
   * 正文只有一个位置：记录里 `parsed`（附件提的）优先，没有才用 `content`
   * （手打/粘贴/归档抓的）—— policy.js 的 policyPages 就是这个口径，
   * 编辑弹窗的占位符也照这个口径跟用户说过「导入文件时会自动提取，这里不必再贴一遍」。
   *
   * 所以两个都拿到时**不能都写**：写进去的那一份永远搜不到、也引不到，
   * 而备注里却说"正文抓到了" —— 又一条"界面看着成了、实际没人读"的路。
   */
  const bothDeps = (over = {}) => deps({
    extractArticle: vi.fn(() => ({
      ok: true, kind: 'container', text: '原文页上的正文。'.repeat(6), chars: 60, truncated: false, reason: '', container: '#vsb_content',
      attachments: [{ url: 'https://jwc.example.edu.cn/a.pdf', name: 'a.pdf', ext: 'pdf', byHint: false }]
    })),
    ...over
  })

  it('附件里提出了正文 → 原文页那一份不另存，并把这件事说出来', async () => {
    const { store, rec } = makeStore()
    const r = await enrichPolicyRecord(store, rec, ITEM, { sourceName: '校教务处公告', deps: bothDeps() })
    expect(rec.content).toBe('')            // 没有第二份正文
    expect(rec.parsed.chars).toBe(11)       // 记录里的正文是附件那一份（默认假解析器给 11 字）
    expect(r.chars).toBe(0)                 // 提示条不把"没存的那份"报成正文
    expect(rec.notes).toContain('原文页上的正文 60 字没有另存')
    expect(rec.notes).toContain('附件里已提出 11 字')
  })

  it('附件提不出正文（扫描件）→ 原文页那份照旧落盘，值就在这儿', async () => {
    const { store, rec } = makeStore()
    const r = await enrichPolicyRecord(store, rec, ITEM, {
      sourceName: '校教务处公告',
      deps: bothDeps({ parseDoc: vi.fn(async () => ({ ok: true, kind: 'pdf', pages: [], chars: 0, truncated: false, note: '多半是扫描件' })) })
    })
    expect(rec.content).toContain('原文页上的正文')
    expect(rec.parsed.chars).toBe(0)
    expect(r.chars).toBe(60)
    expect(rec.notes).toContain('正文 60 字')
    expect(rec.notes).not.toContain('没有另存')
  })
})

describe('enrichPolicyRecord：每条失败都要说得出话', () => {
  it('原文页抓不到：记录照旧在，备注写清为什么（并保留来源）', async () => {
    const { store, rec } = makeStore()
    const d = deps({ fetchPage: vi.fn(async () => ({ ok: false, kind: 'http', status: 404, error: '对方返回 404（不是 200）' })) })
    const r = await enrichPolicyRecord(store, rec, ITEM, { sourceName: '校教务处公告', deps: d })

    expect(r.ok).toBe(false)
    expect(rec.content).toBe('')
    expect(rec.notes).toContain('正文没抓到（对方返回 404（不是 200））')
    // 抓不到也记来源：下次想重试，得先知道去哪儿取
    expect(rec.source.url).toBe(ITEM.url)
    expect(r.failed).toHaveLength(1)
  })

  it('正文认不出来：不写 content，也不写半页导航进去', async () => {
    const { store, rec } = makeStore()
    const d = deps({ extractArticle: vi.fn(() => ({ ok: false, kind: 'none', text: '', chars: 0, attachments: [], truncated: false, reason: '原文页的文字几乎全是链接（看着像列表或导航页），认不出哪一块是正文' })) })
    await enrichPolicyRecord(store, rec, ITEM, { sourceName: '校教务处公告', deps: d })
    expect(rec.content).toBe('')
    expect(rec.notes).toContain('正文认不出来')
    expect(rec.notes).toContain('认不出哪一块是正文')
  })

  it('附件下载失败 / 存不进库 / 提不出正文 —— 三种分开说，且都不影响记录', async () => {
    const withAttach = {
      attachments: [{ url: 'https://jwc.example.edu.cn/a.pdf', name: 'a.pdf', ext: 'pdf', byHint: false }]
    }
    const mk = (over) => deps({
      extractArticle: vi.fn(() => ({ ok: true, kind: 'container', text: '正文', chars: 2, truncated: false, reason: '', container: '', ...withAttach })),
      ...over
    })

    // ① 下载失败
    let { store, rec } = makeStore()
    await enrichPolicyRecord(store, rec, ITEM, { deps: mk({ fetchBinary: vi.fn(async () => ({ ok: false, kind: 'too-large', error: '这个附件超过 64MB，没有下载' })) }) })
    expect(rec.file).toBeUndefined()
    expect(rec.notes).toContain('附件没下载下来（这个附件超过 64MB，没有下载）')

    // ② 白名单拒了（.exe 之类）—— 主进程**真**的拒法是 `invoke` 直接 reject，
    //    不是回一个 {ok:false}（见下面 ④）。它抛出来的壳要剥掉再说给用户听。
    ;({ store, rec } = makeStore())
    await enrichPolicyRecord(store, rec, ITEM, { deps: mk({ addFile: vi.fn(async () => ({ ok: false, error: '不支持的文件类型：.exe' })) }) })
    expect(rec.file).toBeUndefined()
    expect(rec.notes).toContain('附件没能存进政策库（不支持的文件类型：.exe）')

    // ④ 主进程抛异常（这才是真实契约：recordFilesIpc 的 addFile 是 `throw`，
    //    preload 没有兜，ipcRenderer.invoke 于是把整个补全面炸掉）。
    //    没接住它的症状：附件失败的原因看不见，而且连「已归档」都看不见 ——
    //    记录其实已经进库了，用户却以为这一下什么都没发生。
    ;({ store, rec } = makeStore())
    const r4 = await enrichPolicyRecord(store, rec, ITEM, {
      deps: mk({
        addFile: vi.fn(async () => {
          throw new Error("Error invoking remote method 'policy:addFile': Error: 不支持的文件类型：.htm")
        })
      })
    })
    expect(rec.file).toBeUndefined()
    expect(rec.parsed).toBeUndefined()
    // 剥掉 Electron 那层壳，只剩主进程写的那半句
    expect(rec.notes).toContain('附件没能存进政策库（不支持的文件类型：.htm）')
    expect(rec.notes).not.toContain('Error invoking remote method')
    // 抛出去的那一步不该把后面的 ③ 也带走：正文照旧落盘
    expect(rec.content).toBe('正文')
    expect(r4.chars).toBe(2)
    expect(r4.failed).toEqual(['附件没能存进政策库（不支持的文件类型：.htm）'])

    // ③ 存下来了但一个字都没提出来（扫描件）—— 这是**成功的一半**，不是失败
    ;({ store, rec } = makeStore())
    const r = await enrichPolicyRecord(store, rec, ITEM, {
      deps: mk({ parseDoc: vi.fn(async () => ({ ok: true, kind: 'pdf', pages: [], chars: 0, truncated: false, note: '这份 PDF 里没有可复制的文字（多半是扫描件）' })) })
    })
    expect(rec.file).toBeTruthy()
    expect(rec.parsed).toBeTruthy() // 解析过就是解析过 —— 与"从没解析过"必须分得开
    expect(rec.parsed.chars).toBe(0)
    expect(rec.notes).toContain('已存，但提不出正文')
    expect(r.attachment.chars).toBe(0)
  })

  it('解析器抛异常时记录仍完好（不让一次解析把整条记录毁掉）', async () => {
    const { store, rec } = makeStore()
    const d = deps({
      extractArticle: vi.fn(() => ({ ok: true, kind: 'container', text: '正文', chars: 2, truncated: false, reason: '', container: '', attachments: [{ url: 'https://x/a.pdf', name: 'a.pdf', ext: 'pdf', byHint: false }] })),
      parseDoc: vi.fn(async () => { throw new Error('worker 挂了') })
    })
    const r = await enrichPolicyRecord(store, rec, ITEM, { deps: d })
    expect(rec.file).toBeTruthy()
    expect(rec.parsed).toBeUndefined() // parsedFromResult 遇到失败返回 null，不编一份会被清掉的记录
    expect(rec.notes).toContain('worker 挂了')
    expect(r.ok).toBe(true) // 正文拿到了，这次补全算成功了一半以上
  })

  it('没有原文链接的条目：明说取不到，而不是安静地什么都不做', async () => {
    const { store, rec } = makeStore()
    const d = deps()
    const r = await enrichPolicyRecord(store, rec, { ...ITEM, url: '' }, { sourceName: '校教务处公告', deps: d })
    expect(d.fetchPage).not.toHaveBeenCalled()
    expect(rec.notes).toContain('没有原文链接')
    expect(r.failed[0]).toContain('没有原文链接')
  })

  it('附件都不是能提取正文的类型时，把类型列出来（用户能据此自己去看）', async () => {
    const { store, rec } = makeStore()
    const d = deps({
      extractArticle: vi.fn(() => ({
        ok: true, kind: 'container', text: '正文', chars: 2, truncated: false, reason: '', container: '',
        attachments: [
          { url: 'https://x/a.zip', name: 'a.zip', ext: 'zip', byHint: false },
          { url: 'https://x/b.xlsx', name: 'b.xlsx', ext: 'xlsx', byHint: false }
        ]
      }))
    })
    await enrichPolicyRecord(store, rec, ITEM, { deps: d })
    expect(d.fetchBinary).not.toHaveBeenCalled()
    expect(rec.notes).toContain('另外挂了 2 个附件')
    expect(rec.notes).toContain('.zip')
    expect(rec.notes).toContain('.xlsx')
  })
})

describe('enrichPolicyRecord：写进去的东西与副作用', () => {
  it('改了 policy 就标脏，且标脏紧挨着改动（丢改动那条老路）', async () => {
    const { store, rec } = makeStore()
    await enrichPolicyRecord(store, rec, ITEM, { sourceName: '校教务处公告', deps: deps() })
    expect(store.dirty).toEqual(['policy'])
  })

  it('补抓成功与否都写操作日志 —— 用户过两周要能问出"这条怎么突然有正文了"', async () => {
    const { store, rec } = makeStore()
    await enrichPolicyRecord(store, rec, ITEM, { sourceName: '校教务处公告', deps: deps() })
    expect(store.logs).toHaveLength(1)
    expect(store.logs[0].action).toBe('编辑')
    expect(store.logs[0].detail).toBe('关于评选优秀学生干部的通知（归档时自动补抓正文与附件）')
  })

  it('备注是**接在** 10c 那句后面，不是把它顶掉（且只有一个分隔符）', async () => {
    const { store, rec } = makeStore()
    await enrichPolicyRecord(store, rec, ITEM, { sourceName: '校教务处公告', deps: deps() })
    expect(rec.notes).toContain('来自信息采集「校教务处公告」，2026-10-05 归档')
    expect(rec.notes).toContain('；正文 20 字')
    // 10c 那句自己带句号；接上去时不许留下「。；」这种双标点
    expect(rec.notes).not.toContain('。；')
  })

  it('备注没有句尾分号时也不会多出一个空句（重复调用/别处写法的兜底）', async () => {
    const { store, rec } = makeStore({ notes: '手输的备注' })
    await enrichPolicyRecord(store, rec, ITEM, { deps: deps() })
    expect(rec.notes).toBe('手输的备注；正文 20 字（页面自己标出的正文区）')
  })

  it('store 或记录缺失时返回空结果，不抛', async () => {
    expect((await enrichPolicyRecord(null, null, ITEM)).ok).toBe(false)
  })
})

describe('enrichSummary：提示条那一句', () => {
  it('有正文、有附件就说两样', () => {
    expect(enrichSummary({ chars: 1200, attachment: { name: 'a.pdf', chars: 800 }, failed: [] }))
      .toBe('；正文 1200 字，附件《a.pdf》已存（提取 800 字）')
  })

  it('提不出正文的附件也如实说（别让人以为附件里没东西）', () => {
    expect(enrichSummary({ chars: 0, attachment: { name: 'a.pdf', chars: 0 }, failed: [] }))
      .toBe('；附件《a.pdf》已存（提不出正文）')
  })

  it('什么都没拿到就说第一条失败原因 —— 不能只说"已归档"', () => {
    expect(enrichSummary({ chars: 0, attachment: null, failed: ['正文没抓到（对方返回 404（不是 200））'] }))
      .toBe('；正文没抓到（对方返回 404（不是 200））')
  })

  it('空结果返回空串（拼在提示条后面不该出现一个孤零零的分号）', () => {
    expect(enrichSummary(null)).toBe('')
    expect(enrichSummary({ chars: 0, attachment: null, failed: [] })).toBe('')
  })
})
