/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 原生 PDF 导出（G-9）：渲染层把已经脱敏好的打印 HTML 交过来，
 * 主进程用一个隐藏窗口渲染它 → `webContents.printToPDF` → 系统保存框写文件。
 *
 * 数据只在这一个方向流动（渲染层 → 主进程 → 文件），隐藏窗口不加载任何远程内容、
 * 不开 node 集成；HTML 是打印模板（表格 + 内联样式），由 data URL 装载。
 */

const { BrowserWindow, dialog } = require('electron')
const { writeFileAtomicAsync } = require('./atomicWrite')

/** 文件名里的非法字符（Windows）。 */
const ILLEGAL_FILENAME = /[\\/:*?"<>|\u0000-\u001f]/g

/**
 * @param {{
 *   ipcMain: any,
 *   assertTrusted: (event:any)=>void,
 *   getWindow: ()=>any
 * }} deps
 */
function registerPrintPdfIpc({ ipcMain, assertTrusted, getWindow }) {
  ipcMain.handle('print:pdf', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    try {
      const html = String(payload?.html || '')
      if (!html) return { ok: false, error: '没有可导出的内容' }
      const base = String(payload?.fileName || '导出').replace(ILLEGAL_FILENAME, '_').trim() || '导出'

      const save = await dialog.showSaveDialog(getWindow(), {
        title: '导出 PDF',
        defaultPath: `${base}.pdf`,
        filters: [{ name: 'PDF 文件', extensions: ['pdf'] }]
      })
      if (save.canceled || !save.filePath) return { ok: false, canceled: true }

      const win = new BrowserWindow({
        show: false,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          // P0-8：独立离线会话——打印窗口不发任何外部请求（与「联网开关」无关地恒离线）。
          session: require('electron').session.fromPartition('print-pdf-offline', { cache: false })
        }
      })
      try {
        // P0-8：拦截一切非 data: 请求（打印模板只允许内联图片/样式，不允许外联）。
        win.webContents.session.webRequest.onBeforeRequest((details, callback) => {
          if (!String(details.url || '').startsWith('data:')) {
            callback({ cancel: true })
            return
          }
          callback({})
        })
        await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
        const pdf = await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })
        await writeFileAtomicAsync(save.filePath, pdf)
        return { ok: true, path: save.filePath }
      } finally {
        if (!win.isDestroyed()) win.destroy()
      }
    } catch (error) {
      return { ok: false, error: (error && error.message) || String(error) }
    }
  })
}

module.exports = { registerPrintPdfIpc }
