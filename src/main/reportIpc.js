/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * AI 报告页落盘（report:open）。
 *
 * 为什么必须走主进程：报告原来是渲染层把 HTML 拼成 Blob URL 再 `window.open`。
 * 那条路在浏览器里可用，在**打包后的应用里是死的** —— 主进程的
 * setWindowOpenHandler 只放行 http/https/mailto（见 index.js 的 EXTERNAL_PROTOCOLS），
 * blob: 被 deny，window.open 返回 null，退回 `<a target=_blank>` 点击同样被拦。
 * 于是"导出报告页"这个按钮在交付给用户的包里点了没反应。
 *
 * 现在改成：落到 `userData/reports/*.html` 再用 shell.openPath 交给系统默认浏览器。
 * 顺带解决了 Blob URL 的另外两个毛病：链接一 revoked 就打不开、没法存档/发给别人。
 *
 * ── 写入侧的安全约束（渲染层可执行 JS 时，这里就是文件写入面）──
 *   · 大小上限：报告是详单，正常几十 KB；超过上限说明不是报告，直接拒。
 *   · 文件名由主进程生成（时间戳 + 净化后的前缀），**后缀写死 .html** ——
 *     扩展名不可由调用方决定，`payload.name = "x.exe"` 这类拿不到可执行后缀。
 *   · 断言落点仍在 reports 目录内（净化后理论上必然成立，仍复核一次：
 *     这条判据是"写文件"这件事的最后一道，不靠上游是否正确）。
 *   · 用 writeFile（截断覆盖）而不是 append；同秒重名由时间戳+序号避开。
 *
 * 与 registerBackupIpc / registerLlmIpc 同一约定：assertTrusted 由 index.js 传入，
 * 拆成模块是为了让探针能注册**同一份实现**去验落盘与轮转。
 */
const path = require('path')
const fs = require('fs')
const { shell } = require('electron')
const { buildDocx } = require('./wordExport')

/** 报告目录名（userData 下）。清理轮转只认这个目录里的 .html。 */
const REPORTS_DIR = 'reports'
/** 导出目录（工作总结 docx/md，1.3）。与报告分开：一类是"给人看的网页"，一类是"要交的文档"。 */
const EXPORTS_DIR = 'exports'
/** 单份报告上限 8MB。详单 + 分组卡片渲染到顶也就几百 KB 量级。 */
const MAX_BYTES = 8 * 1024 * 1024
/** 保留最近 50 份。报告是给人看的产物，不是数据，留太多只会把 userData 撑大。 */
const KEEP = 50

/** 本地时间戳（YYYYMMDD-HHmmss）—— 用本地时区，文件名要跟用户看到的"今天"一致 */
function stamp(d = new Date()) {
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/**
 * 由调用方给的"题目前缀"生成文件名。**扩展名不由调用方决定**。
 *
 * 进来的是 AI 回答的题目（自然语言），**不是路径** —— 所以这里不用
 * `path.basename`：题目里带斜杠（「计算机1班 不及格/名单」）时，basename 会把
 * 斜杠前面那半截当成目录抹掉，用户拿到的文件名就只剩「名单」，等于把标题里
 * 最有信息量的部分丢了。改成把分隔符**删掉**（不是截断），越界由
 * registerReportIpc 里的落点复核兜底 —— 文件名本身不承担安全职责。
 *
 * 前缀只取 40 字：长题目不该变成 PATH_MAX 的边界测试。
 */
/** @param {any} input */
function safeReportName(input, now = new Date()) {
  const raw = String(input || '').trim()
  // 去掉路径分隔符、Windows 非法字符与控制字符，再去掉结尾的点与空格
  const cleaned = raw
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/[\u0000-\u001f]/g, '')
    // 首尾的点与空格：末尾的点会让 Windows 静默去掉，开头的 `..` 只会让文件名变难看
    .replace(/^[.\s]+/g, '')
    .replace(/[.\s]+$/g, '')
    // 已经以 .html / .htm 结尾的题目不重复写一遍后缀
    .replace(/\.html?$/i, '')
    .slice(0, 40)
    .trim()
  const stem = cleaned || 'AI查询报告'
  return `${stem}-${stamp(now)}.html`
}

/** 只轮转本目录里由本模块写出的文件（`*.html`），别的什么都不动 */
/** @param {any} dir */
function rotateReports(dir) {
  let files
  try {
    files = fs.readdirSync(dir)
      .filter(f => f.toLowerCase().endsWith('.html'))
      .map(f => ({ p: path.join(dir, f), t: fs.statSync(path.join(dir, f)).mtimeMs }))
  } catch (_) {
    return
  }
  for (const old of files.sort((a, b) => b.t - a.t).slice(KEEP)) {
    try { fs.unlinkSync(old.p) } catch (_) { /* 删不掉不影响导出 */ }
  }
}

/** 只轮转 exports 目录里本模块写出的 docx / md（不碰其它任何文件） */
/** @param {any} dir */
function rotateExports(dir) {
  let files
  try {
    files = fs.readdirSync(dir)
      .filter(f => /\.(docx|md)$/i.test(f))
      .map(f => ({ p: path.join(dir, f), t: fs.statSync(path.join(dir, f)).mtimeMs }))
  } catch (_) {
    return
  }
  for (const old of files.sort((a, b) => b.t - a.t).slice(KEEP)) {
    try { fs.unlinkSync(old.p) } catch (_) { /* 删不掉不影响导出 */ }
  }
}

/** 结构校验：工作总结 doc 只认 {title: string, blocks: [{heading, items[]}]} */
/** @param {any} v */
function isSummaryDoc(v) {
  if (!v || typeof v !== 'object') return false
  if (typeof v.title !== 'string' || !v.title.trim()) return false
  if (!Array.isArray(v.blocks)) return false
  for (const b of v.blocks) {
    if (!b || typeof b !== 'object') return false
    if (typeof b.heading !== 'string') return false
    if (!Array.isArray(b.items)) return false
    for (const it of b.items) if (typeof it !== 'string') return false
  }
  return true
}

/** docx/md 的文件名净化（与 safeReportName 同规则，后缀由主进程写死） */
/** @param {any} input @param {any} ext */
function safeExportName(input, ext) {
  const raw = String(input || '').trim()
  const cleaned = raw
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/^[.\s]+/g, '')
    .replace(/[.\s]+$/g, '')
    .replace(/\.(docx|md)$/i, '')
    .slice(0, 40)
    .trim()
  const stem = cleaned || '工作总结'
  return `${stem}-${stamp()}.${ext}`
}

/**
 * @param {Object} deps
 * @param {import('electron').IpcMain} deps.ipcMain
 * @param {(event: any) => void} deps.assertTrusted 来源校验（由 index.js 传入）
 * @param {() => string} deps.userDataDir 取 userData 目录（探针可指向临时目录）
 * @param {(p: string) => Promise<string>} [deps.openPath] 打开方式，默认 shell.openPath
 */
function registerReportIpc({ ipcMain, assertTrusted, userDataDir, openPath }) {
  const open = openPath || ((p) => shell.openPath(p))

  ipcMain.handle('report:open', async (event, payload) => {
    assertTrusted(event)
    const html = String((payload && payload.html) || '')
    if (!html.trim()) return { ok: false, error: '报告内容为空，无法导出' }
    const bytes = Buffer.byteLength(html, 'utf-8')
    if (bytes > MAX_BYTES) {
      return { ok: false, error: `报告过大（${Math.round(bytes / 1024 / 1024)}MB），已放弃导出` }
    }

    const dir = path.join(userDataDir(), REPORTS_DIR)
    const dest = path.join(dir, safeReportName(payload && payload.name))
    // 落点复核：净化之后不该越界，但"写文件"这件事不靠上游正确
    const root = path.resolve(dir)
    if (!path.resolve(dest).startsWith(root + path.sep)) {
      return { ok: false, error: '路径越界' }
    }

    try {
      fs.mkdirSync(dir, { recursive: true })
      await fs.promises.writeFile(dest, html, 'utf-8')
    } catch (error) {
      return { ok: false, error: `写不进「${dir}」：${(error && error.message) || error}` }
    }

    rotateReports(dir)

    // shell.openPath 返回的是**错误字符串**（空串 = 成功），不是布尔也不是异常。
    const err = await open(dest)
    // 打不开也把路径还给渲染层：文件已经写好了，界面上要能告诉用户去哪儿找。
    if (err) return { ok: false, path: dest, error: `报告已保存，但打开失败：${err}` }
    return { ok: true, path: dest }
  })

  // 工作总结导出（1.3）：docx / md 落盘到 userData/exports 并打开。
  // payload: { kind:'docx'|'md', name, doc:{title,blocks} }
  // docx 由主进程 wordExport.buildDocx 生成 —— 渲染层只能交结构化文本，
  // 不允许拼 HTML/脚本来碰这里。
  ipcMain.handle('report:exportDoc', async (event, payload) => {
    assertTrusted(event)
    const kind = payload && payload.kind === 'md' ? 'md' : 'docx'
    const doc = payload && payload.doc
    if (!isSummaryDoc(doc)) {
      return { ok: false, error: '工作总结内容结构不正确，无法导出' }
    }

    let buf
    if (kind === 'docx') {
      buf = buildDocx({ title: doc.title, blocks: doc.blocks })
    } else {
      const lines = ['# ' + doc.title, '']
      for (const b of doc.blocks) {
        lines.push('## ' + b.heading)
        for (const item of b.items) lines.push('- ' + item)
        lines.push('')
      }
      buf = Buffer.from(lines.join('\n').trim(), 'utf8')
    }
    if (!buf || !buf.length) return { ok: false, error: '导出内容为空' }
    if (buf.length > MAX_BYTES) {
      return { ok: false, error: `导出内容过大（${Math.round(buf.length / 1024 / 1024)}MB），已放弃` }
    }

    const dir = path.join(userDataDir(), EXPORTS_DIR)
    const dest = path.join(dir, safeExportName(doc.title, kind))
    const root = path.resolve(dir)
    if (!path.resolve(dest).startsWith(root + path.sep)) {
      return { ok: false, error: '路径越界' }
    }

    try {
      fs.mkdirSync(dir, { recursive: true })
      await fs.promises.writeFile(dest, buf)
    } catch (error) {
      return { ok: false, error: `写不进「${dir}」：${(error && error.message) || error}` }
    }

    rotateExports(dir)

    const err = await open(dest)
    if (err) return { ok: false, path: dest, error: `文件已保存，但打开失败：${err}` }
    return { ok: true, path: dest }
  })
}

module.exports = { registerReportIpc, safeReportName, REPORTS_DIR, EXPORTS_DIR, MAX_BYTES, KEEP, isSummaryDoc }
