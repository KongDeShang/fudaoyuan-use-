/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 崩溃与未捕获异常的处理。
 *
 * 在这一版之前，主进程里没有任何 uncaughtException / unhandledRejection 处理：
 * 抛在 async 回调里的错误只在开发机的终端里看得见，打包后进程直接消失，
 * 用户看到的是"点了一下就没了"，事后没有任何可查的痕迹（用户只能口述
 * "我点了个按钮它就关了"，而这句话查不出任何东西）。
 *
 * 这里的取舍：
 *   · **主进程致命错误**：写报告 → 用阻塞对话框告诉用户报告在哪 → 退出。
 *     不在未捕获异常的进程里继续跑业务：此时主进程状态未知，继续跑可能把
 *     未知的数据写进用户的库，比退出更糟（数据是用户几年的积累）。
 *   · **未处理的 Promise 拒绝**：只记报告，不退出。它通常只影响一个动作。
 *   · **渲染进程崩溃**：写报告 + 问用户要不要重新加载（页面已经白了，
 *     除了重载没有别的动作可做；自动重载会掩盖真因，所以问一句）。
 *   · 报告落在 userData/crash-reports/，只留最近 keep 份 —— 崩溃可以连着发生
 *     （每次启动都崩就会每次写一份），不轮转会把用户目录塞满。
 */
const defaultFs = require('fs')
const defaultPath = require('path')
const { gitHead } = require('./gitHead')

/** 报告目录（诊断导出也读它）
 * @param {any} userDataDir
 */
function crashReportsDir(userDataDir) {
  return defaultPath.join(userDataDir, 'crash-reports')
}

/**
 * 报告的正文。纯函数，便于单测与事后对齐格式。
 *
 * `meta` 是**环境摘要的数据袋**（版本/Electron/Node/平台/是否打包/pid/extra），
 * 字段随诊断需要增删，所以按事实写成 Record；写 `{}`（默认值的推断结果）会让
 * `meta.version` 这类取值全部报错。
 *
 * @param {{kind?:string, error?:any, meta?:Record<string, any>, now?:Date}} o
 */
function formatCrashReport({ kind, error, meta = {}, now = new Date() }) {
  const stack = (error && (error.stack || error.message)) || String(error)
  const lines = [
    `时间：${toIso(now)}`,
    `类型：${kind}`,
    `版本：${meta.version || '-'}（Electron ${meta.electron || '-'} / Chrome ${meta.chrome || '-'} / Node ${meta.node || '-'}）`,
    `提交：${meta.gitHead || '-'}`,
    `平台：${meta.platform || '-'} ${meta.arch || '-'}`,
    `打包：${meta.isPackaged ? '是' : '否'}`,
    `进程：${meta.pid || '-'}`,
    '──────── 错误 ────────',
    String(stack),
    ''
  ]
  for (const [k, v] of Object.entries(meta.extra || {})) {
    lines.push(`${k}：${typeof v === 'string' ? v : JSON.stringify(v)}`)
  }
  return lines.join('\n')
}

/** @param {any} d */
function toIso(d) {
  try {
    return new Date(d).toISOString()
  } catch (_) {
    return String(d)
  }
}

/**
 * 写一份报告并轮转。返回写入的路径（失败返回 null —— 崩溃路径里再抛异常
 * 只会让原始错误消失）。
 *
 * 文件名用时间戳 + 序号：同一毫秒内的两次崩溃（启动即崩的场景）不会互相覆盖。
 * @param {any} opts
 */
function writeCrashReport({ dir, text, fs = defaultFs, path = defaultPath, now = new Date(), keep = 20 }) {
  try {
    fs.mkdirSync(dir, { recursive: true })
    const base = toIso(now).replace(/[:.]/g, '-')
    let file = path.join(dir, `${base}.log`)
    let i = 1
    while (fs.existsSync(file)) file = path.join(dir, `${base}-${i++}.log`)
    fs.writeFileSync(file, text, 'utf8')
    rotateReports({ dir, fs, path, keep })
    return file
  } catch (_) {
    return null
  }
}

/** 只留最近 keep 份；顺带清掉目录里明显不是报告的东西不管（不是我们写的就不动）
 * @param {any} opts
 */
function rotateReports({ dir, fs = defaultFs, path = defaultPath, keep = 20 }) {
  try {
    const files = fs.readdirSync(dir)
      .filter((/** @type {any} */ f) => f.endsWith('.log'))
      .map((/** @type {any} */ f) => ({ f, t: safeMtime(fs, path.join(dir, f)), k: reportSortKey(f) }))
      .sort(byNewestFirst)
    for (const { f } of files.slice(keep)) {
      try {
        fs.unlinkSync(path.join(dir, f))
      } catch (_) {}
    }
  } catch (_) {}
}

/** 我们写的报告长这样：写入时刻的 ISO（冒号点号换成短横）+ 同毫秒内的序号 */
const REPORT_NAME_RE = /^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)(?:-(\d+))?\.log$/

/**
 * 排序键：按**写入先后**排，而不是按 mtime。
 *
 * 为什么不能只靠 mtime：Windows 上 `statSync().mtimeMs` 的分辨率是 1ms，
 * 而"连写两份报告"几乎必然落在同一毫秒里 —— 实测两次 `writeFileSync` 回来的
 * mtimeMs 是**同一个数**。比较键相等时 `sort` 保持 readdir 的原序，
 * 那个顺序和写入先后没有任何关系（NTFS 上是按名字的树序）。
 * 后果不止"诊断导出里列表顺序偶尔反过来"：`rotateReports` 用的是同一个排序，
 * 轮转时被删掉的可能正是**最新那几份** —— 而"时间戳 + 同毫秒序号"这套命名
 * 本来就是为了"启动即崩、一秒崩好几次"写的，那恰恰是最需要留住报告的场合。
 *
 * 文件名里的时刻是定宽 ISO，字典序即时间序；序号补零后同毫秒内也按先后排。
 * 不是我们命名的文件返回 null，退回按 mtime 比。
 * @param {any} file
 */
function reportSortKey(file) {
  const m = REPORT_NAME_RE.exec(file)
  if (!m) return null
  return `${m[1]}\u0000${String(Number(m[2] || 0)).padStart(9, '0')}`
}

/** 新的在前：名字认得出来就按名字（确定），认不出来才退回 mtime
 * @param {any} a
 * @param {any} b
 */
function byNewestFirst(a, b) {
  if (a.k !== null && b.k !== null && a.k !== b.k) return a.k < b.k ? 1 : -1
  return b.t - a.t
}

/**
 * @param {any} fs
 * @param {any} file
 */
function safeMtime(fs, file) {
  try {
    return fs.statSync(file).mtimeMs
  } catch (_) {
    return 0
  }
}

/** 列出已有报告（新的在前），供诊断导出用
 * @param {any} opts
 */
function listCrashReports({ dir, fs = defaultFs, path = defaultPath }) {
  try {
    return fs.readdirSync(dir)
      .filter((/** @type {any} */ f) => f.endsWith('.log'))
      .map((/** @type {any} */ f) => {
        const full = path.join(dir, f)
        let size = 0
        let mtime = 0
        try {
          const st = fs.statSync(full)
          size = st.size
          mtime = st.mtimeMs
        } catch (_) {}
        return { file: f, size, mtime, k: reportSortKey(f) }
      })
      .sort(byNewestFirst)
      .map((/** @type {any} */ { k, ...rest }) => rest)
  } catch (_) {
    return []
  }
}

/**
 * 把一份崩溃报告压成人话摘要（B5-2）：时间 / 类型 / 版本 / 提交 / 关键调用点。
 * 纯函数：输入报告正文，输出可供诊断列表直接展示的几个字段。
 * @param {any} text
 */
function summarizeCrashReport(text) {
  const lines = String(text || '').split(/\r?\n/)
  const field = (/** @type {string} */ prefix) => {
    const hit = lines.find((/** @type {string} */ l) => l.startsWith(prefix))
    return hit ? hit.slice(prefix.length).trim() : ''
  }
  // 关键调用点：错误栈里第一处指向应用源码（src/ 下的 js/ts/vue）的行。
  const frame = lines.find((/** @type {string} */ l) => /(?:src[\\/]|\bat\s).*\.(?:js|ts|vue)/.test(l))
  return {
    time: field('时间：'),
    kind: field('类型：'),
    version: field('版本：'),
    gitHead: field('提交：'),
    topFrame: frame ? frame.trim().slice(0, 180) : ''
  }
}

/**
 * 接上 Electron 的事件。依赖全部注入，测试里用假 app / 假 dialog 就能跑。
 * @param {any} deps
 */
function registerCrashGuard({ app, dialog, userDataDir, fs = defaultFs, path = defaultPath, now = () => new Date(), keep = 20, log = console }) {
  const report = (/** @type {any} */ kind, /** @type {any} */ error, /** @type {any} */ extra = {}) => {
    const text = formatCrashReport({
      kind,
      error,
      now: now(),
      meta: {
        version: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        platform: process.platform,
        arch: process.arch,
        gitHead: gitHead(),
        isPackaged: app.isPackaged,
        pid: process.pid,
        extra
      }
    })
    const file = writeCrashReport({ dir: crashReportsDir(userDataDir()), text, fs, path, now: now(), keep })
    log.error(`[崩溃报告] ${kind}`, file || '(写入失败)', error)
    return file
  }

  process.on('uncaughtException', (/** @type {any} */ error) => {
    const file = report('uncaughtException', error)
    try {
      dialog.showMessageBoxSync({
        type: 'error',
        title: '程序遇到错误，需要关闭',
        message: '应用遇到无法继续的错误，为避免损坏数据将退出。',
        detail: file ? `诊断报告已保存到：\n${file}\n\n请连同这个文件反馈问题。` : '（诊断报告写入失败）',
        buttons: ['退出']
      })
    } catch (_) {}
    app.exit(1)
  })

  process.on('unhandledRejection', (/** @type {any} */ reason) => {
    report('unhandledRejection', reason)
  })

  // clean-exit / killed 不是崩溃：正常退出与"被任务管理器结束"都会走到这里
  const BENIGN = new Set(['clean-exit', 'killed', 'launch-failed'])
  app.on('render-process-gone', (/** @type {any} */ _event, /** @type {any} */ contents, /** @type {any} */ details) => {
    if (BENIGN.has(details && details.reason)) return
    const file = report('render-process-gone', new Error(`渲染进程退出：${details && details.reason}`), {
      退出码: details && details.exitCode
    })
    let reload = false
    try {
      reload = dialog.showMessageBoxSync({
        type: 'error',
        title: '界面已停止响应',
        message: '界面进程异常退出（页面可能已经空白）。',
        detail: file ? `诊断报告：${file}` : undefined,
        buttons: ['重新加载界面', '暂不处理'],
        defaultId: 0,
        cancelId: 1
      }) === 0
    } catch (_) {}
    if (reload && contents && !contents.isDestroyed()) contents.reload()
  })

  app.on('child-process-gone', (/** @type {any} */ _event, /** @type {any} */ details) => {
    if (BENIGN.has(details && details.reason)) return
    report('child-process-gone', new Error(`子进程退出：${details && details.type}/${details && details.reason}`), {
      退出码: details && details.exitCode
    })
  })
}

module.exports = {
  registerCrashGuard, formatCrashReport, writeCrashReport, listCrashReports,
  summarizeCrashReport, crashReportsDir, rotateReports
}
