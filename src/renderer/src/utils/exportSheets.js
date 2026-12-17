/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * P15 导出多样化
 *
 * 零依赖（离线 Electron 可用）导出工具：
 * · exportCSV   —— 逗号分隔（UTF-8 BOM，Excel 直接打开不乱码）
 * · exportJSON  —— 完整结构化数据
 * · exportXLS   —— HTML 表格存为 .xls（Excel 兼容，带表头样式）
 * · exportHTML  —— 打印友好 HTML（Electron 里可另存为 PDF）
 */
import { toDateStr } from './dates'
import { exportWatermark, recordExport } from './exportGuard'
import { formatBeijingStamp } from '@shared/beijingTime.mjs'

/**
 * @param {any} content
 * @param {any} filename
 * @param {any} mime
 */
function blobDownload (content, filename, mime) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** @param {any} v */
function esc (v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * CSV 单元格的净化（审计 U8）。
 *
 * ⚠️ Excel / WPS 会把以 `=` `+` `-` `@`（以及制表符、回车）开头的单元格**当公式**，
 * 打开文件时直接执行 —— 导出的姓名/备注里若出现 `=1+1` 或 `=cmd|...`，
 * 受害的是打开这份表的同事。数据虽然都是本机录入的，但"导出给别的机器打开"
 * 恰恰是导出的意义所在。
 *
 * 做法是业界通行的**前置一个单引号**并整体加引号（不改内容、只标成文本）。
 * 注意判据要在**去空白之后**：` =1+1` 同样会被 Excel 当公式。
 * 导出的动作（点一下拿到文件）没法在单测里看，所以这个纯函数导出给测试。
 */
/** @param {any} v */
export function csvEscape (v) {
  const s = String(v === undefined || v === null ? '' : v)
  const needsQuote = /[",\n\r\t]/.test(s)
  const dangerous = /^[=+\-@]/.test(s.trimStart())
  const body = dangerous ? "'" + s : s
  if (needsQuote || dangerous) return '"' + body.replace(/"/g, '""') + '"'
  return body
}

/** CSV 导出（表头 + 行数组）。
 * @param {any} filename
 * @param {any[]} headers
 * @param {any[]} rows
 */
export function exportCSV (filename, headers, rows) {
  const lines = [headers.map(csvEscape).join(',')]
  for (const r of rows) lines.push(r.map(csvEscape).join(','))
  const wm = exportWatermark()
  const head = wm ? `\uFEFF${csvEscape(`水印：${wm}`)}\r\n` : '\uFEFF'
  const content = head + lines.join('\r\n')
  blobDownload(content, `${filename}-${toDateStr()}.csv`, 'text/csv;charset=utf-8')
  recordExport(filename, (rows || []).length)
}

/** JSON 导出。
 * @param {any} filename
 * @param {any} data
 */
export function exportJSON (filename, data) {
  const wm = exportWatermark()
  const payload = wm && data && typeof data === 'object' && !Array.isArray(data)
    ? { _watermark: wm, ...data }
    : data
  blobDownload(JSON.stringify(payload, null, 2), `${filename}-${toDateStr()}.json`, 'application/json')
  recordExport(filename, Array.isArray(data) ? data.length : 1)
}

/** .xls 导出（HTML 表格，Excel 可直接打开）。
 * @param {any} filename
 * @param {any} title
 * @param {any[]} headers
 * @param {any[]} rows
 * @param {any[]} footers
 */
export function exportXLS (filename, title, headers, rows, footers) {
  const headHtml = headers.map((/** @type {any} */ h) => `<th style="background:#eef3fb;font-weight:600;border:1px solid #ccc;padding:6px 10px;">${esc(h)}</th>`).join('')
  const bodyHtml = rows.map((/** @type {any} */ r) => `<tr>${r.map((/** @type {any} */ c) => `<td style="border:1px solid #ddd;padding:5px 10px;">${esc(c)}</td>`).join('')}</tr>`).join('')
  const footHtml = footers && footers.length
    ? `<tr>${footers.map((/** @type {any} */ f) => `<td colspan="${headers.length}" style="border:1px solid #ddd;padding:5px 10px;color:#555;">${esc(f)}</td>`).join('</tr><tr>')}</tr>`
    : ''
  const wm = exportWatermark()
  const wmHtml = wm ? `<div style="color:#888;font-size:12px;margin-bottom:8px;">水印：${esc(wm)}</div>` : ''
  const html = `<html><head><meta charset="utf-8"></head><body>
    <h3 style="margin:8px 0 4px;">${esc(title)}（${toDateStr()}）</h3>
    <div style="color:#888;font-size:12px;margin-bottom:8px;">生成时间：${esc(formatBeijingStamp(new Date()))}</div>${wmHtml}
    <table style="border-collapse:collapse;font-size:13px;">${headHtml ? '<tr>' + headHtml + '</tr>' : ''}${bodyHtml}${footHtml}</table>
  </body></html>`
  blobDownload(html, `${filename}-${toDateStr()}.xls`, 'application/vnd.ms-excel')
  recordExport(filename, (rows || []).length)
}

/**
 * 生成打印友好 HTML（Electron 打印 / 另存 PDF / 原生 PDF 导出共用）。
 * @param {any} title
 * @param {any[]} sections
 * @returns {string}
 */
export function buildPrintHtml (title, sections) {
  const sectionsHtml = sections.map((/** @type {any} */ s) => `
    <h3 style="margin:18px 0 8px;font-size:16px;">${esc(s.title)}</h3>
    ${(Array.isArray(s.headers) && Array.isArray(s.rows)) ? `<table style="border-collapse:collapse;width:100%;font-size:13px;">
      <tr>${s.headers.map((/** @type {any} */ h) => `<th style="background:#eef3fb;border:1px solid #ccc;padding:6px 8px;text-align:left;">${esc(h)}</th>`).join('')}</tr>
      ${s.rows.map((/** @type {any} */ r) => `<tr>${r.map((/** @type {any} */ c) => `<td style="border:1px solid #ddd;padding:5px 8px;">${esc(c)}</td>`).join('')}</tr>`).join('')}
    </table>` : (s.html || '')}
  `).join('')
  const wm = exportWatermark()
  const wmHtml = wm ? ` 水印：${esc(wm)}` : ''
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
    <style>body{font-family:'PingFang SC','Microsoft YaHei',sans-serif;margin:24px;color:#1a1a1a;}
    h1{font-size:20px;border-bottom:2px solid #9bbbf4;padding-bottom:8px;}
    .meta{color:#666;font-size:12px;margin-bottom:16px;}</style></head>
    <body><h1>${esc(title)}</h1><div class="meta">生成时间：${esc(formatBeijingStamp(new Date()))}${wmHtml}</div>${sectionsHtml}
    </body></html>`
  return html
}

/** 打印友好 HTML（Electron 打印/另存 PDF 用）。
 * @param {any} filename
 * @param {any} title
 * @param {any[]} sections
 */
export function exportPrintHTML (filename, title, sections) {
  const html = buildPrintHtml(title, sections)
  blobDownload(html, `${filename}-${toDateStr()}.html`, 'text/html;charset=utf-8')
  recordExport(filename, (sections || []).length)
}

/**
 * 原生 PDF 导出（G-9）：把打印 HTML 交给主进程隐藏窗口渲染成 PDF 并落盘。
 * 浏览器预览模式没有 Electron API，退回下载 HTML（用户自己在浏览器打印成 PDF）。
 *
 * @param {any} filename
 * @param {any} title
 * @param {any[]} sections
 * @returns {Promise<any>} 主进程返回 { ok, path } / { ok, canceled }
 */
export async function exportPrintPDF (filename, title, sections) {
  const html = buildPrintHtml(title, sections)
  const api = /** @type {any} */ (window.electronAPI)
  if (api && api.print && typeof api.print.exportPdf === 'function') {
    const r = await api.print.exportPdf({ html, fileName: filename })
    if (r && r.ok) recordExport(filename, (sections || []).length)
    return r
  }
  exportPrintHTML(filename, title, sections)
  return { ok: false, canceled: true }
}
