/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 诊断信息导出。
 *
 * 目的很具体：用户说"它坏了"的时候，能拿到一份**能查**的东西。离线应用没有
 * 服务端日志，出问题的机器往往也不方便远程，所以只能靠用户自己导出一份文本
 * 发过来。因此这份报告要包含三类信息：
 *   · 环境（版本/平台/打包与否）—— 一半的问题在这一层就能排除
 *   · 规模（各集合条数、userData 占用、模型档位文件）—— "卡"通常和它有关
 *   · 痕迹（崩溃报告、渲染层错误、存储写入失败）
 *
 * 全部是本地文件与本地计数，不采集任何学生信息正文（只有条数）。
 */
const defaultFs = require('fs')
const defaultPath = require('path')
// dirSize 收敛到唯一实现（2.3.4 G8）：llm/modelManager.js 曾各有一份签名不同的手写版
const { dirSize } = require('./dirSize')

/** 统计一个目录的直接子项与总体积（子目录递归到 maxDepth） */
/** @param {any} dir @param {{fs?:any, path?:any, maxDepth?:number, skip?:string[]}} [o] */
function summarizeDir(dir, { fs = defaultFs, path = defaultPath, maxDepth = 4, skip = [] } = {}) {
  /** @type {{totalBytes:number, entries:any[]}} */
  const out = { totalBytes: 0, entries: [] }
  let names
  try {
    names = fs.readdirSync(dir, { withFileTypes: true })
  } catch (_) {
    return out
  }
  for (const ent of names) {
    if (skip.includes(ent.name)) continue
    const full = path.join(dir, ent.name)
    const isDir = ent.isDirectory()
    let size
    try {
      size = isDir ? dirSize(full, fs, path, maxDepth) : fs.statSync(full).size
    } catch (_) {
      size = 0
    }
    out.totalBytes += size
    out.entries.push({ name: ent.name, dir: isDir, bytes: size })
  }
  return out
}


/** @param {any} bytes */
function mb(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** 崩溃报告的尾部若干行（整份贴进来报告会很长，而开头那几行版本信息已经单独有了） */
/** @param {any} text */
function tailLines(text, n = 20) {
  const lines = String(text).split(/\r?\n/)
  return lines.slice(-n).join('\n')
}

/**
 * 拼出报告正文。纯函数：传入两个 section 对象，返回字符串。
 *
 * 参数是**一个对象**（三个字段），不是三个位置参数 —— 原先的注释写成两条 `@param`，
 * TS 报「没有名为 rendererInfo 的参数」，`mainInfo` / `now` 也一并取不到。
 *
 * @param {{mainInfo?:Record<string, any>, rendererInfo?:Record<string, any>, now?:Date}} [o]
 *   （两个 section 都是**数据袋**：内容由各自的采集方拼好，这里只负责排版 ——
 *   写 `object` 会让 `mainInfo.runtime` / `rendererInfo.version` 这类取值全报错。）
 *   mainInfo 主进程侧（环境、路径、规模、崩溃报告、模型）；
 *   rendererInfo 渲染层侧（版本、集合条数、存储状态、运行期错误）。
 */
function buildDiagnosticsReport({ mainInfo = {}, rendererInfo = {}, now = new Date() } = {}) {
  /** @type {any[]} */
  const L = []
  const line = (s = '') => L.push(s)
  const section = (/** @type {any} */ title) => {
    line()
    line(`━━━━ ${title} ━━━━`)
  }

  line('辅导员工作平台 · 诊断信息')
  line(`生成时间：${iso(now)}`)
  line('说明：本文件只含环境与计数信息，不含任何学生数据的正文。可安全发送给开发者。')

  section('运行环境')
  const m = mainInfo.runtime || {}
  line(`应用版本：${m.version || '-'}${m.isPackaged ? '（打包版）' : '（开发版）'}`)
  line(`Electron：${m.electron || '-'}  Node：${m.node || '-'}  Chrome：${m.chrome || '-'}`)
  line(`平台：${m.platform || '-'} ${m.arch || '-'}  语言：${m.locale || '-'}`)
  line(`已运行：${Math.round((m.uptimeSec || 0) / 60)} 分钟  进程内存：${mb(m.rssBytes || 0)}`)

  section('路径')
  for (const [k, v] of Object.entries(mainInfo.paths || {})) line(`${k}：${v}`)

  if (rendererInfo && Object.keys(rendererInfo).length) {
    section('界面侧')
    const r = rendererInfo
    if (r.version) line(`前端版本：${r.version}`)
    if (r.route) line(`当前页面：${r.route}`)
    if (r.storage) line(`存储：${typeof r.storage === 'string' ? r.storage : JSON.stringify(r.storage)}`)
    if (r.counts && Object.keys(r.counts).length) {
      line('数据条数：')
      for (const [k, v] of Object.entries(r.counts)) line(`  ${k}: ${v}`)
    }
    // 启动耗时（J6）：三段打点随诊断带走；数字为毫秒（相对导航起点）
    if (r.boot && Object.keys(r.boot).length) {
      const parts = Object.entries(r.boot)
        .filter(([, v]) => typeof v === 'number')
        .map(([k, v]) => `${k}=${v}ms`)
      if (parts.length) line(`启动耗时：${parts.join(' · ')}`)
    }
  }

  section('数据目录占用')
  const usage = mainInfo.usage
  if (usage) {
    line(`合计：${mb(usage.totalBytes)}`)
    for (const e of (usage.entries || []).sort((/** @type {any} */ a, /** @type {any} */ b) => b.bytes - a.bytes).slice(0, 25)) {
      line(`  ${e.dir ? '[目录] ' : '       '}${e.name}  ${mb(e.bytes)}`)
    }
  } else {
    line('（未采集）')
  }

  section('本地模型文件')
  const models = mainInfo.models || []
  if (models.length) for (const f of models) line(`  ${f.name}  ${mb(f.bytes)}`)
  else line('（userData/models 下没有文件）')

  section('崩溃报告')
  const crashes = mainInfo.crashes || []
  if (!crashes.length) line('（没有崩溃报告 —— 好事）')
  for (const c of crashes.slice(0, 5)) {
    line(`· ${c.file}（${mb(c.size)}）`)
    if (c.tail) line(indent(c.tail))
  }

  section('界面运行期错误')
  const errors = (rendererInfo && rendererInfo.errors) || []
  if (!errors.length) line('（没有记录到运行期错误）')
  for (const e of errors.slice(0, 20)) {
    line(`· ${e.time}  [${e.source}] ${e.message}`)
    if (e.stack) line(indent(String(e.stack).split('\n').slice(0, 6).join('\n')))
  }

  line()
  line('（报告结束）')
  return L.join('\n')
}

/** @param {any} text */
function indent(text) {
  return String(text).split('\n').map((s) => `    ${s}`).join('\n')
}

/** @param {any} d */
function iso(d) {
  try {
    return new Date(d).toISOString()
  } catch (_) {
    return String(d)
  }
}

/** 报告文件名：diagnostics-<时间戳>.txt */
function diagnosticsFileName(now = new Date()) {
  return `diagnostics-${iso(now).replace(/[:.]/g, '-')}.txt`
}

module.exports = { buildDiagnosticsReport, summarizeDir, diagnosticsFileName, tailLines, dirSize }
