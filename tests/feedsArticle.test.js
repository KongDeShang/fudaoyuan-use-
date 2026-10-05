import { describe, it, expect } from 'vitest'
import {
  elementText, findAttachments, planAttachment,
  MIN_ARTICLE_CHARS, MAX_LINK_RATIO, ATTACHMENT_EXT, ARTICLE_CONTAINERS, extractArticle
} from '../src/renderer/src/utils/feeds/article.js'

/**
 * 「从原文页里认正文、找附件」里**能离线测的那些**（批次八 · 10d）。
 *
 * ── extractArticle 的三种判据为什么不在这里 ──────────────────────────
 * 它要真的 `DOMParser`，而 vitest 的 environment 是 `node`（vite.config.mjs），
 * 仓库里也没有 jsdom —— 与 tests/feedsExtract.test.js 记的是同一件事。所以
 * 「容器 / 密度 / 认不出来」这三条路是由真应用里的探针（.tmp-probe/probe-8d.cjs）
 * 拿真页面跑的，那里是 Chromium 的 DOMParser。
 *
 * 留在这里的部分**不靠 DOMParser**：`elementText`、`findAttachments` 只用到
 * nodeType / tagName / childNodes / getAttribute 这几样，所以下面自己搭一棵
 * 极小的假节点树就够了 —— 而它们恰好是最容易"判错了却不报错"的两处：
 * 断行断错了，条款切分（policy.js 的 splitClauses 按行切）会整份通知糊成一段，
 * 检索照样能命中几个词，用户看不出这份"正文"已经不是原文的形状了；
 * 附件认错了，一句"原文页另外挂了 2 个附件"就成了废话，或者更糟 ——
 * 把一张页面配图当通知文件下下来、解析、塞进政策库。
 */

/** 极小的假节点：够 elementText / findAttachments 用就行 */
const t = (v) => ({ nodeType: 3, nodeValue: v })
const el = (tag, ...kids) => ({ nodeType: 1, tagName: String(tag).toUpperCase(), childNodes: kids })
/** 假的 `<a href>`：findAttachments 只读这两样 */
const a = (href, ...kids) => ({ ...el('a', ...kids), getAttribute: () => href })

const BASE = 'https://jwc.example.edu.cn/info/1024/1001.htm'

describe('elementText：断行断了，条款才切得开', () => {
  it('块级标签之间断段（\\n\\n），不是把整篇挤成一行', () => {
    // 块级之间只断一个 \n 的话，policy.js 的 splitParagraphs 会把两条并成一段，
    // 于是「第三条」会跑到上一段的尾巴上 —— 而 AI 引的条号是**原文里那几个字**
    expect(elementText(el('div', el('p', t('第一条 申报条件。')), el('p', t('第二条 评审程序。')))))
      .toBe('\n\n第一条 申报条件。\n\n\n\n第二条 评审程序。\n\n')
  })

  it('<br> 只断行不断段 —— 页面上它就是一行换一行', () => {
    expect(elementText(el('div', t('第一行'), el('br'), t('第二行')))).toBe('第一行\n第二行')
  })

  it('script / style / nav / footer / aside 里的字不算正文', () => {
    expect(elementText(el('div',
      el('script', t('var x = "教务处"')),
      el('style', t('.a{color:red}')),
      el('nav', t('首页 通知公告 联系我们')),
      el('footer', t('版权所有')),
      el('aside', t('相关链接')),
      t('第一条 真正文')
    ))).toBe('第一条 真正文')
  })

  it('header 留着 —— 它既可能是页头，也可能是文章自己的标题区', () => {
    // 删错的代价是把标题丢掉，留着最多多一点噪音：两害相权，留着（见 article.js）
    expect(elementText(el('div', el('header', t('关于评选优秀学生干部的通知'))))).toContain('关于评选优秀学生干部的通知')
  })

  it('别的东西（注释、注释节点、空值）一律不进正文', () => {
    expect(elementText(el('div', { nodeType: 8, nodeValue: '<!-- 注释 -->' }, t('正文')))).toBe('正文')
    expect(elementText(null)).toBe('')
    expect(elementText(el('div'))).toBe('')
  })

  it('文本节点直接读，非元素的怪节点丢掉', () => {
    expect(elementText(t('一段话'))).toBe('一段话')
    expect(elementText(el('span', t('内联不断行'), el('span', t('接着'))))).toBe('内联不断行接着')
  })
})

describe('findAttachments：哪些链接算"通知文件"', () => {
  const doc = (links) => ({ querySelectorAll: (sel) => (sel === 'a[href]' ? links : []) })

  it('扩展名在名单里的直接收，相对地址归一成绝对地址', () => {
    const out = findAttachments(doc([a('/_upload/tz.pdf', t('评选办法.pdf'))]), BASE)
    expect(out).toEqual([{
      url: 'https://jwc.example.edu.cn/_upload/tz.pdf',
      name: '评选办法.pdf', ext: 'pdf', byHint: false
    }])
  })

  it('地址是页面壳子、但链接文字像附件的也收（学校网站最常见的挂法）', () => {
    // .../download.jsp?id=12345 这类地址的**真名只在响应头里**；
    // 不收这一类的话，最常见的那些附件反而一个都下不到
    const out = findAttachments(doc([a('/system/_content/download.jsp?id=12345', t('点击下载'))]), BASE)
    expect(out).toHaveLength(1)
    // ext 是 jsp（不是空）—— 认出它靠的是 byHint，不是扩展名
    expect(out[0]).toMatchObject({ url: 'https://jwc.example.edu.cn/system/_content/download.jsp?id=12345', name: '点击下载', ext: 'jsp', byHint: true })
  })

  it('地址干脆没有扩展名、文字像附件的同样收', () => {
    const out = findAttachments(doc([a('/download/9', t('通知文件'))]), BASE)
    expect(out[0]).toMatchObject({ url: 'https://jwc.example.edu.cn/download/9', ext: '', byHint: true })
  })

  it('查询串里的 .pdf 不算扩展名（那是参数，不是文件）', () => {
    const out = findAttachments(doc([a('/download?file=notice.pdf', t('通知文件'))]), BASE)
    expect(out[0].ext).toBe('')       // pathOf 只看 pathname
    expect(out[0].byHint).toBe(true)
  })

  /**
   * 这一条是上面那段 PAGE_EXT 注释钉的行为：**收错了兜得住，漏掉了没声音**。
   *
   * 一个通向详情页的链接，文字写着「附件」，会被收进来 —— 它会下载一次、
   * 被主进程的白名单拒掉，然后备注里写一句「附件没能存进政策库（不支持的文件
   * 类型：.htm）」。用户看得见。反过来，把 download.jsp 那一类漏掉，
   * 表现是"最常见的附件一个都下不到"，而且**什么都不说**。
   */
  it('文字像附件的详情页链接也会收（代价写在注释里：由主进程白名单兜底）', () => {
    const out = findAttachments(doc([a('/info/1024/1002.htm', t('附件：评选办法'))]), BASE)
    expect(out).toHaveLength(1)
    expect(out[0].byHint).toBe(true)
  })

  it('页面配图不算附件 —— 收进来只会让"还有 N 个附件"变成一句废话', () => {
    // 图片/音视频的扩展名不在 PAGE_EXT 里：链接文字里有个「下载」字也不收它
    // （否则"附件"那一栏会被一张按钮图占掉，而记录上只有一个附件位）
    expect(findAttachments(doc([a('/img/banner.png', t(''), ), a('/img/logo.svg', t('校徽'))]), BASE)).toEqual([])
    expect(findAttachments(doc([a('/img/download_btn.png', t('附件下载'))]), BASE)).toEqual([])
    expect(findAttachments(doc([a('/media/intro.mp4', t('点击下载'))]), BASE)).toEqual([])
  })

  it('既没扩展名、文字也不像附件的链接不收（普通正文里的链接）', () => {
    expect(findAttachments(doc([a('/info/1024/1002.htm', t('下一条通知'))]), BASE)).toEqual([])
  })

  it('同一个地址出现两次只算一个（页面上"附件"和"下载"常常是同一个文件）', () => {
    const out = findAttachments(doc([a('/f/tz.pdf', t('通知文件')), a('/f/tz.pdf', t('下载')), a('/f/tz.docx', t('附件2'))]), BASE)
    expect(out.map((x) => x.url)).toEqual([
      'https://jwc.example.edu.cn/f/tz.pdf',
      'https://jwc.example.edu.cn/f/tz.docx'
    ])
  })

  it('链接文字是空的就退回路径当名字（不能给一个没有名字的附件）', () => {
    const out = findAttachments(doc([a('/f/tz.pdf', t('   '))]), BASE)
    expect(out[0].name).toBe('/f/tz.pdf')
  })

  it('锚点、javascript: 之类走不到的地方不收', () => {
    expect(findAttachments(doc([a('#top', t('附件下载')), a('javascript:void(0)', t('附件下载'))]), BASE)).toEqual([])
  })

  it('doc 不接受没有 querySelectorAll 的东西，不抛', () => {
    expect(findAttachments(null, BASE)).toEqual([])
    expect(findAttachments({}, BASE)).toEqual([])
  })
})

describe('planAttachment：只挑一个，挑不出来要说得出理由', () => {
  const pdf = { url: 'https://x/a.pdf', name: 'a.pdf', ext: 'pdf', byHint: false }
  const docx = { url: 'https://x/b.docx', name: 'b.docx', ext: 'docx', byHint: false }

  it('优先扩展名可解析的那一类（下载它是为了拿正文）', () => {
    expect(planAttachment([{ url: 'https://x/c.zip', name: 'c.zip', ext: 'zip', byHint: false }, docx]).pick).toBe(docx)
  })

  it('有可解析扩展名时不受"排在前面的无扩展名附件"影响', () => {
    const hinted = { url: 'https://x/d.jsp', name: '点击下载', ext: '', byHint: true }
    expect(planAttachment([hinted, pdf]).pick).toBe(pdf)
  })

  it('一个可解析的都没有时，退回"文字像附件"的那个，把真名交给主进程的响应头', () => {
    const hinted = { url: 'https://x/d.jsp', name: '点击下载', ext: '', byHint: true }
    const r = planAttachment([{ url: 'https://x/c.zip', name: 'c.zip', ext: 'zip', byHint: false }, hinted])
    expect(r.pick).toBe(hinted)
    expect(r.reason).toBe('')
  })

  it('都不合适时不给 pick，给一句列出类型的话（用户能据此自己去点）', () => {
    const r = planAttachment([
      { url: 'https://x/a.zip', name: 'a.zip', ext: 'zip', byHint: false },
      { url: 'https://x/b.xlsx', name: 'b.xlsx', ext: 'xlsx', byHint: false }
    ])
    expect(r.pick).toBeNull()
    expect(r.others).toBe(2)
    expect(r.reason).toContain('另外挂了 2 个附件')
    expect(r.reason).toContain('.zip')
    expect(r.reason).toContain('.xlsx')
    expect(r.reason).toContain('都不是能提取正文的类型')
  })

  it('没有扩展名的也照样列出来（说成"无扩展名"，不编一个类型）', () => {
    const r = planAttachment([{ url: 'https://x/w', name: 'w', ext: '', byHint: false }])
    expect(r.reason).toContain('无扩展名')
  })

  it('一个附件都没有时既不挑也不说话（这不是失败，是这页没挂附件）', () => {
    expect(planAttachment([])).toEqual({ pick: null, reason: '', others: 0 })
    expect(planAttachment(null)).toEqual({ pick: null, reason: '', others: 0 })
  })
})

describe('extractArticle：解不开的页面与空页面（这两条路不碰 DOM）', () => {
  it('抓回来一张空页面 → 如实说，而不是给一个空正文', () => {
    // 这一条在 DOMParser 之前就返回了，所以能在这里测；
    // 容器/密度/认不出来那三条要 Chromium 的真解析器，见文件头
    const r = extractArticle('', BASE)
    expect(r).toMatchObject({ ok: false, kind: 'none', text: '', chars: 0 })
    expect(r.reason).toBe('抓回来的是一张空页面')
    expect(extractArticle('   \n  ', BASE).ok).toBe(false)
    expect(extractArticle(null, BASE).ok).toBe(false)
  })

  it('这两条路连文档都没解出来，所以没找过附件 —— attachments 空', () => {
    const r = extractArticle('', BASE)
    expect(r.attachments).toEqual([])
    expect(r.truncated).toBe(false)
  })

  /**
   * 第三条路（解出来了、只是正文认不出来）**是例外**：找到的附件照旧带出去。
   *
   * 正文认不出来，和"这份文件没有附件"是两件事。改版过的通知页很常见 —— 正文块
   * 换了类名我们认不出，而通知文件的 PDF 就挂在页面里。丢掉它，用户拿到的是一条
   * 既没有正文、也没有附件的记录，备注里只写着"认不出来"，而那个文件明明已经
   * 被我们找到了。找到的东西不许悄悄不见。
   *
   * 这一条要真的 DOMParser，只能由探针量（probe-8d 的 1002 就是这一形态：
   * 整页都是链接 + 挂着一个 .zip）。这里钉的是它读得出来的那一半契约：
   * `ok:false` **不等于**"什么都没找到"，调用方不能拿 ok 去推断 attachments。
   */
  it('契约：ok:false 不代表 attachments 一定空（认不出正文那一条要保住附件）', () => {
    const r = extractArticle('', BASE)
    expect(r.ok).toBe(false)
    expect(Array.isArray(r.attachments)).toBe(true)
  })
})

describe('判据本身：这些数字与名单不能悄悄漂', () => {
  it('正文门槛是 80 字这个量级 —— 它拦的是"只有一行标题"的壳子', () => {
    expect(MIN_ARTICLE_CHARS).toBe(80)
  })

  it('链接占比上限在 (0,1) 里 —— 1 就等于不拦，0 就等于只收纯文字', () => {
    expect(MAX_LINK_RATIO).toBeGreaterThan(0)
    expect(MAX_LINK_RATIO).toBeLessThan(1)
  })

  it('附件名单里**没有图片/音视频**类型：一张配图不是通知文件', () => {
    for (const bad of ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'mp4', 'mp3', 'exe', 'html']) {
      expect(ATTACHMENT_EXT).not.toContain(bad)
    }
  })

  it('附件名单一律小写、无点号 —— 匹配的是 extOf() 出来的那个形状', () => {
    for (const e of ATTACHMENT_EXT) expect(e).toMatch(/^[a-z0-9]+$/)
  })

  it('可解析的那几种（pdf/docx/txt/md）在附件名单里 —— 否则永远选不出优先项', () => {
    // planAttachment 的第一条判据是 PARSEABLE_EXT ∩ ATTACHMENT_EXT，
    // 两边一旦对不上，那个分支就永远命中不了（而且不会有任何报错）
    for (const e of ['pdf', 'docx', 'txt', 'md']) expect(ATTACHMENT_EXT).toContain(e)
  })

  it('容器表是排除式而不是白名单的性质：元素选择器一律以 # 或 . 或标签名开头', () => {
    for (const sel of ARTICLE_CONTAINERS) expect(sel).toMatch(/^(#|\.|[a-z])/)
  })
})
