import { describe, it, expect } from 'vitest'
import zlib from 'zlib'
import {
  registerFeedsIpc, fetchPage, fetchBinary, detectCharset, decodeBody, isFetchableUrl,
  requestHeaders, BLOCK_MARKERS, MAX_INTERSTITIAL_CHARS, MAX_INTERSTITIAL_BYTES,
  blockedReason,
  MAX_REDIRECTS, TIMEOUT_MS, MAX_BINARY_BYTES
} from '../src/main/feeds/fetcher.js'

/**
 * 采集通道的抓取侧（批次八 · 10a）。
 *
 * 这里钉住的是**主进程这一侧**的规矩：协议闸门、跳转上限、超时、编码、
 * 截断上报。解析那一侧（选择器）在渲染层，需要真的 DOMParser，
 * 所以它在真实应用里由临时探针验过（探针不入库）。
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

/* ────────────── 10d：取附件字节（feeds:fetchBinary）────────────── */

/**
 * 取文本那一路（fetchPage）与取字节这一路（fetchBinary）共用同一个协议循环，
 * 差别只有两处：上限（4MB vs 64MB）与**超限之后怎么办**。
 *
 * 这里盯的就是那两处：
 *   · 附件**绝不截断** —— 半份 PDF 是一个坏文件，不是"抓到一半"。超限必须是
 *     一个失败（kind:'too-large'），而不是一份写着 truncated 的成功；
 *   · 上传上限必须与主进程收文件的 MAX_BYTES **是同一个数**，否则会出现
 *     "下载下来了但存不进库"，而用户看到的是"已归档"和一个空附件位。
 */
describe('fetchBinary：取字节', () => {
  const PDF = Buffer.from('%PDF-1.4\n%âãÏÓ\n1 0 obj\n', 'binary')

  it('拿到字节、真名（Content-Disposition）与类型', async () => {
    const request = fakeRequest({
      'https://a.example/dl': {
        bytes: PDF,
        headers: { 'content-disposition': 'attachment; filename="评选办法.pdf"', 'content-type': 'application/pdf' }
      }
    })
    const r = await fetchBinary('https://a.example/dl', { request })
    expect(r.ok).toBe(true)
    expect(Buffer.compare(r.bytes, PDF)).toBe(0)
    expect(r.filename).toBe('评选办法.pdf')
    expect(r.contentType).toBe('application/pdf')
  })

  it('RFC 5987 的 filename*（百分号编码的 UTF-8）也解得出来', async () => {
    const request = fakeRequest({
      'https://a.example/dl': {
        bytes: PDF,
        headers: { 'content-disposition': "attachment; filename*=UTF-8''%E9%80%9A%E7%9F%A5%E6%96%87%E4%BB%B6.pdf" }
      }
    })
    const r = await fetchBinary('https://a.example/dl', { request })
    expect(r.filename).toBe('通知文件.pdf')
  })

  it('响应头没给名字就从地址取，并按键值类型补扩展名（/download?id=1 这种）', async () => {
    const request = fakeRequest({
      'https://a.example/download?id=1': { bytes: PDF, headers: { 'content-type': 'application/pdf' } }
    })
    const r = await fetchBinary('https://a.example/download?id=1', { request })
    // 没有这一步，这类附件会因为"名字里没有扩展名"被白名单拒掉
    expect(r.filename).toBe('download.pdf')
  })

  it('名字里的路径分隔符被剥掉 —— 文件名不许决定写到哪儿', async () => {
    const request = fakeRequest({
      'https://a.example/dl': {
        bytes: PDF,
        headers: { 'content-disposition': 'attachment; filename="../../evil.pdf"' }
      }
    })
    const r = await fetchBinary('https://a.example/dl', { request })
    expect(r.filename).toBe('evil.pdf')
    expect(r.filename).toMatch(/^[^/\\]+$/)
    // 反斜杠那一路是 Windows 的玩法，单独一条（上面那个正则两条都盖住了）
    const win = await fetchBinary('https://a.example/dl', {
      request: fakeRequest({
        'https://a.example/dl': {
          bytes: PDF,
          headers: { 'content-disposition': 'attachment; filename="C:\\Windows\\evil.pdf"' }
        }
      })
    })
    expect(win.filename).toBe('evil.pdf')
  })

  it('超限是**失败**，不是一份截断的成功 —— 半份 PDF 是个坏文件', async () => {
    const request = fakeRequest({
      'https://a.example/big': { bytes: Buffer.from('%PDF'), headers: {}, truncated: true }
    })
    const r = await fetchBinary('https://a.example/big', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('too-large')
    // 用户能做的下一步（自己去原文页下载）只有在他知道"多大算大"时才成立
    expect(r.error).toContain(`${MAX_BINARY_BYTES / 1024 / 1024}MB`)
  })

  it('抓不到时原样透传 fetchPage 的失败（kind 与那句话都不改）', async () => {
    const request = fakeRequest({ 'https://a.example/x': { status: 404, html: 'not found' } })
    const r = await fetchBinary('https://a.example/x', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('http')
    expect(r.status).toBe(404)
  })

  it('协议闸门一样管用（附件地址也不能跳进 file:）', async () => {
    const request = fakeRequest({ 'https://a.example/redir': { status: 302, headers: { location: 'file:///C:/Windows/win.ini' } } })
    const r = await fetchBinary('https://a.example/redir', { request })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('protocol')
  })
})

/* ────────────── 10e：不携带登录态、被挡住就放弃 ────────────── */

/**
 * 这一组钉的是 10e 那半条「合规克制」里**能被离线验的部分**。
 *
 * 「不携带登录态」是一句关于**发出去的东西**的承诺，所以它的判据只能是
 * 那一份请求头本身 —— 而它恰好是纯的，没有理由不钉住。
 *
 * 「不绕过反爬」里最要紧的不是"认出验证页"（那是手段），是**认出之后放弃**：
 * 不换 UA 再试、不重试、不把验证页当空页面。前面两条靠的是这里压根没有那些
 * 代码（所以只钉"没有"），后一条靠 kind:'blocked' 把它与"这一页今天没更新"
 * 分开 —— 这正是本项目最当回事的那种区分。
 */
describe('这一条通道不携带登录态（10e）', () => {
  it('发出去的请求头就这四个：没有 Cookie、没有 Authorization、没有 Referer', () => {
    const h = requestHeaders('EduWorkbench')
    expect(Object.keys(h).sort()).toEqual(['Accept', 'Accept-Encoding', 'Accept-Language', 'User-Agent'])
    for (const k of Object.keys(h)) expect(k.toLowerCase()).not.toMatch(/cookie|authorization|referer|origin/)
  })

  it('User-Agent 如实写着自己是谁，不冒充浏览器', () => {
    // 一个自称 Chrome、却不会执行 JS、也过不了验证码的客户端，只会在对方的
    // 日志里留下一条更难懂的记录 —— 那既不帮忙，也把"我们是谁"弄模糊了
    expect(requestHeaders()['User-Agent']).toBe('EduWorkbench')
    expect(requestHeaders()['User-Agent']).not.toMatch(/mozilla|chrome|safari|edge|firefox/i)
    expect(requestHeaders('某校园号')['User-Agent']).toBe('某校园号')
  })

  it('默认请求真的用的是这一份（不另写一套头）', () => {
    const src = require('fs').readFileSync(
      require('path').join(__dirname, '..', 'src', 'main', 'feeds', 'fetcher.js'), 'utf-8'
    )
    // 判据本身可以被测，但只有应用真的在用它时才作数
    expect(src).toContain('headers: requestHeaders(userAgent)')
  })
})

describe('反爬拦截页：认出来，然后放弃（10e）', () => {
  const CAPTCHA_CN = '<html><head><title>安全验证</title></head><body>' +
    '<h1>请完成人机验证</h1><p>拖动滑块完成验证后继续访问</p></body></html>'

  it('200 + 人机验证页 → blocked，话说得出"不会绕过"', async () => {
    // 不认它的话，这一页会一路走到解析，出来的是"0 条" —— 与"这一页今天
    // 没更新"在界面上一模一样，而通知再也不进来了
    const r = await fetchPage('https://a.example/list', {
      request: fakeRequest({ 'https://a.example/list': { html: CAPTCHA_CN } })
    })
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('blocked')
    expect(r.error).toContain('人机验证')
    expect(r.error).toContain('不会绕过')
    // 得给一条能做的下一步
    expect(r.error).toContain('手动打开')
  })

  it('403 后面跟着一张验证页 → blocked，而不是笼统的"对方返回 403"', async () => {
    const r = await fetchPage('https://a.example/x', {
      request: fakeRequest({ 'https://a.example/x': { status: 403, html: CAPTCHA_CN } })
    })
    expect(r.kind).toBe('blocked')
    expect(r.status).toBe(403)
    expect(r.error).toContain('403')
  })

  it('429 是**另一档**（rate-limit），因为要做的动作不一样：调长间隔，不是去绕', async () => {
    const r = await fetchPage('https://a.example/x', {
      request: fakeRequest({ 'https://a.example/x': { status: 429, html: 'too many requests' } })
    })
    expect(r.kind).toBe('rate-limit')
    expect(r.error).toContain('429')
    expect(r.error).toContain('检查间隔')
    // 限流是有回头路的，别说成"被反爬挡住了"（那一档的建议是"换个源"）
    expect(r.error).not.toContain('不会绕过')
  })

  it('GBK 的验证页也认得出来（名单只认 UTF-8 的话，老站点一个都认不出）', async () => {
    // 「人机验证」的 GBK 字节。写死字节而不是转码得到 —— 这一条要验的正是
    // "同一串字节按不同编码解出不同结果"，用 Node 编出来的就失去意义了
    const gbk = Buffer.concat([
      Buffer.from('<html><body>', 'latin1'),
      Buffer.from([0xc8, 0xcb, 0xbb, 0xfa, 0xd1, 0xe9, 0xd6, 0xa4]), // 人机验证
      Buffer.from('</body></html>', 'latin1')
    ])
    const r = await fetchPage('https://a.example/x', {
      request: fakeRequest({ 'https://a.example/x': { bytes: gbk, headers: { 'content-type': 'text/html; charset=gbk' } } })
    })
    expect(r.kind).toBe('blocked')
  })

  it('一份讲"短信验证码"的正常通知不算验证页 —— 判错会把一条能用的源判死', async () => {
    // 「验证码」三个字本身不在名单里（见 BLOCK_MARKERS 的注释）：一份教务系统
    // 启用的通知里也有它。说成"被反爬挡住了"，用户怎么改规则都没用
    const notice = '<html><body><p>关于教务系统启用短信验证码登录的通知</p>' +
      '<p>请各位老师重新登录一次以绑定手机号。</p></body></html>'
    const r = await fetchPage('https://a.example/list', {
      request: fakeRequest({ 'https://a.example/list': { html: notice } })
    })
    expect(r.kind).not.toBe('blocked')
    expect(BLOCK_MARKERS).not.toContain('验证码')
  })

  it('**长页面**上的那几个字不算 —— 名单之外还有一道长度闸', async () => {
    // 一份几千字的通知里出现"人机验证"是正常的（比如在讲怎么防诈骗）
    const long = '<html><body>' + '关于防范网络诈骗的提醒：遇到人机验证要警惕。'.repeat(2000) + '</body></html>'
    expect(long.length).toBeGreaterThan(MAX_INTERSTITIAL_CHARS)
    const r = await fetchPage('https://a.example/list', {
      request: fakeRequest({ 'https://a.example/list': { html: long } })
    })
    expect(r.kind).not.toBe('blocked')
  })

  it('没有验证痕迹的 404 照旧是 http —— 不是所有非 200 都叫反爬', async () => {
    const r = await fetchPage('https://a.example/x', {
      request: fakeRequest({ 'https://a.example/x': { status: 404, html: 'not found' } })
    })
    expect(r.kind).toBe('http')
  })

  it('附件那条路同样会被挡住（用的是同一段循环，不是各写一份）', async () => {
    const r = await fetchBinary('https://a.example/f.pdf', {
      request: fakeRequest({ 'https://a.example/f.pdf': { status: 403, html: CAPTCHA_CN } })
    })
    expect(r.kind).toBe('blocked')
  })
})

describe('feeds:fetchBinary 通道', () => {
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

  it('先过来源校验、通道名如实传下去，返回字节', async () => {
    const bytes = Buffer.from('%PDF-1.4')
    const { handlers, trusted } = setup({
      request: fakeRequest({ 'https://a.example/f.pdf': { bytes, headers: { 'content-type': 'application/pdf' } } })
    })
    const r = await handlers['feeds:fetchBinary']({}, { url: 'https://a.example/f.pdf' })
    expect(trusted).toEqual(['feeds:fetchBinary'])
    expect(r.ok).toBe(true)
    expect(r.filename).toBe('f.pdf')
  })

  it('payload 缺字段也不崩（当空地址处理，返回协议不符）', async () => {
    const { handlers } = setup({ request: fakeRequest({}) })
    const r = await handlers['feeds:fetchBinary'](undefined, undefined)
    expect(r.ok).toBe(false)
    expect(r.kind).toBe('protocol')
  })
})

describe('上限必须与主进程收文件的那个数一致', () => {
  const mainSrc = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'main', f), 'utf-8')

  it('MAX_BINARY_BYTES === docsIpc.MAX_BYTES', () => {
    // 两个数各写各的，就会出现"下载下来了但存不进库" —— 而那一路的表现是
    // 用户看到"已归档"、附件位空着，没有任何地方说得出为什么
    const m = mainSrc('docsIpc.js').match(/const MAX_BYTES = (\d+) \* 1024 \* 1024/)
    expect(m, 'docsIpc.js 里没找到 MAX_BYTES 的定义，这个测试的锚点失效了').toBeTruthy()
    expect(Number(m[1]) * 1024 * 1024).toBe(MAX_BINARY_BYTES)
  })
})

/**
 * 审计 M16：拦截页识别**必须先按字节判、再解码**。
 *
 * `blockedReason` 对**每个**响应都跑一次（`fetchRaw` 是列表页与附件共用的那一层，
 * 附件上限 64MB）。原写法是"先 decode 出文本、再比字符数" —— `Accept-Encoding: identity`
 * 时 `uncompress` 原样返回，于是主进程会为了一次"它显然不是验证页"的判断，
 * **同步**解出一份最长 64M 字符的临时串再立刻丢掉：一次附件采集就能把主进程卡住。
 *
 * 这里用替身 `TextDecoder` 数"到底解了几次" —— 光看返回值是看不出这个差别的
 * （两种写法都返回 null），而"主进程白解了 64MB"恰恰是要钉住的那件事。
 */
describe('拦截页识别：先字节后解码（审计 M16）', () => {
  /** 在替身里跑一段，返回 {result, decodes} */
  function withDecoderSpy(fn) {
    const Real = globalThis.TextDecoder
    let decodes = 0
    globalThis.TextDecoder = class {
      constructor(...a) { this.inner = new Real(...a) }
      decode(...a) { decodes += 1; return this.inner.decode(...a) }
    }
    try {
      return { result: fn(), decodes }
    } finally {
      globalThis.TextDecoder = Real
    }
  }

  /** 一份"够大到不可能被认成验证页"的正文，但**里面真的塞了拦截标记** ——
   *  这样返回 null 只可能来自长度闸，而不是"没匹配上标记"（否则用例是假绿） */
  function bigBodyWithMarker(size) {
    const buf = Buffer.alloc(size, 0x41) // 一堆 'A'
    Buffer.from(BLOCK_MARKERS[0], 'utf8').copy(buf, 0)
    return buf
  }

  it('大正文（identity）根本不会被解码', () => {
    const bytes = bigBodyWithMarker(MAX_INTERSTITIAL_BYTES + 1)
    const { result, decodes } = withDecoderSpy(() => blockedReason(200, bytes, {}))
    expect(result).toBe(null)
    expect(decodes, '超过字节闸的正文不该被解码').toBe(0)
  })

  it('64MB 的附件响应同样一次都不解码（这就是原来那份临时串的大小）', () => {
    const bytes = bigBodyWithMarker(8 * 1024 * 1024)
    const { result, decodes } = withDecoderSpy(() => blockedReason(200, bytes, {}))
    expect(result).toBe(null)
    expect(decodes).toBe(0)
  })

  it('字节闸**不误伤**：够短的验证页照旧认出来', () => {
    const bytes = Buffer.from(`<html><title>${BLOCK_MARKERS[0]}</title></html>`, 'utf8')
    const { result, decodes } = withDecoderSpy(() => blockedReason(200, bytes, {}))
    expect(result && result.kind).toBe('blocked')
    expect(decodes).toBe(1)
  })

  it('字节数在两道闸之间时**仍然解码**、由字符闸判（不是一律按大文件扔掉）', () => {
    // 50000 个 ASCII 字符：字节数 > 字符上限但 < 字节闸 —— 必须老老实实解出来再判
    const bytes = bigBodyWithMarker(MAX_INTERSTITIAL_CHARS + 10000)
    const { result, decodes } = withDecoderSpy(() => blockedReason(200, bytes, {}))
    expect(result).toBe(null) // 字符数超限 → 不认
    expect(decodes, '这一档必须解码后才判得出').toBe(1)
  })

  it('字节闸的宽度是字符闸的 4 倍（UTF-8 一个码点最多 4 字节，所以不会漏认）', () => {
    expect(MAX_INTERSTITIAL_BYTES).toBe(MAX_INTERSTITIAL_CHARS * 4)
  })
})
