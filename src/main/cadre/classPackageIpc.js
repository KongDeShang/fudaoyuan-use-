/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * `.ewclass` 保存通道。渲染层只给 manifest 与纯 JSON 模块，主进程负责
 * 校验、生成哈希清单、ZIP 与原子写；渲染层传不进磁盘路径。
 */
const path = require('path')
const { dialog } = require('electron')
const { makeZip } = require('../zip')
const { writeFileAtomicAsync } = require('../atomicWrite')
const { buildClassPackageEntries } = require('./classPackage')

const MAX_ENTRIES = 1000
const MAX_TOTAL_BYTES = 200 * 1024 * 1024

/** @param {any} v @returns {string} */
function text(v) {
  return String(v == null ? '' : v).trim()
}

/**
 * @param {{
 *   ipcMain: any,
 *   assertTrusted: (event:any)=>void,
 *   getWindow: ()=>any,
 *   dialogApi?: any
 * }} deps
 */
function registerClassPackageIpc({ ipcMain, assertTrusted, getWindow, dialogApi }) {
  const dlg = dialogApi || dialog

  ipcMain.handle('class-package:save', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    try {
      const fileName = path.basename(text(payload?.fileName || ''))
      if (!fileName.toLowerCase().endsWith('.ewclass')) return { ok: false, error: '文件名必须以 .ewclass 结尾' }

      const built = buildClassPackageEntries(payload || {})
      if (!built.ok || !built.entries) return { ok: false, error: built.reason || '班级包内容不合法' }
      if (built.entries.length > MAX_ENTRIES) return { ok: false, error: '班级包条目过多' }

      let total = 0
      for (const entry of built.entries) {
        total += entry.data.length
        if (total > MAX_TOTAL_BYTES) return { ok: false, error: '班级包超过 200MB' }
      }

      const result = await dlg.showSaveDialog(getWindow(), {
        title: '保存班级交接包',
        defaultPath: fileName,
        filters: [{ name: '班级交接包', extensions: ['ewclass'] }]
      })
      if (result.canceled || !result.filePath) return { ok: false, canceled: true }

      const zip = makeZip(built.entries)
      await writeFileAtomicAsync(result.filePath, zip)
      return { ok: true, path: result.filePath }
    } catch (error) {
      return { ok: false, error: (error && error.message) || String(error) }
    }
  })
}

module.exports = { registerClassPackageIpc }
