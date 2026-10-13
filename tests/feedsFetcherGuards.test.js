import { describe, it, expect } from 'vitest'
import zlib from 'zlib'
import { EventEmitter } from 'events'
import {
  fetchPage, fetchBinary, hostBlockReason, uncompress, readBody,
  UNCOMPRESS_MAX_HTML, UNCOMPRESS_MAX_BINARY, MAX_BINARY_BYTES
} from '../src/main/feeds/fetcher.js'

/**
 * 采集通道的三道闸门（审查 C3）。
 *
 * 三条的共同点是**它们的失效都不会报错**：
 *   · 没有主机闸门 —— 302 的地点是对方给的，于是一个被篡改的源可以把这条通道
 *     指向本机上的任意端口（本机跑着什么我们并不知道）；
 *   · 解压没有输出上限 —— 4MB 的 gzip 能解出几个 GB，主进程内存跟着走；
 *   · 断流被当成功 —— 半截页面照样解析，结果是 0 条，界面上与"今天没更新"
 *     长得一模一样。
 * 前两条是"能不能被滥用"，第三条是这个项目最当回事的那种塌陷：**坏了不许变成没有**。
 */

const HTML = '<html><head><title>公告</title></head><body><ul class="news-list"><li>一</li></ul></body></html>'

/** 假 request：按 URL 依次吐准备好的响应，并记下**所有**真被请求过的地址 */
function fakeRequest(pages) {
  const calls = []
  const fn = async (url) => {
    calls.push(url)
    const r = pages[url] ?? pages['*']
    if (!r) throw Object.assign(new Error('单测没有为这个地址准备响应：' + url), { code: 'ENOTFOUND' })
    return {
      status: r.status ?? 200,
      headers: r.headers || {},
      bytes: r.bytes ?? Buffer.from(r.html || '', 'utf-8'),
      truncated: !!r.truncated,
      aborted: !!r.aborted,
      abortReason: r.abortReason
    }
  }
  fn.calls = calls
  return fn
}

// ─────────────────────────── ① 主机闸门（SSRF）───────────────────────────

describe('C3① 本机地址一律不抓', () => {
  const LOCAL = [
    'http://127.0.0.1:9200/_search',
    'http://127.0.0.1/',
    'http://127.1/x',              // URL 规范化成 127.0.0.1
    'http://localhost:15721/v1',
    'http://LocalHost./x',         // 末尾的点 + 大小写
    'http://0.0.0.0:8080/x',
    'http://169.254.169.254/latest/meta-data/', // 云主机元数据
    'http://[::1]:8080/x',
    'http://[::ffff:127.0.0.1]/x', // IPv4-mapped，URL 会规范化成 ::ffff:7f00:1
    'http://localhost.evil.example/' // 名字里带 localhost 的**不算**，见下一条用例
  ]

  it('loopback / 未指定地址 / 链路本地 / IPv4-mapped 全部被主机闸门拒掉', () => {
    for (const url of LOCAL.slice(0, -1)) {
      expect(hostBlockReason(url), url).not.toBe('')
    }
  })

  it('一律**在发请求之前**拒掉 —— 闸门不能是"连上了再说不该连"', async () => {
    for (const url of LOCAL.slice(0, -1)) {
      const request = fakeRequest({ '*': { html: HTML } })
      const r = await fetchPage(url, { request })
      expect(r.ok, url).toBe(false)
      expect(r.kind, url).toBe('host')
      expect(request.calls, url).toEqual([])
    }
  })

  it('拒绝理由是给人看的一句话，说清了"该填什么"', () => {
    const msg = hostBlockReason('http://127.0.0.1:8080/x')
    expect(msg).toContain('本机')
    expect(msg).toMatch(/学校网站/)
    expect(hostBlockReason('http://169.254.169.254/')).toContain('链路本地')
  })

  it('名字里带 localhost 的公网域名不受影响（evil-localhost.example 是别人的域名）', () => {
    expect(hostBlockReason('http://evil-localhost.example/x')).toBe('')
  })

  it('**内网段放行**：校内通知常常就挂在 10./192.168. 上，拦掉就是把能用的源改死', async () => {
    for (const url of [
      'http://10.1.2.3/jw/notices',
      'http://192.168.1.10/list',
      'http://172.16.0.5:8080/x'
    ]) {
      expect(hostBlockReason(url), url).toBe('')
      const request = fakeRequest({ '*': { html: HTML } })
      const r = await fetchPage(url, { request })
      expect(r.ok, url).toBe(true)
    }
  })

  it('跳转也要复核 —— 对方给的 location 指向本机时，第二跳不发出去', async () => {
    const request = fakeRequest({
      'https://a.example/jump': { status: 302, headers: { location: 'http://127.0.0.1:9200/_search' } }
    })
    const r = await fetchPage('https://a.example/jump', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('host')
    // 只对第一个地址发过一次请求：闸门在连接之前
    expect(request.calls).toEqual(['https://a.example/jump'])
  })

  it('附件通道走的是同一段复核（附件地址是对方页面上写的，更容易被塞）', async () => {
    const request = fakeRequest({ '*': { bytes: Buffer.from('%PDF') } })
    const r = await fetchBinary('http://127.0.0.1:9200/secret.pdf', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('host')
    expect(request.calls).toEqual([])
  })
})

// ─────────────────────────── ② 解压上限 ───────────────────────────

describe('C3② 解压后的体积有闸门（压缩炸弹）', () => {
  /** 高度重复的内容：压缩比极高，解压后按 maxBytes 的倍数撑开 */
  const bomb = (size) => zlib.gzipSync(Buffer.alloc(size, 0x41))

  it('uncompress 超限时**明说超限**，不是把压缩字节当成内容交出去', () => {
    const small = bomb(64 * 1024)
    const r = uncompress(small, { 'content-encoding': 'gzip' }, 1024)
    expect(r.tooLarge).toBe(true)
    expect(r.bytes).toBe(null)
  })

  it('上限之内照常解压（闸门不能误伤正常页面）', () => {
    const gz = zlib.gzipSync(Buffer.from(HTML, 'utf-8'))
    const r = uncompress(gz, { 'content-encoding': 'gzip' }, UNCOMPRESS_MAX_HTML)
    expect(r.tooLarge).toBeFalsy()
    expect(r.bytes.toString('utf-8')).toBe(HTML)
  })

  it('解压失败（这不是 gzip）仍按老规矩退回原始字节 —— 归因更准', () => {
    const r = uncompress(Buffer.from('not really gzip'), { 'content-encoding': 'gzip' }, 1024)
    expect(r.tooLarge).toBeFalsy()
    expect(r.bytes.toString('utf-8')).toBe('not really gzip')
  })

  it('端到端：解压后超过上限的页面是一次**说得出的失败**，不是一页乱码', async () => {
    const gz = bomb(UNCOMPRESS_MAX_HTML + 1024)
    const request = fakeRequest({ 'https://a.example/bomb': { bytes: gz, headers: { 'content-encoding': 'gzip' } } })
    const r = await fetchPage('https://a.example/bomb', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('too-large')
    expect(r.error).toMatch(/解压后超过/)
  })

  it('deflate 与 brotli 走的是同一道闸门（不是只给 gzip 装了上限）', () => {
    for (const [enc, pack] of [
      ['deflate', (b) => zlib.deflateSync(b)],
      ['br', (b) => zlib.brotliCompressSync(b)]
    ]) {
      const r = uncompress(pack(Buffer.alloc(64 * 1024, 0x41)), { 'content-encoding': enc }, 1024)
      expect(r.tooLarge, enc).toBe(true)
      expect(r.bytes, enc).toBe(null)
    }
  })

  it('端到端：附件解压后超过 64MB 按 too-large 拒掉，并把这个数说出来', async () => {
    // 真造一份展开后超过 64MB 的炸弹（65MB 的重复内容压出来只有几十 KB）
    const request = fakeRequest({
      'https://a.example/big.pdf': {
        bytes: bomb(MAX_BINARY_BYTES + 1024),
        headers: { 'content-encoding': 'gzip', 'content-type': 'application/pdf' }
      }
    })
    const r = await fetchBinary('https://a.example/big.pdf', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('too-large')
    // 用户能做的下一步（自己去原文页下载）只有在他知道"多大算大"时才成立
    expect(r.error).toContain(String(Math.round(UNCOMPRESS_MAX_BINARY / 1024 / 1024)))
  })
})

// ─────────────────────────── ③ 断流 ───────────────────────────

/** 只喂事件、不真连网：readBody 吃的是一个 EventEmitter 形状的响应 */
class FakeRes extends EventEmitter {
  constructor(headers = {}) {
    super()
    this.headers = headers
    this.destroyed = false
  }

  destroy() { this.destroyed = true }
}

describe('C3③ readBody：truncated（我们自己到量）与 aborted（对方断了）必须分开', () => {
  it('响应流出错 → aborted=true 且带上原因', async () => {
    const res = new FakeRes()
    const p = readBody(res, 1024)
    res.emit('data', Buffer.from('前半个页面'))
    res.emit('error', Object.assign(new Error('ECONNRESET'), { code: 'ECONNRESET' }))
    const r = await p
    expect(r.aborted).toBe(true)
    expect(r.truncated).toBe(false)
    expect(r.abortReason).toContain('ECONNRESET')
    expect(r.bytes.toString('utf-8')).toBe('前半个页面')
  })

  it('声明了 Content-Length 却提前 end → 同样算断流（这是最像"正常短页面"的一种）', async () => {
    const res = new FakeRes({ 'content-length': '1000' })
    const p = readBody(res, 10 * 1024)
    res.emit('data', Buffer.from('abc'))
    res.emit('end')
    const r = await p
    expect(r.aborted).toBe(true)
    expect(r.abortReason).toContain('3 字节')
    expect(r.abortReason).toContain('1000')
  })

  it('Content-Length 对得上就是正常读完', async () => {
    const res = new FakeRes({ 'content-length': '3' })
    const p = readBody(res, 1024)
    res.emit('data', Buffer.from('abc'))
    res.emit('end')
    const r = await p
    expect(r.aborted).toBeFalsy()
    expect(r.truncated).toBe(false)
  })

  it('到量时是我们自己断开，之后的 error 不许把它改写成断流', async () => {
    const res = new FakeRes()
    const p = readBody(res, 3)
    res.emit('data', Buffer.from('abcdef'))
    res.emit('error', new Error('我们 destroy 引发的'))   // destroy() 的真实副作用
    const r = await p
    expect(r.truncated).toBe(true)
    expect(r.aborted).toBeFalsy()
    expect(r.bytes.toString('utf-8')).toBe('abc')
  })

  it('aborted 事件（老语义）也认', async () => {
    const res = new FakeRes()
    const p = readBody(res, 1024)
    res.emit('aborted')
    expect((await p).aborted).toBe(true)
  })

  /**
   * 审计 L8：**恰好等于上限**的响应不算截断。
   *
   * 原判据是 `size >= maxBytes`，于是正好 4MB 的页面会被报成"超过 4MB，只读了
   * 前半截" —— 用户白得一句告警，而这类"边界正好命中"的响应在对方按固定大小
   * 切片返回时次次都会出现。正确语义：只有**还会更多**才算截断。
   */
  it('恰好等于上限 → **不是**截断（内容完整读完了）', async () => {
    const res = new FakeRes({ 'content-length': '1000' })
    const p = readBody(res, 1000)
    res.emit('data', Buffer.alloc(400, 0x41))
    res.emit('data', Buffer.alloc(600, 0x42))
    res.emit('end')
    const r = await p
    expect(r.bytes.length).toBe(1000)
    expect(r.truncated, '正好到量不该被报成截断').toBe(false)
    expect(r.aborted).toBeFalsy()
  })

  it('超过上限一个字节 → 才是截断，且字节数正好切在上限', async () => {
    const res = new FakeRes()
    const p = readBody(res, 1000)
    res.emit('data', Buffer.alloc(400, 0x41))
    res.emit('data', Buffer.alloc(601, 0x42))   // 这一块会越界
    const r = await p
    expect(r.truncated).toBe(true)
    expect(r.bytes.length).toBe(1000)
    expect(res.destroyed).toBe(true)
  })

  it('先到量、再来一块 → 仍然算截断（pending 的那一块触发判定）', async () => {
    const res = new FakeRes()
    const p = readBody(res, 1000)
    res.emit('data', Buffer.alloc(1000, 0x41))
    res.emit('data', Buffer.alloc(1, 0x42))
    const r = await p
    expect(r.truncated).toBe(true)
    expect(r.bytes.length).toBe(1000)
  })
})

describe('C3③ 断流不许被当成"抓到了"', () => {
  it('页面：返回 kind:network 的失败，而不是一份半截 HTML', async () => {
    const request = fakeRequest({
      'https://a.example/half': { bytes: Buffer.from('<ul class="news-list">'), aborted: true, abortReason: '连接被重置' }
    })
    const r = await fetchPage('https://a.example/half', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('network')
    expect(r.error).toContain('连接被重置')
    // 关键：不许出现"ok:true + 半截 html"，那条路会让界面显示"今天没有新通知"
    expect(r.html).toBeUndefined()
  })

  it('附件：断流既不是成功也不是 too-large，是一条独立的失败', async () => {
    const request = fakeRequest({
      'https://a.example/a.pdf': { bytes: Buffer.from('%PDF-1.7'), aborted: true, abortReason: 'socket hang up' }
    })
    const r = await fetchBinary('https://a.example/a.pdf', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('network')
  })

  it('对照：被**我们自己**截断仍然算成功 + truncated（两条路的区别就在这儿）', async () => {
    const request = fakeRequest({ 'https://a.example/big': { html: HTML, truncated: true } })
    const r = await fetchPage('https://a.example/big', { request })
    expect(r.ok).toBe(true)
    expect(r.truncated).toBe(true)
  })
})
