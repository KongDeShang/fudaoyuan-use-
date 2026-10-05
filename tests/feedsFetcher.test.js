import { describe, it, expect } from 'vitest'
import zlib from 'zlib'
import {
  registerFeedsIpc, fetchPage, detectCharset, decodeBody, isFetchableUrl,
  MAX_REDIRECTS, TIMEOUT_MS
} from '../src/main/feeds/fetcher.js'

/**
 * 采集通道的抓取侧（批次八 · 10a）。
 *
 * 这里钉住的是**主进程这一侧**的规矩：协议闸门、跳转上限、超时、编码、
 * 截断上报。解析那一侧（选择器）在渲染层，需要真的 DOMParser，
 * 所以它在真实应用里由探针验（见 .tmp-probe/probe-8a.cjs）。
 *
 * 为什么这几条非钉不可：
 *   ① `file:` / `chrome:` 一旦被跳转带进来，这个"抓公开列表页"的通道就变成了
 *      任意本地文件读取面 —— 每一跳都要重新过协议闸门（不是只看第一个地址）。
 *   ② 编码判错**不会报错**：选择器照样匹配得上，只是标题变成一屏看不懂的字，
 *      看着像学校网站坏了。所以 GBK 必须有一条真实字节的用例。
 *   ③ 抓不到与"抓到 0 条"必须分得开（kind），否则界面上同一句话要背两种含义。
 */

/** 造一个假的 request，按 URL 依次吐准备好的响应 */
function fakeRequest(pages) {
  const calls = []
  const fn = async (url) => {
    calls.push(url)
    const r = pages[url] ?? pages['*']
    if (!r) throw Object.assign(new Error('单测没有为这个地址准备响应：' + url), { code: 'ENOTFOUND' })
    if (r.throw) throw r.throw
    return {
      status: r.status ?? 200,
      headers: r.headers || {},
      bytes: r.bytes ?? Buffer.from(r.html || '', 'utf-8'),
      truncated: !!r.truncated
    }
  }
  fn.calls = calls
  return fn
}

const HTML = '<html><head><title>公告</title></head><body><ul class="news-list"><li>一</li></ul></body></html>'

describe('isFetchableUrl', () => {
  it('只放行 http/https', () => {
    expect(isFetchableUrl('http://a.example/list')).toBe(true)
    expect(isFetchableUrl('https://a.example/list')).toBe(true)
    expect(isFetchableUrl('HTTP://A.example/List')).toBe(true)
  })

  it('其余协议与读不出来的字符串一律不放行', () => {
    for (const bad of [
      'file:///C:/Windows/win.ini',
      'file://192.168.1.1/share/x',
      'javascript:alert(1)',
      'data:text/html,<b>x</b>',
      'chrome://settings',
      'chrome-extension://abc/x.html',
      'ftp://a.example/x',
      '',
      '   ',
      'not a url',
      '/relative/path'
    ]) {
      expect(isFetchableUrl(bad), bad).toBe(false)
    }
  })
})

describe('detectCharset', () => {
  it('响应头里的 charset 优先', () => {
    expect(detectCharset({ 'content-type': 'text/html; charset=GBK' }, Buffer.from(''))).toBe('gbk')
  })

  it('响应头没写就看前 2KB 里的 <meta charset>', () => {
    const html = '<html><head><meta charset="gb2312"><title>x</title></head><body>' + '填'.repeat(500) + '</body></html>'
    expect(detectCharset({}, Buffer.from(html, 'utf-8'))).toBe('gb2312')
  })

  it('也认 <meta http-equiv="Content-Type" content="…charset=gbk"> 这种老写法', () => {
    const html = '<html><head><meta http-equiv="Content-Type" content="text/html; charset=gbk"></head></html>'
    expect(detectCharset({}, Buffer.from(html, 'utf-8'))).toBe('gbk')
  })

  it('都没有就退回 utf-8', () => {
    expect(detectCharset({}, Buffer.from('<html><body>你好</body></html>', 'utf-8'))).toBe('utf-8')
  })

  it('meta 在 2KB 之外就不看了（扫描有界，不会为一份畸形页面把整页读进内存）', () => {
    const html = '<html><head>' + ' '.repeat(3000) + '<meta charset="gbk"></head></html>'
    expect(detectCharset({}, Buffer.from(html, 'utf-8'))).toBe('utf-8')
  })
})

describe('decodeBody', () => {
  // 「通知」的 GBK 字节。写死字节而不是转码得到，是因为这一条要验的正是
  // "同一串字节按不同编码解出不同结果" —— 用 Node 编出来的就失去意义了。
  const NOTICE_GBK = Buffer.from([0xcd, 0xa8, 0xd6, 0xaa])

  it('GBK 的字节按 GBK 解是「通知」', () => {
    const r = decodeBody(NOTICE_GBK, { 'content-type': 'text/html; charset=gbk' })
    expect(r.text).toBe('通知')
    expect(r.encoding).toBe('gbk')
  })

  it('同一串字节错误地按 utf-8 解时**不报错、也不出现替换符** —— 这才是编码判错最难受的地方', () => {
    const r = decodeBody(NOTICE_GBK, {}, 'utf-8')
    // CD A8 与 D6 AA 恰好各自构成一个合法的两字节 UTF-8 序列，于是 TextDecoder
    // 平平安安地解出两个别的字符：不抛错、没有替换符、选择器照样匹配得上，
    // 界面上只是一屏看不懂的标题。它没有任何一处会"看起来不对"，
    // 只能靠用例钉住 —— 不能指望人眼或"有没有报错"来发现它。
    expect(r.text).not.toBe('通知')
    expect(r.text).toHaveLength(2)
    expect(r.text).not.toMatch(/[一-鿿]/)
  })

  it('显式指定编码时不再嗅探响应头', () => {
    // 页面自称 utf-8，但用户明确选了 gbk —— 以用户的选择为准
    const r = decodeBody(NOTICE_GBK, { 'content-type': 'text/html; charset=utf-8' }, 'gbk')
    expect(r.text).toBe('通知')
  })

  it('认不出的编码名退回 utf-8 而不是抛', () => {
    const r = decodeBody(Buffer.from('hi'), {}, 'no-such-encoding')
    expect(r.encoding).toBe('utf-8')
    expect(r.text).toBe('hi')
  })
})

describe('fetchPage', () => {
  it('抓到了就交回 HTML、编码、字节数与最终地址', async () => {
    const request = fakeRequest({ 'https://a.example/list': { html: HTML } })
    const r = await fetchPage('https://a.example/list', { request })
    expect(r.ok).toBe(true)
    expect(r.html).toContain('news-list')
    expect(r.encoding).toBe('utf-8')
    expect(r.bytes).toBe(Buffer.byteLength(HTML))
    expect(r.url).toBe('https://a.example/list')
    expect(r.truncated).toBe(false)
  })

  it('非 200 是失败，并且带上状态码', async () => {
    const request = fakeRequest({ 'https://a.example/x': { status: 404, html: 'not found' } })
    const r = await fetchPage('https://a.example/x', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('http')
    expect(r.status).toBe(404)
  })

  it('跟着 302 走，返回的是**最终**地址（相对链接要靠它当基准）', async () => {
    const request = fakeRequest({
      'https://a.example/old': { status: 302, headers: { location: '/new/list.htm' } },
      'https://a.example/new/list.htm': { html: HTML }
    })
    const r = await fetchPage('https://a.example/old', { request })
    expect(r.ok).toBe(true)
    expect(r.url).toBe('https://a.example/new/list.htm')
    expect(request.calls).toEqual(['https://a.example/old', 'https://a.example/new/list.htm'])
  })

  it('跳转次数超过上限就放弃，并说得出是跳转这一类', async () => {
    const pages = {}
    for (let i = 0; i <= MAX_REDIRECTS + 1; i++) {
      pages[`https://a.example/${i}`] = { status: 302, headers: { location: `/${i + 1}` } }
    }
    const r = await fetchPage('https://a.example/0', { request: fakeRequest(pages) })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('redirect')
  })

  it('**每一跳**都重新过协议闸门：跳到 file: 上要断掉', async () => {
    const request = fakeRequest({
      'https://a.example/x': { status: 302, headers: { location: 'file:///C:/Windows/win.ini' } }
    })
    const r = await fetchPage('https://a.example/x', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('protocol')
    // 没有去读那个本地文件
    expect(request.calls).toEqual(['https://a.example/x'])
  })

  it('起点就不是 http/https 时直接拒绝，一个请求都不发', async () => {
    const request = fakeRequest({})
    const r = await fetchPage('file:///C:/Windows/win.ini', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('protocol')
    expect(request.calls).toEqual([])
  })

  it('超时归成 timeout（不是笼统的网络错误 —— 界面上"再等等"和"换个地址"是两条建议）', async () => {
    const request = async () => { throw Object.assign(new Error('请求超时'), { code: 'TIMEOUT' }) }
    const r = await fetchPage('https://a.example/x', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('timeout')
    expect(r.error).toContain(String(Math.round(TIMEOUT_MS / 1000)))
  })

  it('连不上时把 err.code 当作 kind 传出去', async () => {
    const request = async () => { throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }) }
    const r = await fetchPage('https://nope.example/x', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('ENOTFOUND')
  })

  it('返回体被截断时照样成功，但 truncated 必须是 true（"只读了一半"要说出来）', async () => {
    const request = fakeRequest({ 'https://a.example/big': { html: HTML, truncated: true } })
    const r = await fetchPage('https://a.example/big', { request })
    expect(r.ok).toBe(true)
    expect(r.truncated).toBe(true)
  })

  it('服务端压着发了 gzip 也能解出来', async () => {
    const gz = zlib.gzipSync(Buffer.from(HTML, 'utf-8'))
    const request = fakeRequest({
      'https://a.example/gz': { bytes: gz, headers: { 'content-encoding': 'gzip' } }
    })
    const r = await fetchPage('https://a.example/gz', { request })
    expect(r.ok).toBe(true)
    expect(r.html).toContain('news-list')
    // bytes 报的是**解压后**的体积，也就是用户实际拿到的那一页
    expect(r.bytes).toBe(Buffer.byteLength(HTML))
  })

  it('解压失败不谎报成功也不谎报失败：把原始字节交出去，让解码那一步去暴露它', async () => {
    const request = fakeRequest({
      'https://a.example/bad': { bytes: Buffer.from('not really gzip'), headers: { 'content-encoding': 'gzip' } }
    })
    const r = await fetchPage('https://a.example/bad', { request })
    expect(r.ok).toBe(true)
    expect(r.html).toBe('not really gzip')
  })
})

describe('feeds:fetch 通道', () => {
  function setup(opts = {}) {
    const handlers = {}
    const trusted = []
    registerFeedsIpc({
      ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
      assertTrusted: (event, channel) => { trusted.push(channel) },
      request: opts.request
    })
    return { handlers, trusted }
  }

  it('先过来源校验，通道名如实传下去', async () => {
    const request = fakeRequest({ 'https://a.example/list': { html: HTML } })
    const { handlers, trusted } = setup({ request })
    const r = await handlers['feeds:fetch']({}, { url: 'https://a.example/list' })
    expect(trusted).toEqual(['feeds:fetch'])
    expect(r.ok).toBe(true)
  })

  it('编码白名单外的值一律当 auto —— 免得 new TextDecoder(垃圾) 把"抓回来了"变成"解码失败"', async () => {
    const gbkBytes = Buffer.from([0xcd, 0xa8, 0xd6, 0xaa])
    const request = fakeRequest({
      'https://a.example/gbk': { bytes: gbkBytes, headers: { 'content-type': 'text/html; charset=gbk' } }
    })
    const { handlers } = setup({ request })
    const r = await handlers['feeds:fetch']({}, { url: 'https://a.example/gbk', encoding: 'no-such-thing' })
    expect(r.ok).toBe(true)
    expect(r.encoding).toBe('gbk') // 说明是走了 auto 嗅探，而不是把垃圾名字透传下去
    expect(r.html).toBe('通知')
  })

  it('payload 缺字段也不崩（当空地址处理，返回协议不符）', async () => {
    const { handlers } = setup({ request: fakeRequest({}) })
    const r = await handlers['feeds:fetch'](undefined, undefined)
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('protocol')
  })
})
