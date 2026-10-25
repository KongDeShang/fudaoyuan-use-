const ENDL = String.fromCharCode(10)
/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * Electron 冒烟自检的执行器（第 5 期 · E2E 第一步）。
 *
 * 依次**启动两次**应用（同一个 userData 目录）：
 *   · 第一次（EDU_SMOKE=1）写一枚记号，并断言渲染层真的渲染出了东西；
 *   · 第二次（EDU_SMOKE=2）读回那枚记号 —— 这就是「关掉再打开，数据还在」。
 *
 * 为什么单独一个脚本、不进 npm test：
 * 它会**真的开一个窗口**、要几秒到几十秒，还可能因为环境（无显示、缺运行库）失败。
 * 把它塞进那 226 个文件的单元套件里，只会让整个套件变得又慢又脆。
 * 用法：npm run smoke（发版前跑）。退出码：两次都过 = 0，否则 1。
 */
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const optionValue = (name) => {
  const prefix = `${name}=`
  const hit = argv.find(arg => arg.startsWith(prefix))
  return hit ? hit.slice(prefix.length) : ''
}
const strictPackage = argv.includes('--strict-package')
const stageTemp = argv.includes('--stage-temp')
const expectedTitle = optionValue('--expect-title')
/**
 * 探测目标：优先**打包产物**（那才是用户拿到的东西），没有就打开发模式。
 *
 * 为什么要分成两种：主进程里 `app.isPackaged ? loadFile(dist) : loadURL(devOrigin)` ——
 * 非打包启动时它连的是 vite dev server，**没有 dev server 就是一片空白**，
 * 于是所有检查假失败（第一版正是如此：渲染 0 字符、localStorage 拒绝访问）。
 */
function packagedExe () {
  // 输出目录可以指定：默认 `release/win-unpacked`（正式打包的落点）。
  // 也可以给别的（例如 `release-rebuild/win-unpacked`）——那样能在**不动正式产物**的前提下
  // 验一份全新的包。用法：`npm run smoke -- release-rebuild` 或 EDU_PACKAGE_DIR=… 
  const positional = argv.filter(arg => !arg.startsWith('--'))
  const outDir = positional[0] || process.env.EDU_PACKAGE_DIR || 'release'
  const dir = path.join(path.isAbsolute(outDir) ? outDir : path.join(root, outDir), 'win-unpacked')
  try {
    const exe = fs.readdirSync(dir).find(f => f.toLowerCase().endsWith('.exe'))
    return exe ? path.join(dir, exe) : null
  } catch (_) {
    return null
  }
}

async function originUp (timeoutMs = 2000) {
  try {
    const res = await fetch(DEV_ORIGIN, { signal: AbortSignal.timeout(timeoutMs) })
    return res.status < 500
  } catch (_) {
    return false
  }
}

/**
 * 关掉临时起的 dev server。
 *
 * Windows 上 `child.kill()` 只结束**自己那个**进程，vite 下的 esbuild 等子进程会留下来
 * 继续占着 5173 端口 —— 上一次自检的残留会让下一次误以为"已经有人起好了"。
 * taskkill /T 连子进程一起收。
 */
function killTree (child) {
  if (!child) return
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else child.kill()
  } catch (_) { /* 已经退了就算了 */ }
}
/** 开发模式下没有 dev server 就自己起一个（跑完再关）。起不来返回 null。 */
async function ensureDevServer () {
  if (await originUp()) return null
  console.log('（没检测到 ' + DEV_ORIGIN + '，临时起一个 vite dev server）')
  // 直接调 vite 的入口，不走 npm：Windows 上 `npm` 得配 shell:true，而 node 会为此报
  // DEP0190（args 未转义）—— 一条与本次自检无关的噪声警告，够让人误以为自检出错了。
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  const vite = spawn(process.execPath, [viteBin], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    if (await originUp(1500)) return vite
    await sleep(500)
  }
  killTree(vite)
  return null
}
/** electron 包在 Node 侧导出的是**二进制路径**，不是模块 —— 这是官方的取法 */
const electronPath = require('electron')

/** 开发模式下主进程会加载这个地址（见 src/main/index.js 的 DEV_ORIGIN） */
const DEV_ORIGIN = process.env.EDU_SMOKE_ORIGIN || 'http://localhost:5173'
const PER_PHASE_TIMEOUT = 90000
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

async function launch (phase, dir, extraEnv, target = {}) {
  const reportPath = path.join(dir, 'smoke.json')
  try { fs.unlinkSync(reportPath) } catch (_) {}
  const env = { ...process.env, ...extraEnv }
  // 必须删掉 ELECTRON_RUN_AS_NODE —— 这是本轮最容易误判的一个坑：
  // 跑在 Electron 系 IDE（VS Code / Trae / DSH 自己）里时，外层会给子进程设上它，
  // 于是 electron.exe 会以**纯 Node** 跑起来：主进程里 app 是 undefined，
  // 报错却像「Electron 没装好」（Cannot read properties of undefined (reading 'isPackaged')）。
  // 这个变量在外层环境里根本看不见，只有把它删掉才拿得到真正的 Electron 运行时。
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(target.exe || electronPath, target.args || [root, '--user-data-dir=' + dir, '--no-sandbox'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let out = ''
  child.stdout.on('data', d => { out += String(d) })
  child.stderr.on('data', d => { out += String(d) })
  const exited = new Promise(resolve => child.on('exit', (code) => resolve(code)))

  let report = null
  const deadline = Date.now() + PER_PHASE_TIMEOUT
  while (Date.now() < deadline) {
    if (fs.existsSync(reportPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
        // 目录是复用的，必须确认拿到的是**这一阶段**写的那份
        if (parsed && String(parsed.phase) === String(phase)) { report = parsed; break }
      } catch (_) { /* 写一半，下一轮再读 */ }
    }
    await sleep(300)
  }
  // 报告到手后让进程自己退（主进程里 300ms 后 app.quit()）；赖着不走就杀
  const exitedInTime = await Promise.race([exited, sleep(8000).then(() => 'timeout')])
  if (exitedInTime === 'timeout') {
    try { child.kill() } catch (_) {}
    await sleep(500)
  }
  return { report, out }
}

// 当前 Windows 受限环境禁止 Electron 子进程写系统临时目录；放到工作区并由结尾清理。
const dir = fs.mkdtempSync(path.join(root, '.smoke-'))
const marker = 'smoke-' + Date.now()
let failed = 0
console.log('冒烟目录：' + dir)

const detectedExe = packagedExe()
let exe = detectedExe
let stagedPackageRoot = ''
if (exe && stageTemp) {
  try {
    stagedPackageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-smoke-package-'))
    const stagedUnpacked = path.join(stagedPackageRoot, 'win-unpacked')
    fs.cpSync(path.dirname(exe), stagedUnpacked, { recursive: true })
    exe = path.join(stagedUnpacked, path.basename(exe))
    console.log('为保证临时安装器/可执行文件能运行，已复制到系统临时目录：' + stagedPackageRoot)
  } catch (error) {
    console.log('x 复制打包产物到系统临时目录失败：' + ((error && error.message) || String(error)))
    process.exit(1)
  }
}
let target = {}
let vite = null
async function useDevMode (why) {
  console.log(why)
  target = {}
  vite = await ensureDevServer()
  if (!vite && !(await originUp())) {
    console.log('x dev server 起不来，也没人先起它 —— 无法验证渲染层')
    process.exit(1)
  }
}

if (exe) {
  console.log('目标：打包产物 ' + exe)
  target = { exe, args: ['--user-data-dir=' + dir] }
} else {
  if (strictPackage) {
    console.log('x 严格打包验证没找到 release/win-unpacked 下的 exe')
    process.exit(1)
  }
  await useDevMode('目标：开发模式（没找到 release/win-unpacked —— 想验打包产物就先 npm run electron:build）')
}

console.log('')
console.log('## 第一次启动（写入 + 断言渲染）')
let first = await launch('1', dir, { EDU_SMOKE: '1', EDU_SMOKE_MARKER: marker }, target)
if (!first.report && exe) {
  // 打包产物对自检没有回应 = 它比这份代码旧（这正是「打包后不是新代码」本身）。
  // 与其报一句看不懂的失败，不如说清原因并**回退到开发模式**把后面几项验完。
  let mtime = ''
  try { mtime = fs.statSync(exe).mtime.toISOString() } catch (_) {}
  if (strictPackage) {
    console.log('  ! 严格打包验证不会回退到开发服务器（产物构建于 ' + mtime + '）')
  } else {
    await useDevMode('  ! 打包产物没有回应自检（构建于 ' + mtime + '）—— 它比这份代码旧。')
    first = await launch('1', dir, { EDU_SMOKE: '1', EDU_SMOKE_MARKER: marker }, target)
  }
}
if (!first.report) {
  failed += 1
  console.log('  x 没拿到报告（应用没起来或没写出来）')
  console.log('    输出尾部：')
  console.log(first.out.split(ENDL).slice(-8).join(ENDL))
} else {
  const c = first.report.checks || {}
  console.log('  渲染层渲染出 ' + c.appHtmlLength + ' 字符，标题「' + c.title + '」')
  console.log('  ' + (c.rendered ? 'OK' : 'NO') + ' 渲染出内容（不是白窗口）')
  console.log('  ' + (c.wroteMarker ? 'OK' : 'NO') + ' 存储可写')
  if (!c.rendered || !c.wroteMarker) failed += 1
  if (expectedTitle && c.title !== expectedTitle) {
    failed += 1
    console.log(`  x 标题不符合当前产品：实际「${c.title}」，期望「${expectedTitle}」`)
  }
  if (first.report.error) console.log('  ! ' + first.report.error)
}

console.log('')
console.log('## 第二次启动（同一个 userData 目录，断言持久化）')
const second = await launch('2', dir, { EDU_SMOKE: '2', EDU_SMOKE_EXPECT: marker }, target)
if (!second.report) {
  failed += 1
  console.log('  x 没拿到报告')
  console.log('    输出尾部：')
  console.log(second.out.split(ENDL).slice(-8).join(ENDL))
} else {
  const c = second.report.checks || {}
  console.log('  重启后读到：' + JSON.stringify(c.got))
  console.log('  ' + (c.persisted ? 'OK' : 'NO') + ' 数据在重启后还在')
  if (!c.persisted) failed += 1
  if (expectedTitle && c.title !== expectedTitle) {
    failed += 1
    console.log(`  x 重启后标题不符合当前产品：实际「${c.title}」，期望「${expectedTitle}」`)
  }
  if (second.report.error) console.log('  ! ' + second.report.error)
}


killTree(vite)
const versions = (first.report && first.report.versions) || (second.report && second.report.versions) || {}
console.log('')
console.log('Electron ' + versions.electron + ' · Chromium ' + versions.chrome)
if (process.env.EDU_SMOKE_KEEP === '1') console.log('（按 EDU_SMOKE_KEEP=1 保留了目录）')
else { try { fs.rmSync(dir, { recursive: true, force: true }) } catch (_) {} }
if (stagedPackageRoot && process.env.EDU_SMOKE_KEEP !== '1') {
  try { fs.rmSync(stagedPackageRoot, { recursive: true, force: true }) } catch (_) {}
}
console.log('')
console.log(failed ? '冒烟未通过：' + failed + ' 项' : '冒烟通过')
process.exit(failed ? 1 : 0)
