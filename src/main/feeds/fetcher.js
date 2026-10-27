/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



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
 *
 * ── 10d 补的一条：取附件要的是**字节** ────────────────────────────────
 * 归档时要把原文页的附件（通知文件 PDF/docx）也抓下来，好让它的正文能被检索。
 * 这与"取文本"是同一件事的另一半：字节走 `fetchBinary`，文本走 `fetchPage`，
 * 而协议闸门 / 超时 / 跳转上限 / 逐跳复核协议那段循环**只有一份**（`fetchRaw`）。
 * 附件那条路多一条规矩：**超限算失败，不截断** —— 一份读到一半的 PDF 是坏文件，
 * 存下去比不存更糟（点开报错，用户以为是原件的问题）。
 *
 * ── 10e 补的一条：合规克制 ────────────────────────────────────────────
 * 这条通道做的是"替用户打开他自己填的那个网址"，所以边界也是照着这句话划的：
 *   · 只读**公开**页面，地址由用户自己给
 *   · **不携带任何登录态**（见 requestHeaders —— 连 Cookie 罐都没接进来）
 *   · 被挡住就停下来说出来（kind:'blocked'），**不绕过**
 *
 * "不绕过"是具体的三件事：不换一个 UA 再试一次、不执行对方那段 JS 挑战、
 * 不开无头浏览器去把验证做掉。这三样都叫绕过，而这条通道的全部合法性来自
 * "看得见就看，看不见就说看不见"。
 *
 * 为什么这里**没有** robots.txt 解析：这条通道不爬站 —— 它只打开用户自己填的
 * 那一个列表页，以及归档时那一篇详情页挂着的附件；不跟站内链接、不发现新地址、
 * 不并发、间隔下限 6 小时。robots.txt 管的是沿链接遍历整个站的爬虫，
 * 与"用户点名要看的那一页"不是一回事（浏览器也不查它）。而一个只做七成的
 * 解析器（`*` 通配符、Allow 与 Disallow 的优先级、Crawl-delay、按 UA 分组）
 * 最大的风险不是漏放，是**错误地拦住一条本来能用的源** —— 那是把一个能用的
 * 功能改成不能用的，而且用户看不出为什么。真要加，加在 fetchRaw 之前，
 * 并且一次做全。
 */
const http = require('http')
const https = require('https')
const zlib = require('zlib')

/** 单页上限 4MB。列表页通常几十 KB；超过就当"读到这里为止"，并**如实上报** */
const MAX_HTML_BYTES = 4 * 1024 * 1024

/**
 * 附件上限 64MB（批次八 · 10d）。
 *
 * 这个数**必须**与 main/docsIpc.js 的 MAX_BYTES 一致，tests/feedsFetcher.test.js
 * 直接读那边的源码比 —— 比它大的话会出现一种最难解释的失败：文件下载下来了、
 * 占满了内存，然后在落盘那一步被拒（"文件过大（上限 64MB）"），用户看着
 * 一个明明下完了的附件被说成太大。
 *
 * 与 4MB 那条不同：附件**一律不能截断**。一张图读到一半还能用，一份 PDF
 * 读到一半是一个坏文件 —— 存下去比不存更糟（点开报错，用户以为是原件的问题）。
 * 所以超限直接算失败，而不是 truncated 继续。
 */
const MAX_BINARY_BYTES = 64 * 1024 * 1024
/** 超时：连上之后等响应 15 秒，整体也给 15 秒 */
const TIMEOUT_MS = 15000
/** 跳转上限。每一跳都会重新过一遍协议闸门（http → file 之类必须在这里断掉） */
const MAX_REDIRECTS = 5

/**
 * 反爬拦截页长什么样（批次八 · 10e）。
 *
 * 认的是**页面自己写的那几句话**，不是猜，所以名单必须够具体 ——
 * 「验证码」三个字本身**不在**名单里：一份讲教务系统短信验证码的通知里也有它，
 * 而把一份正常通知说成"人机验证页"的代价是把一条能用的源判成坏了，用户照着
 * 界面上的建议怎么改都改不好。名单里留的是几乎只出现在验证页上的说法。
 */
const BLOCK_MARKERS = [
  // 中文
  '人机验证', '滑块验证', '滑动验证', '拖动滑块', '请输入验证码', '访问过于频繁',
  // 英文 / 常见云防护（这几家的拦截页长得都一样）
  'captcha', 'cf-chl', 'checking your browser', 'just a moment',
  'enable javascript and cookies to continue', 'verifying you are human',
  'attention required', 'unusual traffic', 'ddos-guard'
]

/**
 * 只在这个长度以内才认拦截页。一份几千字的通知里出现上面那些字是正常的，
 * 而一个人机验证页通常连 20KB 都不到。这条是名单之外的**第二道闸**：
 * 两道都过才敢说"被挡住了"。
 */
const MAX_INTERSTITIAL_CHARS = 40000

/** 认得的编码。白名单而不是透传用户输入：`new TextDecoder(x)` 对未知名字会抛，
 *  而抛在解码这一步会让"页面抓回来了但没解码"变成一个说不清的失败。 */
const ENCODINGS = new Set(['auto', 'utf-8', 'gbk', 'gb18030', 'big5', 'latin1'])

/** 只走这两个协议。file:/data:/chrome: 之类既不是"采集公开列表页"，也不能碰 */
/** @param {any} raw */
function isFetchableUrl(raw) {
  try {
    const u = new URL(String(raw))
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch (_) {
    return false
  }
}

/**
 * 指向**本机**的地址一律不抓（审查 C3 的 SSRF 那一半）。
 *
 * 这一条挡的不是"用户自己填错了"，是**跳转**与**页面上的链接**：
 *   采集源地址由用户自己填，但 302 的地点是对方给的，附件地址是对方页面上写的 ——
 *   也就是说这个"替用户打开某个网址"的通道，可以被一个被篡改/恶意的源指向
 *   `http://127.0.0.1:任意端口/`。本机跑着什么我们并不知道（同机可能有一个
 *   本地服务、一个管理面板、一个代理），而这个通道会把它 GET 下来、解成文本、
 *   落进归档。它不需要把响应内容传回给谁 —— 有些本机面板的**状态改变就在 GET 上**。
 *   169.254.169.254 是云主机上的元数据地址，同一条规矩。
 *
 * **只挡本机，不挡内网。** 10./192.168./172.16-31 这些段是真实用例：
 * 校内教务、后勤通知常常就挂在校园内网的某台机器上，而这个应用正是装在
 * 校园网里的办公机上的。一刀切禁掉内网，换来的安全性极其有限（能访问内网的
 * 是这台机器本身），代价却是把一条**能用的源**改成不能用的，而且用户看不出
 * 为什么 —— 这正是这个文件一直在避免的那种改动。真正值得挡的是"本机上的
 * 服务"与"云元数据"，它们既不是"学校网站上的公开页面"，也从来不是采集对象。
 *
 * 说得出边界在哪：**这里不做 DNS 解析**，所以 `evil.example.com` 解析到
 * 127.0.0.1（DNS rebinding）挡不住 —— 要挡它得在连接那一刻按实际 IP 判，
 * 而先解析再判也拦不住两问两答的 rebinding。这条边界写在明处，不假装它已经解决。
 *
 * @returns {string} 拒绝理由；空串表示可以抓
 */

/** 只挡本机/链路本地，不挡内网 —— 理由见 hostBlockReason */
const LOCAL_HOST_MESSAGE = '这个地址指向本机（127.0.0.1 / localhost），采集通道不访问本机上的服务 —— 请填学校网站上的公开页面地址'
const LINK_LOCAL_MESSAGE = '这个地址是链路本地地址（169.254.x.x），既不是学校网站的公开页面，也和本机上的服务是同一类目标 —— 采集通道不抓它'

/** @param {any} raw */
function hostBlockReason(raw) {
  let host
  try {
    host = new URL(String(raw)).hostname
  } catch (_) {
    return '' // 解析不了的交给协议闸门去拒，两处各说一遍只会打架
  }
  // WHATWG 的 hostname 对 IPv6 带方括号；末尾的点（FQDN 写法 localhost.）不影响归属
  const h = host.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase()
  if (!h) return ''

  if (h === 'localhost' || h.endsWith('.localhost')) return LOCAL_HOST_MESSAGE

  const v4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(h) ? h.split('.').map(Number) : null
  if (v4 && v4.every((n) => n <= 255)) {
    if (v4[0] === 127) return LOCAL_HOST_MESSAGE
    // 0.0.0.0/8 在某些系统上就是"本机"；它本来也不是一个可访问的目的地址
    if (v4[0] === 0) return LOCAL_HOST_MESSAGE
    if (v4[0] === 169 && v4[1] === 254) return LINK_LOCAL_MESSAGE
    return ''
  }

  // IPv4-mapped IPv6：URL 会把 ::ffff:127.0.0.1 规范化成 ::ffff:7f00:1，
  // 上面那条 IPv4 正则就看不见它了 —— 不补这一步，这个闸门绕过方法只要一行。
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h)
  if (mapped) {
    const hi = parseInt(mapped[1], 16)
    const lo = parseInt(mapped[2], 16)
    return hostBlockReason(`http://${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}/`)
  }

  if (h === '::1' || h === '::') return LOCAL_HOST_MESSAGE
  if (/^fe[89ab]/.test(h)) return LINK_LOCAL_MESSAGE // fe80::/10
  return ''
}

/**
 * 逐跳复核用的闸门：协议 + 主机，合起来判一次。
 * 这两条**必须成对出现在同一个函数里** —— 复核散成两句之后，以后加第三条限制
 * 就会只加在其中一个入口上（fetchRaw 的唯一一次调用点也是唯一的复核点）。
 */
/** @param {any} raw */
function fetchGateReason(raw) {
  if (!isFetchableUrl(raw)) {
    return `只支持 http/https 地址（现在这个：${String(raw).slice(0, 120)}）`
  }
  return hostBlockReason(raw)
}

/**
 * 猜这堆字节是什么编码。**纯函数**，所以它能被单测钉住 —— 而它多半是整条
 * 采集链上最容易"默默解出乱码"的一步（乱码之后选择器还照样能匹配，
 * 于是界面上出现一堆"锟斤拷"标题，看着像学校网站坏了）。
 *
 * 顺序：响应头 charset → 前 2KB 里的 <meta charset> / http-equiv → utf-8。
 */
/**
 * @param {any} headers
 * @param {any} bytes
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

/**
 * 服务端就算被要求 identity 也可能压着发（有的 CDN 就是这么干）。
 * 不认这个头的话，gzip 的字节会被当成 utf-8 解出一屏乱码。
 *
 * **解压后的体积必须有闸门**（审查 C3）：输入那一侧的 4MB 上限治不了这一层 ——
 * 4MB 的 gzip 解出几个 GB 只需要构造一串高度重复的内容（"压缩炸弹"），
 * 而 `zlib.gunzipSync` 默认不限量，于是主进程的内存直接跟着走。
 * `maxOutputLength` 是 zlib 自己的闸：超了抛 ERR_BUFFER_TOO_LARGE，
 * 而且**在分配之前就抛**，不是先撑爆再告诉你。
 *
 * @returns {{bytes: Buffer|null, tooLarge?: boolean}} tooLarge 时 bytes 为 null ——
 *   调用方必须把它当成一次**说得出的失败**，不许当成"抓到了但内容怪"
 */
/**
 * @param {any} bytes
 * @param {any} headers
 * @param {any} maxBytes
 */
function uncompress(bytes, headers, maxBytes = 0) {
  const enc = String((headers && (headers['content-encoding'] || headers['Content-Encoding'])) || '').toLowerCase().trim()
  if (!enc || enc === 'identity') return { bytes }
  const opts = maxBytes > 0 ? { maxOutputLength: maxBytes } : undefined
  try {
    if (enc === 'gzip') return { bytes: zlib.gunzipSync(bytes, opts) }
    if (enc === 'deflate') return { bytes: zlib.inflateSync(bytes, opts) }
    if (enc === 'br') return { bytes: zlib.brotliDecompressSync(bytes, opts) }
  } catch (error) {
    // 超限与"这不是 gzip"是两件事，不能都退回原始字节：
    // 前者是**必须报的失败**（把一个几 GB 的展开体当页面读没有意义），
    // 后者退回原始字节更好 —— 「抓到页面、页面是乱的」比「抓取失败」的归因更准
    if (error && error.code === 'ERR_BUFFER_TOO_LARGE') return { bytes: null, tooLarge: true }
    return { bytes }
  }
  return { bytes }
}

/**
 * 解压后的体积上限：页面按**实体的 8 倍**（正常网页 5~8 倍是常见压缩比）。
 * 不是"够大就行"—— 这个数只是"正常页面不会被误伤"的下限，
 * 真正的意义是"炸弹在这里就断了"。
 */
const UNCOMPRESS_MAX_HTML = MAX_HTML_BYTES * 8
/**
 * 附件按 64MB 本身封顶：解压出来比 64MB 还大，调用方下一步也会按"过大"拒掉
 * （见 fetchBinary / docsIpc 的上限），那就在这一步就说清楚。
 */
const UNCOMPRESS_MAX_BINARY = MAX_BINARY_BYTES
/** 认拦截页只扫前面这一点点内容，解压闸门跟着它走 —— 一个"够短才可能是验证页"的判断 */
const UNCOMPRESS_MAX_INTERSTITIAL = 2 * 1024 * 1024

/**
 * 「够短才可能是验证页」这道闸的**字节**形式（审计 M16）。
 *
 * 它比 `MAX_INTERSTITIAL_CHARS` 宽松 4 倍，因为一个字符最多占 4 个字节
 * （UTF-8 的一个码点最多 4 字节，而 GBK 只有 2 字节）—— 也就是
 * **字符数 ≥ 字节数 / 4**。所以字节数超过 `4 × MAX_INTERSTITIAL_CHARS` 的正文，
 * 解码出来**必然**超过字符上限，连解都不必解。
 *
 * 为什么非要有这道闸：解码这一行是**同步**的，而它处理的是**附件**那条路
 * （`fetchRaw` 对每个响应都判一次拦截页，附件上限 64MB）。`Accept-Encoding: identity`
 * 时 `uncompress` 原样返回，于是主进程会为了一次"它显然不是验证页"的判断，
 * 同步解出一份最长 64M 字符的临时串再立刻丢掉 —— 一次附件采集卡住主进程，
 * 而这个判断本来就只需要长度。
 */
const MAX_INTERSTITIAL_BYTES = MAX_INTERSTITIAL_CHARS * 4

/** 把响应头 + 字节解成文本。编码认不出来时退回 utf-8，不抛 */
/**
 * @param {any} bytes
 * @param {any} headers
 * @param {any} requested
 */
function decodeBody(bytes, headers, requested) {
  const name = (!requested || requested === 'auto') ? detectCharset(headers, bytes) : String(requested).toLowerCase()
  try {
    return { text: new TextDecoder(name).decode(bytes), encoding: name }
  } catch (_) {
    return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'utf-8' }
  }
}

/**
 * 读一个页面的字节流。到上限就停止累积并回传 truncated。
 *
 * 上限由调用方给（页面 4MB / 附件 64MB），但"到了上限停下来"这件事只有这一份
 * 实现：两处各写一遍的话，迟早有一处忘了 destroy 那个连接。
 *
 * `truncated` 是**如实上报**，不是失败 —— 由调用方决定它算不算事：
 * 页面读到一半照样可能用（列表在靠前的位置），附件读到一半则是一份坏文件。
 *
 * **`aborted` 则是失败，而且必须与 truncated 分开**（审查 C3）：
 * 原来 `res.on('error')` 是 `resolve({bytes, truncated})` —— 也就是"连接被对方
 * 掐断"与"完整读完"返回的是同一个形状，调用方看到的是一份**看着正常、其实是
 * 半截**的页面。它照样能解析（解析出 0 条），于是界面上显示"今天没有新通知"，
 * 而真相是"这次根本没抓全"。这正是这个文件反复说的那种塌陷：坏了不许变成没有。
 * 所以 `truncated`（我们自己到量了）保留原语义，`aborted`（对方断了/网络出错）
 * 单独带原因浮上来，由 fetchRaw 翻成一条说得出的失败。
 */
/**
 * @param {any} res
 * @param {any} maxBytes
 */
function readBody(res, maxBytes = MAX_HTML_BYTES) {
  return new Promise((resolve, reject) => {
    /** @type {any[]} */
    const chunks = []
    let size = 0
    let truncated = false
    // 已经 settle 过（自己到量断开）之后，destroy() 引发的 error/close 不该再改写结论
    let done = false
    const finish = (/** @type {any} */ extra = {}) => {
      if (done) return
      done = true
      resolve({ bytes: Buffer.concat(chunks), truncated, ...extra })
    }
    res.on('data', (/** @type {any} */ c) => {
      if (done) return
      const left = maxBytes - size
      /**
       * ⚠️ 到量判定不能用 `size >= maxBytes`（审计 L8）。
       *
       * 那样写时**恰好等于上限**的响应会被标成 `truncated`：一份正好 4MB 的页面
       * 会被报成"超过 4MB，只读了前半截"，而它其实完整读完了 ——
       * 用户拿到的是一句凭空多出来的告警，而且这类"边界正好命中"的页面
       * 在真实世界里并不罕见（对方按 4MB 切片返回时次次命中）。
       *
       * 正确语义：只有**还会更多**才算截断。所以这一块若越过上限才算截断；
       * 恰好落在上限上就原样收下，等下一块真的来了再判 —— 那时 left 为 0，
       * 走的是同一个分支。
       */
      if (c.length > left) {
        if (left > 0) chunks.push(c.slice(0, left))
        size = maxBytes
        truncated = true
        // 主动断开：剩下的字节我们不要了，继续读只是白占带宽
        res.destroy()
        finish()
        return
      }
      size += c.length
      chunks.push(c)
    })
    res.on('end', () => {
      // 对方"干净地"只发了一半也算断流：声明了 Content-Length 却先到 end，
      // 拿到的是半截页面，而它看起来和一份正常的短页面没有区别。
      const declared = Number(res.headers && res.headers['content-length'])
      if (!truncated && Number.isFinite(declared) && declared > 0 && size < declared) {
        finish({ aborted: true, abortReason: `对方只发来 ${size} 字节（声明 ${declared} 字节）` })
        return
      }
      finish()
    })
    res.on('error', (/** @type {any} */ error) => finish({
      aborted: true,
      abortReason: (error && error.message) || '连接中断'
    }))
    // 老版本的 close 语义（部分 Node 上只有 aborted 没有 error）：同样按断流处理
    res.on('aborted', () => finish({ aborted: true, abortReason: '连接被对方中断' }))
  })
}

/**
 * 这一份响应是不是"被挡住了"（批次八 · 10e）。是就回一句能给人看的话，否则回空串。
 *
 * 为什么非认出来不可：一个验证页也是 **200 + 一页正常的 HTML**。不认它，
 * 它会一路走到解析那一步，出来的是"0 条" —— 而"0 条"在界面上与"这一页今天
 * 没更新"长得一模一样。用户会以为一切正常，通知却再也不进来了。
 * 这正是这个项目最当回事的那种塌陷：**坏了不许变成没有**。
 *
 * 分两种，而且它们**不是同一件事**（提示里给的动作也不一样）：
 *   · 429 限流 —— 状态码自己就说清楚了，看正文反而多余。要做的动作是"调长间隔"，
 *     所以它有自己的 kind（rate-limit），不塞进"验证页"那一档里。
 *   · 页面上的验证标记 —— 正文里出现名单里的说法**且**页面够短（见
 *     MAX_INTERSTITIAL_CHARS），两道都过才算。宁可漏认 —— 漏认的下场是
 *     回到"0 条"，虽不好但不会把一条能用的源判死。
 *
 * @returns {{kind:string, error:string}|null}
 */
/**
 * @param {any} status
 * @param {any} bytes
 * @param {any} headers
 */
function blockedReason(status, bytes, headers) {
  if (status === 429) {
    return {
      kind: 'rate-limit',
      error: '对方在限制访问的频率（HTTP 429），这个应用不会反复重试它 —— 请把这条源的「检查间隔」调长一些，或者换一个源'
    }
  }
  let text
  try {
    // 正文要先解压再按它自己的编码解 —— 学校站点的验证页也有 GBK 的，
    // 拿 utf-8 硬解出来是乱码，名单一个都对不上（这条有单测钉着）
    const un = uncompress(bytes, headers, UNCOMPRESS_MAX_INTERSTITIAL)
    // 解压后大到 2MB 的，按定义就**不是**"又短又像验证页"那种页面，
    // 也就轮不到这一档去认它（见 MAX_INTERSTITIAL_CHARS 那道闸）
    if (un.tooLarge) return null
    /**
     * ⚠️ **先按字节判，再解码**（审计 M16）。
     * 反过来写（先 `decodeBody` 再比字符数）意味着：每取一次附件，主进程都要
     * 同步解出一份最长 64M 字符的串，只为比一下长度然后丢掉。
     * 字节闸放在这里不影响判断本身：超过 4 倍字符上限的正文，解码出来必然超限
     * （见 MAX_INTERSTITIAL_BYTES），而它把绝大多数响应挡在解码之前。
     */
    if (!un.bytes || un.bytes.length > MAX_INTERSTITIAL_BYTES) return null
    text = decodeBody(un.bytes, headers, 'auto').text
  } catch (_) {
    return null // 认不出来就当没看见：这一条不是"必须报的失败"，多一层猜不如少一层
  }
  if (!text || text.length > MAX_INTERSTITIAL_CHARS) return null
  const low = text.toLowerCase()
  if (!BLOCK_MARKERS.some((m) => low.includes(m))) return null

  // 话说的是"我们看到的是什么"，不是"对方一定在防我们"：状态码非 200 时说清
  // 是带着状态码被拦的，200 时说清"这一页不是你要的那一页"。
  return {
    kind: 'blocked',
    error: status === 200
      ? '对方返回的是一个人机验证页（不是你要的通知页）—— 这个应用不会绕过它，请手动打开这个地址看看，或者换一个源'
      : `对方拦下了这次访问（HTTP ${status}），给的是一个验证页 —— 这个应用不会绕过它，请手动打开这个地址看看，或者换一个源`
  }
}

/**
 * 抓一个地址，跟着跳转，把**字节**交回来（不解码、不解压）。
 *
 * 这一层只管"把东西取回来"：协议闸门、超时、跳转上限、逐跳复核协议都在这里，
 * 而且是**唯一一份** —— 列表页（要文本）和附件（要字节）都从它出发，
 * 差别只是拿到手之后怎么处理。抄第二份的代价是以后加一条限制只加了一半。
 *
 * @param {any} rawUrl
 * @param {{userAgent?:string, request?:Function, maxBytes?:number}} [o]
 *   request 可注入（单测直接喂假 response）；maxBytes 覆盖上限。
 *   （写成 `= {}` 却不声明形状时，TS 会把解构出来的属性当成"不在 {} 上"。）
 */
async function fetchRaw(rawUrl, { userAgent, request, maxBytes } = {}) {
  const ask = request || defaultRequest
  const cap = Number(maxBytes) > 0 ? Number(maxBytes) : MAX_HTML_BYTES
  let url = String(rawUrl || '')
  let hops = 0

  for (;;) {
    // 协议 + 主机，**每一跳都复核**：location 是对方给的，第一跳合法不代表第二跳合法
    const gate = fetchGateReason(url)
    if (gate) {
      return { ok: false, kind: isFetchableUrl(url) ? 'host' : 'protocol', error: gate }
    }
    let res
    try {
      res = await ask(url, { userAgent, timeoutMs: TIMEOUT_MS, maxBytes: cap })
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

    // 断流（对方中途掐断 / 只发了一半）一律算失败，**不许当成"抓到了"** ——
    // 半截页面能解析、结果是 0 条，界面上与"今天没更新"长得一模一样。
    // 与 truncated 分开：那个是我们自己到量了，页面靠前的部分照样能用。
    if (res.aborted) {
      return {
        ok: false,
        kind: 'network',
        status: res.status,
        error: `连接在读完之前断了（${res.abortReason || '原因不明'}），这一页不完整，没有当成抓取成功`
      }
    }

    const status = res.status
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

    // 10e：被挡住了要说得出是"被挡住了"。放在状态码判断**之前** ——
    // 429、以及"403 后面跟着一张验证页"，都该归到自己那一档，而不是笼统的
    // "对方返回 403"（那句话给不出任何能做的动作）。
    const blocked = blockedReason(status, res.bytes, res.headers)
    if (blocked) return { ok: false, kind: blocked.kind, status, error: blocked.error }

    if (status !== 200) {
      return { ok: false, kind: 'http', status, error: `对方返回 ${status}（不是 200）` }
    }

    return { ok: true, url, status, bytes: res.bytes, headers: res.headers, truncated: !!res.truncated }
  }
}

/**
 * 抓一个列表页 / 详情页，跟着跳转，把最终页面的 HTML **文本**交回来。
 *
 * 失败一律以 `{ ok:false, kind, error }` 返回，**不抛**：
 * 抓不到是这类功能最常见的正常结果（对方站点改了、断网、超时），
 * 界面每一条都得说得出是怎么回事。抛出去就只剩一句笼统的"失败了"。
 *
 * @param {any} rawUrl
 * @param {{encoding?:string, userAgent?:string, request?:Function, maxBytes?:number}} [o]
 * @returns {Promise<Record<string, any>>}
 */
async function fetchPage(rawUrl, { encoding = 'auto', userAgent, request, maxBytes } = {}) {
  const res = await fetchRaw(rawUrl, { userAgent, request, maxBytes })
  if (!res.ok) return res
  const un = uncompress(res.bytes, res.headers, UNCOMPRESS_MAX_HTML)
  if (un.tooLarge) {
    return {
      ok: false,
      kind: 'too-large',
      url: res.url,
      status: res.status,
      error: `这一页解压后超过 ${Math.round(UNCOMPRESS_MAX_HTML / 1024 / 1024)}MB（压缩包里是一份展开后极大的内容），没有当成页面读`
    }
  }
  const body = /** @type {any} */ (un.bytes)
  const { text, encoding: used } = decodeBody(body, res.headers, encoding)
  return {
    ok: true,
    url: res.url,
    status: res.status,
    html: text,
    encoding: used,
    bytes: body.length,
    truncated: !!res.truncated
  }
}

/* ────────────────── 取字节：附件（批次八 · 10d）──────────────────
 *
 * 上面那条路交回的是**解码好的文本**；附件要的是**原始字节** ——
 * 一份 PDF 用 TextDecoder 过一遍再想还原回去是还原不了的。
 *
 * 协议闸门、超时、跳转上限、逐跳复核协议这四件事与 fetchPage 用的是**同一段
 * 循环**（只是这里不解码），不另写一份：这两条路将来要加的是同一类限制，
 * 抄一份就等于以后有一处会漏。
 */

/**
 * 从响应头里猜这份附件叫什么。
 *
 * 学校网站的附件链接常常长这样：`/system/_content/download.jsp?id=12345` ——
 * 地址里**一个扩展名都没有**，真名只在 Content-Disposition 里。不看它的话，
 * 这类附件一律会被当成"没有扩展名"丢掉，而它们恰恰是最常见的那些。
 *
 * 两种写法都认：`filename*=UTF-8''%E9%80%9A...`（RFC 5987，中文名走这个）
 * 和 `filename="通知.pdf"`（老写法，中文常常是乱码 —— 但比没有强）。
 * 名字里带路径分隔符要削掉：它是"建议名"，不是可以指路的东西。
 */
/**
 * @param {any} headers
 * @param {any} url
 */
function filenameFromHeaders(headers, url) {
  const cd = String((headers && (headers['content-disposition'] || headers['Content-Disposition'])) || '')
  const base = (/** @type {any} */ name) => String(name || '').split(/[\\/]/).pop()?.trim() || ''

  const star = /filename\*\s*=\s*([^;]+)/i.exec(cd)
  if (star) {
    const raw = star[1].trim().replace(/^["']|["']$/g, '')
    const m = /^([\w-]+)'([\w-]*)'(.*)$/.exec(raw)
    try {
      const name = base(m ? decodeURIComponent(m[3]) : decodeURIComponent(raw))
      if (name) return name
    } catch (_) { /* 编码坏了就往下走，别在这里抛 */ }
  }
  const plain = /filename\s*=\s*"([^"]*)"|filename\s*=\s*([^;]+)/i.exec(cd)
  if (plain) {
    const name = base(plain[1] != null ? plain[1] : plain[2])
    if (name) return name
  }
  // 最后才看地址：`/files/2026/通知.pdf?x=1` 这种带查询串的，要先切掉查询串
  try {
    const p = decodeURIComponent(new URL(url).pathname)
    return base(p)
  } catch (_) {
    return ''
  }
}

/** 服务端说这是什么类型。地址与 Content-Disposition 都没给出扩展名时，靠它兜底 ——
 *  没有这一步，`/download?id=1` 这类附件会因为"名字里没有扩展名"被白名单拒掉。 */
const EXT_BY_MIME = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/zip': 'zip',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'application/rtf': 'rtf'
}

/** @param {any} headers */
function mimeExt(headers) {
  const ct = String((headers && (headers['content-type'] || headers['Content-Type'])) || '')
  return (/** @type {Record<string, string>} */ (EXT_BY_MIME))[ct.split(';')[0].trim().toLowerCase()] || ''
}

/** 名字里没有扩展名时，用服务端给的类型补一个。补不出来就返回原名（调用方会拒） */
/**
 * @param {any} name
 * @param {any} headers
 */
function withMimeExt(name, headers) {
  if (/\.[A-Za-z0-9]+$/.test(name)) return name
  const ext = mimeExt(headers)
  return ext ? `${name}.${ext}` : name
}

/**
 * 取一份附件的字节。
 *
 * 失败与 fetchPage 同一套形状（`{ ok:false, kind, error }`），另外多一种：
 * `kind:'too-large'` —— 超过上限，我们主动断了连接。这一条必须说得出具体数字，
 * 因为用户能做的下一步（自己去原文页下载）只有在他知道"多大算大"时才成立。
 *
 * @param {any} rawUrl
 * @param {{userAgent?:string, request?:Function, maxBytes?:number}} [o]
 * @returns {Promise<Record<string, any>>}
 */
async function fetchBinary(rawUrl, { userAgent, request, maxBytes = MAX_BINARY_BYTES } = {}) {
  // 走 fetchRaw 而不是 fetchPage：后者交回的是**解码好的文本**，字节与响应头
  // 都在那一步被丢掉了（附件的真名就在响应头里）。这是两条路的分岔点。
  const res = await fetchRaw(rawUrl, { userAgent, request, maxBytes })
  if (!res.ok) return res
  if (res.truncated) {
    return {
      ok: false,
      kind: 'too-large',
      error: `这个附件超过 ${Math.round(MAX_BINARY_BYTES / 1024 / 1024)}MB，没有下载（读了会占满内存，而且下载完也存不进政策库）`
    }
  }
  const un = uncompress(res.bytes, res.headers, UNCOMPRESS_MAX_BINARY)
  if (un.tooLarge) {
    return {
      ok: false,
      kind: 'too-large',
      error: `这个附件解压后超过 ${Math.round(UNCOMPRESS_MAX_BINARY / 1024 / 1024)}MB，没有下载（存不进政策库，也没有必要占这份内存）`
    }
  }
  const body = un.bytes
  const name = withMimeExt(filenameFromHeaders(res.headers, res.url), res.headers)
  return {
    ok: true,
    url: res.url,
    status: res.status,
    bytes: body,
    filename: name,
    contentType: String((res.headers && res.headers['content-type']) || '')
  }
}

/**
 * 这条通道发出去的**全部**请求头（批次八 · 10e）。
 *
 * 「不携带登录态」就落在这里：只有这四个，没有 Cookie、没有 Authorization、
 * 也没有 Referer。而且它不是"记得没带"—— 这个文件走的是 Node 的 http/https，
 * 不是 Electron 的 net/session，所以**这台机器上的 Cookie 罐根本没有被接进来**，
 * 想带也带不上。对一条只读公开页面的通道来说，这比"记得不带"硬得多。
 *
 * User-Agent 如实写着自己是谁，不冒充浏览器：一个自称 Chrome、却不会执行 JS、
 * 也过不了验证码的客户端，只会在对方的日志里留下一条更难看懂的记录 ——
 * 那既没帮上忙，也把"我们是谁"这件事变模糊了。
 * Accept / Accept-Language 是内容协商不是伪装：学校站点的老服务端会按它们
 * 决定回 GBK 还是 UTF-8、回哪一版页面（10a 的编码嗅探就是为这些站点写的）。
 * Accept-Encoding 明说 identity：Node 的 http 不会自动解压，不说清楚就可能
 * 收到 gzip 字节（uncompress 会兜住，但能少绕一圈就少绕）。
 */
/** @param {any} userAgent */
function requestHeaders(userAgent) {
  return {
    'Accept-Encoding': 'identity',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'User-Agent': userAgent || 'EduWorkbench'
  }
}

/** 真的去发这个请求。单测里被换掉，所以它单独一个函数 */
/**
 * @param {any} url
 * @param {{userAgent?:any, timeoutMs?:any, maxBytes?:any}} options
 */
function defaultRequest(url, { userAgent, timeoutMs, maxBytes } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const mod = u.protocol === 'http:' ? http : https
    // F9：结果只落一次。deadline 与 readBody 的回调都要走同一个出口，
    // 否则"超时已 reject、readBody 又 resolve"会变成无人消费的悬挂 promise。
    let settled = false
    const done = (/** @type {any} */ err, /** @type {any} */ val = null) => {
      if (settled) return
      settled = true
      clearTimeout(deadline)
      if (err) reject(err)
      else resolve(val)
    }
    const req = mod.request(u, {
      method: 'GET',
      headers: requestHeaders(userAgent)
    }, (res) => {
      readBody(res, maxBytes).then(({ bytes, truncated, aborted, abortReason }) => {
        done(null, { status: res.statusCode, headers: res.headers, bytes, truncated, aborted, abortReason })
      }).catch((e) => done(e))
    })
    req.setTimeout(timeoutMs, () => {
      const e = /** @type {any} */ (new Error('请求超时'))
      e.code = 'TIMEOUT'
      req.destroy(e)
    })
    // F9：req.setTimeout 是 socket **空闲**超时 —— 对方每 14 秒滴 1 字节就能把
    // 请求无限挂住（timeoutMs 永不触发），这条采集通道就此一直占着。
    // 这里再挂一个绝对 deadline：到点即毁，兑现"整体也给 15 秒"的注释承诺。
    //
    // ⚠️ 这一层**没有并发上限**（审计 D7 订正）：这里原先写的是"并发上限内的采集通道
    // 会被逐个拖死"，而本文件与调度侧都没有在途计数或排队实现 —— 那么写会让读者
    // 以为多了一层保护。真实的边界来自调用方：核查源是**逐个 await** 的
    // （renderer 的 feeds/runCheck 里就是 `for (const s of sources) await …`），
    // 附件归档与预览也是一次一个，所以实际并发度是 1；真正兜住"慢滴"的是这个 deadline。
    const deadline = setTimeout(() => {
      const e = /** @type {any} */ (new Error('请求超时（总时长到点，对方疑似慢滴挂住连接）'))
      e.code = 'TIMEOUT'
      req.destroy(e)
      done(e)
    }, timeoutMs)
    req.on('error', (e) => done(e))
    req.end()
  })
}

/**
 * 注册 `feeds:fetch`（取文本）与 `feeds:fetchBinary`（取字节）。
 *
 * 来源校验用**共用那一份**（trust.js 的 assertTrusted）：这两条通道会主动向
 * 外部地址发请求，是这个应用里少数几个"能对外说话"的面，不该自己另写一套判定。
 *
 * 两条通道、两个名字，而不是给 fetch 加一个 `binary: true` 开关：
 * 返回值形状完全不同（`html` vs `bytes`），一个布尔量会让调用方那边
 * 凭一个字段猜自己拿到的是什么。分开发，类型就是名字里写着的那个。
 *
 * 依赖写成**一条内联形状**：原先只写了一条 `@param {object} [netGuard]`，而函数收的是
 * 一个对象 —— TS 报「解构参数不能标可选」（TS2463），`ipcMain` 也成了"不存在的属性"。
 * 另外说明**不要以「开头**：带方括号的参数名之后紧跟全角左括号会报 TS1127。
 *
 * @param {{ipcMain:{handle:(channel:string, fn:Function)=>void}, assertTrusted:Function,
 *   userAgent?:string, request?:Function, netGuard?:any}} o
 *   netGuard 是联网开关（批次八 · 8B）。闸门放在**这两个 handler 里、不放 fetchRaw**：
 *   fetchRaw 是单测直接喂假 response 的地方（readBody 的断流分岔点就在那儿），
 *   把开关塞进去会让那些用例全都要先造一个开关。
 */
function registerFeedsIpc({ ipcMain, assertTrusted, userAgent, request, netGuard = null }) {
  /** 关着就拒。形状沿用 fetcher 自己的 `{ok:false, kind, error}`（见 fetchRaw 的返回） */
  function refuse() {
    if (!netGuard) return null
    const r = netGuard.refuseIfOff('feed')
    return r ? { ok: false, kind: 'net-off', error: r.error } : null
  }

  ipcMain.handle('feeds:fetch', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event, 'feeds:fetch')
    const blocked = refuse()
    if (blocked) return blocked
    const p = payload || {}
    const encoding = ENCODINGS.has(String(p.encoding)) ? String(p.encoding) : 'auto'
    return fetchPage(p.url, { encoding, userAgent, request })
  })

  ipcMain.handle('feeds:fetchBinary', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event, 'feeds:fetchBinary')
    const blocked = refuse()
    if (blocked) return blocked
    const p = payload || {}
    return fetchBinary(p.url, { userAgent, request })
  })
}

module.exports = {
  registerFeedsIpc,
  // 下面几个导出是为了单测：解码与编码嗅探是整条链上最容易默默出错的一步，
  // 而它恰好是纯的 —— 没有理由不把它钉住
  fetchPage,
  fetchBinary,
  fetchRaw,
  detectCharset,
  decodeBody,
  isFetchableUrl,
  // C3：主机闸门与解压闸门都是**判规则**的那一类，没有理由不钉住
  hostBlockReason,
  uncompress,
  // 断流那一半全在 readBody 里（truncated 与 aborted 的分岔点），
  // 它只吃一个 EventEmitter 形状的响应对象，所以可以真喂给它一串事件
  readBody,
  UNCOMPRESS_MAX_HTML,
  UNCOMPRESS_MAX_BINARY,
  filenameFromHeaders,
  withMimeExt,
  // 10e：这一份头是"不携带登录态"那句话的实体，所以它自己也要被钉住 ——
  // 名字单列出来，测的才是应用真的在用的那一个对象
  requestHeaders,
  BLOCK_MARKERS,
  MAX_INTERSTITIAL_CHARS,
  MAX_INTERSTITIAL_BYTES,
  // M16：拦截页识别是"判规则"的一类，而且它那条"先字节后解码"的顺序
  // 只能在函数内部被验证（外面看不出主进程有没有白白解出一份 64M 的串）
  blockedReason,
  MAX_HTML_BYTES,
  MAX_BINARY_BYTES,
  MAX_REDIRECTS,
  TIMEOUT_MS
}
