// @ts-check
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'

/**
 * 三页 × 深浅色的视觉回归快照（v2.5.3 批次 H）。
 *
 * 用法：
 *   node scripts/visual-snapshot.mjs --update   刷新基线
 *   node scripts/visual-snapshot.mjs            当前渲染与基线比对，不一致则退出码 1
 *
 * 只做"逐字节是否一致"：同一台机器、同一版 Chrome 下，相同的渲染应得到相同的
 * PNG。这是"把好不好看钉进 git"的第一步，不放进 `npm run verify`（依赖本机 Chrome，
 * 换字体 / 换机器会有差异），作为可选门禁 `npm run visual:check`。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(root, 'tests', 'visual-baseline')
const MANIFEST = join(OUT_DIR, 'manifest.json')
const UPDATE = process.argv.includes('--update')
const DEV_ORIGIN = 'http://127.0.0.1:5173'
const CUSTOM_WIDTH = Number(process.env.VISUAL_WIDTH) || 0
const CUSTOM_HEIGHT = Number(process.env.VISUAL_HEIGHT) || 0
const CUSTOM_SUFFIX = String(process.env.VISUAL_SUFFIX || '')
const PAGE_FILTER = String(process.env.VISUAL_PAGES || '')
  .split(',')
  .map(name => name.trim())
  .filter(Boolean)
/**
 * 默认同时检查普通桌面与宽屏。显式传 VISUAL_WIDTH/HEIGHT 时只跑那一档，
 * 方便临时定位某个断点；正式门禁应保留两档。
 */
const VIEWPORTS = CUSTOM_WIDTH && CUSTOM_HEIGHT
  ? [{ width: CUSTOM_WIDTH, height: CUSTOM_HEIGHT, suffix: CUSTOM_SUFFIX }]
  : [
      { width: 1366, height: 960, suffix: '' },
      { width: 1920, height: 1080, suffix: '-wide' }
    ]
const WINDOW_WIDTH = Math.max(...VIEWPORTS.map(v => v.width))
const WINDOW_HEIGHT = Math.max(...VIEWPORTS.map(v => v.height))
/** 出错时也要收掉 spawn 出来的进程，免得留一串孤儿 vite / Chrome 占端口 */
let CHILD = null
let VITE = null

const ALL_PAGES = [
  // 本项目是 hash 路由（createWebHashHistory），全页加载要带 #/ 才能落到对应页面
  ['home', '/#/home', '.home-view'],
  ['tasks', '/#/tasks', '.schedule-layout'],
  ['ai', '/#/ai', '.ai-view'],
  // v2.5.6：语义色/标签形态与设置页 IA 改动的四页也纳入基线
  ['dorm', '/#/dorm', '.dorm-view'],
  ['leave', '/#/leave', '.leave-view'],
  ['psych', '/#/psych', '.psych-view'],
  ['settings', '/#/settings', '.settings-view'],
  ['settings-security', '/#/settings?tab=security', '.settings-view'],
  ['settings-ai', '/#/settings?tab=ai', '.settings-view'],
  ['settings-data', '/#/settings?tab=data', '.settings-view'],
  ['settings-about', '/#/settings?tab=support', '.settings-view'],
  ['settings-reset', '/#/settings?tab=reset', '.settings-view'],
  ['import-center', '/#/import-center', '.import-center-view'],
  // T1-E3：把日常最常用的 8 个列表页也纳入浅色/深色基线
  ['students', '/#/students', '.students-view'],
  ['scores', '/#/scores', '.scores-view'],
  ['talks', '/#/talks', '.talks-view'],
  ['attendance', '/#/attendance', '.attendance-view'],
  ['policy', '/#/policy', '.policy-view'],
  ['comp', '/#/comp', '.comp-view'],
  ['graduate', '/#/graduate', '.graduate-view'],
  ['focus', '/#/focus', '.focus-view'],
  // T2-A4：其余常用栏目一并纳入浅色/深色、常规/宽屏基线
  ['finance', '/#/finance', '.finance-view'],
  ['honor', '/#/honor', '.honor-view'],
  ['reviews', '/#/reviews', '.reviews-view'],
  ['discipline', '/#/discipline', '.discipline-view'],
  ['safety', '/#/safety', '.safety-view'],
  ['party', '/#/party', '.party-view'],
  ['org', '/#/org', '.org-view'],
  ['pcontact', '/#/pcontact', '.pcontact-view'],
  ['stay', '/#/stay', '.stay-view'],
  ['warnhelp', '/#/warnhelp', '.warnhelp-view'],
  ['timetable', '/#/timetable', '.timetable-view'],
  ['meeting', '/#/meeting', '.meeting-view'],
  ['logs', '/#/logs', '.logs-view'],
  ['health', '/#/health', '.health-view'],
  ['help', '/#/help', '.help-view']
]
const PAGES = PAGE_FILTER.length
  ? ALL_PAGES.filter(([name]) => PAGE_FILTER.includes(name))
  : ALL_PAGES
const THEMES = ['light', 'dark']
/** 单个像素各通道允许的误差；超过它才算"这一像素变了" */
const PIXEL_TOLERANCE = 3
/** 允许的差异像素占比上限（字体抗锯齿在极端情况下会抖几像素） */
const DIFF_RATIO_LIMIT = 0.005

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function originUp(timeoutMs = 2000) {
  try {
    const res = await fetch(DEV_ORIGIN, { signal: AbortSignal.timeout(timeoutMs) })
    return res.status < 500
  } catch (_) {
    return false
  }
}

function killTree(child) {
  if (!child) return
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else child.kill()
  } catch (_) { /* 已退出就算了 */ }
}

async function ensureDevServer() {
  if (await originUp()) return null
  const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  const vite = spawn(process.execPath, [viteBin, '--host', '127.0.0.1'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    if (await originUp(1500)) return vite
    await sleep(500)
  }
  killTree(vite)
  return null
}

function findChrome() {
  const cands = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  ].filter(Boolean)
  return cands.find((p) => existsSync(p)) || null
}

/** 最小 PNG 解码（仅支持 Chrome 截图的 RGBA 8bit），返回逐像素 RGBA */
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('不是 PNG')
  let pos = 8
  let width = 0
  let height = 0
  let colorType = 6
  const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const data = buf.slice(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = buf.readUInt32BE(pos + 8)
      height = buf.readUInt32BE(pos + 12)
      colorType = buf[pos + 17]
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
    pos += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const bpp = colorType === 2 ? 3 : 4   // Chrome 截图常见是 RGB(2) 或 RGBA(6)
  const stride = width * bpp
  const out = Buffer.alloc(height * stride)
  let src = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[src++]
    const prevRow = out.slice((y - 1) * stride, y * stride)
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0
      const b = y > 0 ? prevRow[x] : 0
      const c = (x >= bpp && y > 0) ? prevRow[x - bpp] : 0
      let v = raw[src++]
      if (filter === 1) v = (v + a) & 255
      else if (filter === 2) v = (v + b) & 255
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        const pr = pa <= pb && pa <= pc ? a : (pb <= pc ? b : c)
        v = (v + pr) & 255
      }
      out[y * stride + x] = v
    }
  }
  return { width, height, bpp, pixels: out }
}

/** 两帧的差异像素占比；尺寸不同直接判为 1 */
function diffRatio(prev, curr) {
  if (!prev || prev.width !== curr.width || prev.height !== curr.height) return 1
  let diff = 0
  const total = prev.pixels.length
  const bpp = prev.bpp
  for (let i = 0; i < total; i += bpp) {
    if (Math.abs(prev.pixels[i] - curr.pixels[i]) > PIXEL_TOLERANCE ||
        Math.abs(prev.pixels[i + 1] - curr.pixels[i + 1]) > PIXEL_TOLERANCE ||
        Math.abs(prev.pixels[i + 2] - curr.pixels[i + 2]) > PIXEL_TOLERANCE) diff++
  }
  return diff / (total / bpp)
}

async function jsonAt(url, options) {
  const res = await fetch(url, options)
  return res.json()
}

async function main() {
  const chrome = findChrome()
  if (!chrome) {
    console.error('✗ 找不到 Chrome/Edge，请设置 CHROME_PATH 或安装 Chrome')
    process.exit(1)
  }
  const vite = await ensureDevServer()
  VITE = vite
  if (!vite && !(await originUp())) {
    console.error('✗ dev server 起不来，无法截图')
    process.exit(1)
  }

  const profile = join(process.env.TEMP || '/tmp', `edu-visual-${Date.now()}`)
  const port = 9300 + Math.floor(Math.random() * 400)
  const child = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    `--window-size=${WINDOW_WIDTH},${WINDOW_HEIGHT}`, 'about:blank'
  ], { stdio: 'ignore' })
  CHILD = child

  let version = null
  for (let i = 0; i < 50 && !version; i++) {
    try { version = await jsonAt(`http://127.0.0.1:${port}/json/version`) } catch (_) {}
    if (!version) await sleep(100)
  }
  if (!version) {
    killTree(child); killTree(vite)
    console.error('✗ Chrome DevTools 端点起不来')
    process.exit(1)
  }

  const target = await jsonAt(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  let seq = 0
  const pending = new Map()
  const events = []
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) pending.get(m.id)(m)
    else events.push(m)
  }
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })

  const send = (method, params = {}) => {
    const id = ++seq
    ws.send(JSON.stringify({ id, method, params }))
    return new Promise((r) => pending.set(id, r))
  }
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    // 页面刚 reload 时执行上下文会短暂销毁，CDP 可能回一个没有 result 的错误帧；
    // 对轮询型调用（等元素出现）这应当当作"还没就绪"，而不是让整轮截图失败。
    if (!r || !r.result) return undefined
    if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails))
    return r.result.result.value
  }
  /** 等到**这一页的根元素**真的挂出来：路由视图是懒加载 chunk，不能只等外壳 */
  const waitAppMounted = async (selector, timeout = 30000) => {
    const t0 = Date.now()
    while (Date.now() - t0 < timeout) {
      const mounted = await evalJs(`!!document.querySelector(${JSON.stringify(selector)})`)
      if (mounted) return
      await sleep(200)
    }
    const diag = await evalJs(`JSON.stringify({ href: location.href, text: document.body?.innerText?.slice(0, 120) })`)
    throw new Error(`应用没有在超时内挂载出来（${selector}）：${diag}`)
  }
  /** 等到某个元素消失（开机动画 BootSplash 是盖在应用上的全屏层） */
  const waitGone = async (selector, timeout = 15000) => {
    const t0 = Date.now()
    while (Date.now() - t0 < timeout) {
      const gone = await evalJs(`!document.querySelector(${JSON.stringify(selector)})`)
      if (gone) return
      await sleep(200)
    }
    throw new Error(`元素一直没消失：${selector}`)
  }
  /**
   * 视觉回归跑的是浏览器 dev 模式，没有主进程 lock.json：
   * 首次运行会先落在一屏「设置界面锁」，跳过之后又是「首次引导」。
   * 这两层都不是被测页面，必须先走完，否则截到的是锁屏。
   *
   * 只点明确的"跳过"按钮，不伪造 onboarded 状态，也不改应用代码。
   */
  const passStartupGate = async (timeout = 15000) => {
    const t0 = Date.now()
    let clearStreak = 0
    while (Date.now() - t0 < timeout) {
      const state = await evalJs(`(() => {
        const findButton = (root, text) =>
          [...root.querySelectorAll('button')].find(b => String(b.textContent || '').includes(text))
        const lock = document.querySelector('.lock')
        if (lock) {
          const skip = findButton(lock, '跳过') || findButton(lock, '进入工作台')
          if (!skip) return 'lock-wait'
          skip.click()
          return 'lock'
        }
        const onboarding = document.querySelector('.ob')
        if (onboarding) {
          const skip = findButton(onboarding, '跳过引导') || findButton(onboarding, '开始使用')
          if (!skip) return 'onboarding-wait'
          skip.click()
          return 'onboarding'
        }
        return 'clear'
      })()`)
      if (state === 'clear') {
        clearStreak += 1
        // 启动门控先渲染静态遮罩，锁屏是异步状态回来后才挂上的：
        // 单次"没看到遮罩"可能是中间态，连续三次都没有才认为真的进了应用。
        if (clearStreak >= 3) return
      } else {
        clearStreak = 0
      }
      await sleep(220)
    }
    throw new Error('启动遮罩一直没走完（锁屏或首次引导）')
  }

  await send('Page.enable')
  await send('Runtime.enable')
  const firstViewport = VIEWPORTS[0]
  await send('Page.setDeviceMetricsOverride', {
    width: firstViewport.width,
    height: firstViewport.height,
    deviceScaleFactor: 1,
    mobile: false
  })
  /**
   * 固定截图时钟。
   *
   * 欢迎语（早上好/下午好/晚上好）和部分“今天/本周”演示数据都读当前时间；
   * 同一个页面在不同小时截图会天然不同，视觉回归就会误报。
   * 这里在页面脚本执行前替换 Date，只影响截图进程，不影响真实应用。
   */
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const RealDate = Date
      const FIXED = new RealDate('2026-10-19T10:00:00+08:00').getTime()
      class FixedDate extends RealDate {
        constructor(...args) {
          if (args.length === 0) super(FIXED)
          else super(...args)
        }
        static now() { return FIXED }
      }
      window.Date = FixedDate
    })()`
  })

  // 预热一次：Vite 首次冷启动要现编译整个模块图，这里先让首页真正挂出来
  // （否则第一张截图就可能落在"还没编译完"的空白上）
  await send('Page.navigate', { url: DEV_ORIGIN + '/#/home' })
  await waitAppMounted('.home-view', 120000)
  await waitGone('.boot', 15000)
  await passStartupGate()
  await waitGone('.boot', 15000)

  const results = []
  for (const viewport of VIEWPORTS) {
    await send('Page.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: false
    })
    for (const [pageName, path, selector] of PAGES) {
      for (const theme of THEMES) {
        await send('Page.navigate', { url: DEV_ORIGIN + path })
        await waitAppMounted(selector, 60000)
        // 写主题偏好后整页重载：theme-init.js 在应用启动前就把 .dark 打好，
        // 比事后手动 toggle 可靠（应用自己的共享状态不会因此脱节）
        await evalJs(`localStorage.setItem('edu-workbench:theme-pref', ${JSON.stringify(theme)}); true`)
        await send('Page.reload')
        await waitAppMounted(selector, 60000)
        await waitGone('.boot', 15000)
        await passStartupGate()
        await waitGone('.boot', 15000)
        // 关掉动画与过渡：截图只对"静态成品"，不对某一帧动画 —— 否则同页两次截图都不同
        await evalJs(`(() => { const s = document.createElement('style'); s.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}[data-visual-mask]{visibility:hidden!important}.notify-badge .el-badge__content{visibility:hidden!important}'; document.head.appendChild(s); return true })()`)
        /**
         * 等字体与图片都就位再截。
         *
         * 实测：只等 300ms 时，**每轮的第一张截图**（home-light）会偶发与基线差 20%+ ——
         * 原因是本轮用的是全新的 Chrome profile，Web 字体还在下载/替换，文字先用
         * 回退字体排了一遍。后面的页面复用同一份缓存就没问题，于是错误看起来
         * 只落在第一张图上，非常像"这一页真的变了"。字体 ready 是浏览器给的
         * 权威信号，等它比加长 sleep 稳。
         */
        await evalJs(`(async () => {
          if (document.fonts && document.fonts.ready) await document.fonts.ready
          await Promise.all([...document.images].map(img => img.complete ? true : new Promise(r => {
            img.addEventListener('load', r, { once: true })
            img.addEventListener('error', r, { once: true })
          })))
          return true
        })()`)
        await sleep(300)
        const shot = await send('Page.captureScreenshot', { format: 'png' })
        const buf = Buffer.from(shot.result.data, 'base64')
        results.push({
          pageName,
          theme,
          suffix: viewport.suffix,
          viewport: `${viewport.width}x${viewport.height}`,
          buf
        })
      }
    }
  }

  ws.close()
  killTree(child)
  killTree(vite)
  try { rmSync(profile, { recursive: true, force: true }) } catch (_) {}

  mkdirSync(OUT_DIR, { recursive: true })
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  let manifest = null
  try { manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) } catch (_) { /* 首次没有 manifest */ }
  if (!UPDATE) {
    if (!manifest) console.warn('[visual] 没有 tests/visual-baseline/manifest.json，建议先跑 --update')
    else if (manifest.version !== pkg.version) {
      console.warn('[visual] 基线版本 ' + manifest.version + ' 与 package.json ' + pkg.version + ' 不一致（确认是否要刷新基线）')
    }
  }

  const changed = []
  for (const r of results) {
    const name = `${r.pageName}-${r.theme}${r.suffix}.png`
    const file = join(OUT_DIR, name)
    if (UPDATE) {
      writeFileSync(file, r.buf)
      console.log(`已更新基线 ${name}（${r.viewport}）`)
      continue
    }
    if (!existsSync(file)) {
      changed.push(`${name}（没有基线）`)
      continue
    }
    const ratio = diffRatio(decodePng(readFileSync(file)), decodePng(r.buf))
    if (ratio > DIFF_RATIO_LIMIT) changed.push(`${name}（差异 ${(ratio * 100).toFixed(2)}%）`)
  }

  if (UPDATE) {
    let commit = ''
    try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim() } catch (_) { /* 非 git 工作区 */ }
    writeFileSync(MANIFEST, JSON.stringify({
      version: pkg.version,
      commit,
      capturedAt: new Date().toISOString(),
      // 定向刷新时不能把 manifest 缩成只含本轮页面；
      // 清单描述的是完整基线集合，不是本次截图范围。
      pages: ALL_PAGES.map((p) => p[0]),
      viewports: VIEWPORTS.map((v) => v.width + 'x' + v.height),
      themes: THEMES
    }, null, 2) + '\n')
    console.log('══ 基线已刷新（manifest 已更新）══')
  } else if (changed.length) {
    console.error('✗ 这些页面的渲染与基线不一致：', changed.join('、'))
    console.error('   确属有意改动时，跑 node scripts/visual-snapshot.mjs --update 刷新基线')
    process.exit(1)
  } else {
    console.log(`══ 视觉回归通过（${results.length} 张快照与基线一致）══`)
  }
}

main().catch((e) => {
  killTree(CHILD)
  killTree(VITE)
  console.error(e)
  process.exit(1)
})
