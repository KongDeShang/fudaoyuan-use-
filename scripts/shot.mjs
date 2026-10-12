// scripts/shot.mjs —— 给 UI 改动留一份**能看的**截图（我看不了图片，靠这个闭环）。
// 用法：node scripts/shot.mjs [输出目录]   默认写进 %TEMP%\edu-shots
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const electronPath = require('electron')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const DEV = 'http://localhost:5173'
const outDir = process.argv[2] || path.join(os.tmpdir(), 'edu-shots')
fs.mkdirSync(outDir, { recursive: true })

async function up (t = 1500) { try { const r = await fetch(DEV, { signal: AbortSignal.timeout(t) }); return r.status < 500 } catch (_) { return false } }
let vite = null
if (!(await up())) {
  vite = spawn(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')], { cwd: root, stdio: 'ignore' })
  const dl = Date.now() + 60000
  while (Date.now() < dl && !(await up())) await sleep(500)
}
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-shot-'))
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE
const child = spawn(electronPath, [root, '--user-data-dir=' + ud, '--remote-debugging-port=9333'], { env, stdio: ['ignore', 'pipe', 'pipe'] })

let wsUrl = null
const dl = Date.now() + 40000
while (Date.now() < dl && !wsUrl) {
  try {
    const list = await (await fetch('http://127.0.0.1:9333/json/list')).json()
    const page = list.find((t) => t.type === 'page' && /5173/.test(t.url || ''))
    if (page) wsUrl = page.webSocketDebuggerUrl
  } catch (_) {}
  if (!wsUrl) await sleep(500)
}
if (!wsUrl) { console.log('拿不到 CDP 端点'); process.exit(1) }
const ws = new WebSocket(wsUrl)
let seq = 0
const pending = new Map()
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } })
await new Promise((r) => ws.addEventListener('open', r))
const send = (method, params = {}) => new Promise((res) => { const i = ++seq; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })) })
const evalx = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined }
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
for (let i = 0; i < 60; i++) { if (await evalx("!!(document.querySelector('#app') && document.querySelector('#app').children.length)")) break; await sleep(500) }
await sleep(1500)

const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' })
  const p = path.join(outDir, name + '.png')
  fs.writeFileSync(p, Buffer.from(r.result.data, 'base64'))
  console.log('  拍了 ' + name)
}

// 载入示例数据（这样界面里有真实内容可看）
await evalx(`(() => { const b = [...document.querySelectorAll('button')].find(x => /示例|演示/.test(x.textContent || '')); if (b) b.click() })()`)
await sleep(7000)
await evalx("document.body.click()")
await sleep(500)

// 进 AI 助手
await evalx(`(() => { const el = [...document.querySelectorAll('.nav-item')].find(x => /AI|助手|问答/.test(x.textContent || '')); if (el) el.click() })()`)
await sleep(2500)
await shot('1-ai-empty')

// 提问（走真实链路：打字 → 发送）
const typed = await evalx(`(() => {
  // AI 面板里可能有多个输入框（搜索、备注…）：取**最后一个可见的**，那是底部输入条
  const cands = [...document.querySelectorAll('textarea, input[type=text], input:not([type]), [contenteditable=true]')].filter((x) => x.getBoundingClientRect().width > 0)
  const el = cands[cands.length - 1]
  if (!el) return false
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, '这个月考勤怎么样')
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.focus()
  return true
})()`)
console.log('  输入框写入：' + typed)
await sleep(400)
await evalx(`(() => { const b = [...document.querySelectorAll('button')].find(x => /发送/.test(x.textContent || '') || /发送/.test(x.getAttribute('aria-label') || '')); if (b) { b.click(); return } const el = document.activeElement; if (el) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })()`)
await sleep(900)
await shot('2-ai-asking')
await sleep(3500)
await shot('3-ai-answer')

console.log('输出目录：' + outDir)
try { ws.close() } catch (_) {}
try { child.kill() } catch (_) {}
if (vite) { try { spawn('taskkill', ['/pid', String(vite.pid), '/T', '/F'], { stdio: 'ignore' }) } catch (_) {} }
process.exit(0)
