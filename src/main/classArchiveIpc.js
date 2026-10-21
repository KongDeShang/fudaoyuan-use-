/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 班级花名册档案包：主进程只做三件事 —— 校验、打包、原子写。
 *
 * 为什么不把 ZIP 逻辑放在渲染层：
 *   · 项目唯一 ZIP 实现是 `zip.js`，已有 CRC32、UTF-8 文件名和往返测试；
 *   · 保存敏感档案应走系统保存框，而不是浏览器默认下载目录；
 *   · 主进程可以统一限制条目数与总大小，避免渲染层一次塞进无穷数据。
 */
const path = require('path')
const { dialog } = require('electron')
const { makeZip } = require('./zip')
const { writeFileAtomicAsync } = require('./atomicWrite')

const MAX_ENTRIES = 1000
const MAX_TOTAL_BYTES = 200 * 1024 * 1024

/** @param {any} v */
function text(v) {
  return String(v == null ? '' : v).trim()
}

/**
 * ZIP 内部路径只允许相对路径与一个普通目录层级。
 * 拒绝绝对路径、盘符、`..`、反斜杠与 NUL，避免 zip-slip。
 */
/** @param {any} name */
function safeEntryName(name) {
  const raw = text(name).replace(/\\/g, '/')
  if (!raw || raw.startsWith('/') || /^[a-zA-Z]:/.test(raw) || raw.includes('\0')) return ''
  const parts = raw.split('/')
  if (parts.some(p => !p || p === '.' || p === '..')) return ''
  return parts.join('/')
}

/** @param {any} data */
function toBuffer(data) {
  if (typeof data === 'string') return Buffer.from(data, 'utf8')
  if (Buffer.isBuffer(data)) return data
  if (data instanceof Uint8Array) return Buffer.from(data)
  if (data instanceof ArrayBuffer) return Buffer.from(new Uint8Array(data))
  return null
}

/**
 * @param {{
 *   ipcMain: any,
 *   assertTrusted: (event:any)=>void,
 *   getWindow: ()=>any,
 *   dialogApi?: any
 * }} deps
 */
function registerClassArchiveIpc({ ipcMain, assertTrusted, getWindow, dialogApi }) {
  const dlg = dialogApi || dialog

  ipcMain.handle('class-archive:save', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    try {
      const fileName = path.basename(text(payload?.fileName || ''))
      if (!fileName.toLowerCase().endsWith('.zip')) return { ok: false, error: '文件名必须以 .zip 结尾' }
      const rawEntries = Array.isArray(payload?.entries) ? payload.entries : []
      if (!rawEntries.length) return { ok: false, error: '档案包没有可写入的内容' }
      if (rawEntries.length > MAX_ENTRIES) return { ok: false, error: `档案包条目过多（最多 ${MAX_ENTRIES} 个）` }

      let total = 0
      const entries = []
      for (const entry of rawEntries) {
        const name = safeEntryName(entry?.name)
        if (!name) return { ok: false, error: `档案包内有非法文件名：${text(entry?.name) || '（空）'}` }
        const data = toBuffer(entry?.data)
        if (!data) return { ok: false, error: `档案包条目 ${name} 的内容格式不正确` }
        total += data.length
        if (total > MAX_TOTAL_BYTES) return { ok: false, error: '档案包超过 200MB，请减少照片或分批导出' }
        entries.push({ name, data })
      }

      const result = await dlg.showSaveDialog(getWindow(), {
        title: '保存班级花名册档案包',
        defaultPath: fileName,
        filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }]
      })
      if (result.canceled || !result.filePath) return { ok: false, canceled: true }

      const zip = makeZip(entries)
      await writeFileAtomicAsync(result.filePath, zip)
      return { ok: true, path: result.filePath }
    } catch (error) {
      return { ok: false, error: (error && error.message) || String(error) }
    }
  })
}

module.exports = { registerClassArchiveIpc, safeEntryName, MAX_ENTRIES, MAX_TOTAL_BYTES }
