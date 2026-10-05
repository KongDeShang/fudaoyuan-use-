/**
 * 信息采集：把页面**抓回来**（批次八 · 10a）。
 *
 * ── 这里为什么只抓不解析 ────────────────────────────────────────────
 * 计划里写的是「engine.js：主进程 fetch → 按 selectors 提取」。抓取确实只能在
 * 主进程：渲染层是从 `file://` 加载的，页面里 fetch 一个 https 地址会带上
 * `Origin: null`，对方不发 CORS 头就会被 Chromium 直接拦掉 —— 学校官网没有
 * 一个会为这个应用开 CORS。（这一点是实测的：探针里那个本地 fixture 服务
 * 就是走这条通道取回来的。）
 *
 * 但**解析留在渲染层**：支持 CSS 选择器就得有一个真的 HTML 解析器，主进程这边
 * Node 只有字符串，要 `querySelector` 就得引第三方库（cheerio / linkedom 之类），
 * 而这个应用是离线优先的，多一个运行时依赖就多一份体积和升级负担；渲染层本来
 * 就有一个**真的**解析器（DOMParser），还不用我们维护。所以这条通道的契约是：
 * 主进程交回**解码好的 HTML 文本**，渲染层拿真的 DOM 去匹配选择器。
 *
 * 于是这个文件只做渲染层做不了或不该做的四件事：
 *   ① 跨域取页面（见上）
 *   ② 按 encoding 解码 —— 学校官网至今仍有 GBK 的；`auto` 会看响应头 charset，
 *      再嗅前 2KB 里的 `<meta charset>`，最后才退回 utf-8
 *   ③ 给这次请求装闸门：只走 http/https、有超时、有体积上限、跳转有上限
 *      且**每一跳都要重新复核协议**
 *   ④ 如实回传发生了什么（状态码 / 跳转后的真实地址 / 失败原因）
 *
 * ④ 是要紧的：抓不到必须是一条**说得出的失败**，不能是"0 条"。
 * 在校验采集规则时，「这个选择器在这页上一条都没匹配到」与「这页根本没抓回来」
 * 是两件完全不同的事，而界面上它们长得一模一样 —— 所以失败要带 kind。
 */
const http = require('http')
const https = require('https')
const zlib = require('zlib')

/** 单页上限 4MB。列表页通常几十 KB；超过就当"读到这里为止"，并**如实上报** */
const MAX_HTML_BYTES = 4 * 1024 * 1024
/** 超时：连上之后等响应 15 秒，整体也给 15 秒 */
const TIMEOUT_MS = 15000
/** 跳转上限。每一跳都会重新过一遍协议闸门（http → file 之类必须在这里断掉） */
const MAX_REDIRECTS = 5

/** 认得的编码。白名单而不是透传用户输入：`new TextDecoder(x)` 对未知名字会抛，
 *  而抛在解码这一步会让"页面抓回来了但没解码"变成一个说不清的失败。 */
const ENCODINGS = new Set(['auto', 'utf-8', 'gbk', 'gb18030', 'big5', 'latin1'])

/** 只走这两个协议。file:/data:/chrome: 之类既不是"采集公开列表页"，也不能碰 */
function isFetchableUrl(raw) {
  try {
    const u = new URL(String(raw))
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch (_) {
    return false
  }
}

/**
 * 猜这堆字节是什么编码。**纯函数**，所以它能被单测钉住 —— 而它多半是整条
 * 采集链上最容易"默默解出乱码"的一步（乱码之后选择器还照样能匹配，
 * 于是界面上出现一堆"锟斤拷"标题，看着像学校网站坏了）。
 *
 * 顺序：响应头 charset → 前 2KB 里的 <meta charset> / http-equiv → utf-8。
 */
function detectCharset(headers, bytes) {
  const ct = (headers && (headers['content-type'] || headers['Content-Type'])) || ''
  const m1 = /charset\s*=\s*["']?([\w-]+)/i.exec(String(ct))
  if (m1) return m1[1].toLowerCase()

  // 前 2KB 用 latin1 扫：它是单字节的，任何字节序列都能安全地过一遍，
  // 不会像 utf-8 那样在半个汉字上抛错，也不会丢掉字节位置
  const head = Buffer.from(bytes || []).slice(0, 2048).toString('latin1')
  const m2 = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)
  if (m2) return m2[1].toLowerCase()
  const m3 = /<meta[^>]+http-equiv\s*=\s*["']?content-type["']?[^>]*content\s*=\s*["'][^"']*charset\s*=\s*([\w-]+)/i.exec(head)
  if (m3) return m3[1].toLowerCase()

  return 'utf-8'
}

/** 服务端就算被要求 identity 也可能压着发（有的 CDN 就是这么干）。
 *  不认这个头的话，gzip 的字节会被当成 utf-8 解出一屏乱码。 */
function uncompress(bytes, headers) {
  const enc = String((headers && (headers['content-encoding'] || headers['Content-Encoding'])) || '').toLowerCase().trim()
  if (!enc || enc === 'identity') return bytes
  try {
    if (enc === 'gzip') return zlib.gunzipSync(bytes)
    if (enc === 'deflate') return zlib.inflateSync(bytes)
    if (enc === 'br') return zlib.brotliDecompressSync(bytes)
  } catch (_) {
    // 解压失败就把原始字节交出去：解码那一步会得到乱码，但至少
    // 「抓到了页面、页面是乱的」好过「抓取失败」这个错误的归因
    return bytes
  }
  return bytes
}

/** 把响应头 + 字节解成文本。编码认不出来时退回 utf-8，不抛 */
function decodeBody(bytes, headers, requested) {
  const name = (!requested || requested === 'auto') ? detectCharset(headers, bytes) : String(requested).toLowerCase()
  try {
    return { text: new TextDecoder(name).decode(bytes), encoding: name }
  } catch (_) {
    return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'utf-8' }
  }
}

/**
 * 读一个页面的字节流。到 MAX_HTML_BYTES 就停止累积并回传 truncated ——
 * **不是**失败：列表常常在页面靠前的位置，读到的部分照样能用，但"只读了一半"
 * 必须让界面看得见，否则"0 条"会被读成"这页没有条目"。
 */
function readBody(res) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let truncated = false
    res.on('data', (c) => {
      if (truncated) return
      size += c.length
      if (size >= MAX_HTML_BYTES) {
        truncated = true
        chunks.push(c.slice(0, Math.max(0, c.length - (size - MAX_HTML_BYTES))))
        // 主动断开：剩下的字节我们不要了，继续读只是白占带宽
        res.destroy()
        resolve({ bytes: Buffer.concat(chunks), truncated })
        return
      }
      chunks.push(c)
    })
    res.on('end', () => resolve({ bytes: Buffer.concat(chunks), truncated }))
    res.on('error', () => resolve({ bytes: Buffer.concat(chunks), truncated }))
  })
}

/**
 * 抓一个地址，跟着跳转，把最终页面的 HTML 文本交回来。
 *
 * 失败一律以 `{ ok:false, kind, error }` 返回，**不抛**：
 * 抓不到是这类功能最常见的正常结果（对方站点改了、断网、超时），
 * 界面每一条都得说得出是怎么回事。抛出去就只剩一句笼统的"失败了"。
 */
async function fetchPage(rawUrl, { encoding = 'auto', userAgent, request } = {}) {
  const ask = request || defaultRequest
  let url = String(rawUrl || '')
  let hops = 0

  for (;;) {
    if (!isFetchableUrl(url)) {
      return { ok: false, kind: 'protocol', error: `只支持 http/https 地址（现在这个：${url.slice(0, 120)}）` }
    }
    let res
    try {
      res = await ask(url, { userAgent, timeoutMs: TIMEOUT_MS })
    } catch (err) {
      const kind = err && err.code === 'TIMEOUT' ? 'timeout' : (err && err.code) || 'network'
      return {
        ok: false,
        kind,
        error: kind === 'timeout'
          ? `等回应超过 ${Math.round(TIMEOUT_MS / 1000)} 秒（对方站点可能很慢或不通）`
          : `连不上：${(err && err.message) || '未知原因'}`
      }
    }

    const status = res.status
    // 3xx 才跟。**Location 也要过协议闸门**（下一轮循环开头就是那句话），
    // 否则一个 https 地址可以把你引到 file: 或 chrome: 上去
    if (status >= 300 && status < 400 && res.headers.location) {
      if (++hops > MAX_REDIRECTS) {
        return { ok: false, kind: 'redirect', error: `跳转超过 ${MAX_REDIRECTS} 次还不落地，放弃了` }
      }
      try {
        url = new URL(res.headers.location, url).href
      } catch (_) {
        return { ok: false, kind: 'redirect', error: '对方给的跳转地址读不出来' }
      }
      continue
    }

    if (status !== 200) {
      return { ok: false, kind: 'http', status, error: `对方返回 ${status}（不是 200）` }
    }

    const body = uncompress(res.bytes, res.headers)
    const { text, encoding: used } = decodeBody(body, res.headers, encoding)
    return {
      ok: true,
      url,
      status,
      html: text,
      encoding: used,
      bytes: body.length,
      truncated: !!res.truncated
    }
  }
}

/** 真的去发这个请求。单测里被换掉，所以它单独一个函数 */
function defaultRequest(url, { userAgent, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const mod = u.protocol === 'http:' ? http : https
    const req = mod.request(u, {
      method: 'GET',
      headers: {
        // 明说不要压缩：Node 的 http 不会自动解压，不说清楚就可能收到 gzip
        // 字节（uncompress 会兜住，但能少绕一圈就少绕）
        'Accept-Encoding': 'identity',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'User-Agent': userAgent || 'EduWorkbench'
      }
    }, (res) => {
      readBody(res).then(({ bytes, truncated }) => {
        resolve({ status: res.statusCode, headers: res.headers, bytes, truncated })
      }).catch(reject)
    })
    req.setTimeout(timeoutMs, () => {
      const e = new Error('请求超时')
      e.code = 'TIMEOUT'
      req.destroy(e)
    })
    req.on('error', reject)
    req.end()
  })
}

/**
 * 注册 `feeds:fetch`。
 *
 * 来源校验用**共用那一份**（trust.js 的 assertTrusted）：这条通道会主动向
 * 外部地址发请求，是这个应用里少数几个"能对外说话"的面之一，不该自己另写一套判定。
 */
function registerFeedsIpc({ ipcMain, assertTrusted, userAgent, request }) {
  ipcMain.handle('feeds:fetch', async (event, payload) => {
    assertTrusted(event, 'feeds:fetch')
    const p = payload || {}
    const encoding = ENCODINGS.has(String(p.encoding)) ? String(p.encoding) : 'auto'
    return fetchPage(p.url, { encoding, userAgent, request })
  })
}

module.exports = {
  registerFeedsIpc,
  // 下面几个导出是为了单测：解码与编码嗅探是整条链上最容易默默出错的一步，
  // 而它恰好是纯的 —— 没有理由不把它钉住
  fetchPage,
  detectCharset,
  decodeBody,
  isFetchableUrl,
  MAX_HTML_BYTES,
  MAX_REDIRECTS,
  TIMEOUT_MS
}
