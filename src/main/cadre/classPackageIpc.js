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
const fs = require('fs')
const { dialog } = require('electron')
const { makeZip, readZip } = require('../zip')
const { writeFileAtomicAsync } = require('../atomicWrite')
const {
  buildClassPackageEntries, validateClassPackageEntries, validateManifest,
  signManifest, verifyManifestSignatureReason
} = require('./classPackage')
const { getOrCreateDeviceSigningKey } = require('./deviceSigningKey')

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
 *   dialogApi?: any,
 *   userDataDir?: string,
 *   signingKey?: any
 * }} deps
 */
function registerClassPackageIpc({ ipcMain, assertTrusted, getWindow, dialogApi, userDataDir, signingKey }) {
  const dlg = dialogApi || dialog
  // M-2：设备签名密钥放用户数据目录；测试可注入实现。
  const keyProvider = signingKey || {
    getOrCreate: (/** @type {string} */ deviceId) => getOrCreateDeviceSigningKey(String(userDataDir || ''), { deviceId })
  }

  ipcMain.handle('class-package:save', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    try {
      const fileName = path.basename(text(payload?.fileName || ''))
      if (!fileName.toLowerCase().endsWith('.ewclass')) return { ok: false, error: '文件名必须以 .ewclass 结尾' }

      // M-2：导出前用本机设备私钥给 manifest 签名。私钥只在主进程内存/用户数据目录里。
      const baseManifest = payload?.manifest
      const checkedManifest = validateManifest(baseManifest)
      if (!checkedManifest.ok) return { ok: false, error: checkedManifest.reason || '班级包内容不合法' }
      const key = keyProvider.getOrCreate(text(baseManifest?.sourceDevice))
      if (!key || !key.ok || !key.privateKey) {
        return { ok: false, error: (key && key.reason) || '无法获取设备签名密钥' }
      }
      const signed = signManifest(baseManifest, key.privateKey)
      if (!signed.ok || !signed.manifest) return { ok: false, error: signed.reason || '班级包签名失败' }

      const built = buildClassPackageEntries({ ...payload, manifest: signed.manifest })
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
      return { ok: true, path: result.filePath, signed: true }
    } catch (error) {
      return { ok: false, error: (error && error.message) || String(error) }
    }
  })

  ipcMain.handle('class-package:open', async (/** @type {any} */ event) => {
    assertTrusted(event)
    try {
      const result = await dlg.showOpenDialog(getWindow(), {
        title: '选择班级交接包',
        filters: [{ name: '班级交接包', extensions: ['ewclass'] }],
        properties: ['openFile']
      })
      if (result.canceled || !result.filePaths?.length) return { ok: false, canceled: true }
      const filePath = result.filePaths[0]
      const stat = await fs.promises.stat(filePath)
      if (stat.size > MAX_TOTAL_BYTES) return { ok: false, error: '班级包超过 200MB' }
      const buffer = await fs.promises.readFile(filePath)
      const entries = readZip(buffer)
      const checked = validateClassPackageEntries(entries)
      if (!checked.ok) return { ok: false, error: checked.reason || '班级包校验失败' }

      // M-2（选项 A）：验签失败一律阻断，不提供绕过。
      // 未签名（旧版本导出）→ 放行但标记；篡改 / 换了设备 → 阻断并给可读原因。
      const signature = verifyManifestSignatureReason(checked.manifest)
      if (!signature.ok && signature.code !== 'UNSIGNED') {
        return { ok: false, error: signature.reason || '班级包签名校验失败', signatureCode: signature.code }
      }

      const modules = /** @type {Record<string, any>} */ ({})
      /** X-1：附件按 sha256 取出字节（元数据在 manifest.attachments）。 */
      const attachments = /** @type {Record<string, {name:string, data:Buffer}>} */ ({})
      for (const entry of entries) {
        if (entry.name.startsWith('data/') && entry.name.endsWith('.json')) {
          const moduleName = entry.name.slice('data/'.length, -'.json'.length)
          try {
            modules[moduleName] = JSON.parse(entry.data.toString('utf8'))
          } catch (_) {
            return { ok: false, error: `模块 ${moduleName} 不是有效 JSON` }
          }
        } else if (entry.name.startsWith('attachments/')) {
          const sha = entry.name.slice('attachments/'.length)
          const item = (checked.manifest.attachments || []).find((/** @type {any} */ a) => a.sha256 === sha)
          attachments[sha] = { name: String(item && item.name || sha), data: entry.data }
        }
      }
      return {
        ok: true,
        path: filePath,
        manifest: checked.manifest,
        modules,
        attachments,
        signature: {
          valid: signature.ok,
          code: signature.ok ? 'VALID' : 'UNSIGNED',
          publicKey: signature.ok ? String(checked.manifest?.signature?.publicKey || '') : ''
        }
      }
    } catch (error) {
      return { ok: false, error: (error && error.message) || String(error) }
    }
  })
}

module.exports = { registerClassPackageIpc }
