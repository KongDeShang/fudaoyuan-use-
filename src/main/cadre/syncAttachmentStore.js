/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

const path = require('path')
const fs = require('fs')

/**
 * 附件传输的后端（S-1）：缓存本机附件清单，按 sha256 读回文件字节。
 * 清单由渲染层提供（它才有 store.attachments 元数据），文件落在
 * `<dir>/attachments/<ownerType>/<ownerId>/<uuid>.<ext>`。
 */

/** @param {{dir:string}} options */
function createSyncAttachmentStore({ dir }) {
  /** @type {any[]} */
  let manifest = []

  /** @param {any[]} next */
  function setManifest(next) {
    manifest = Array.isArray(next) ? next : []
    return { ok: true, count: manifest.length }
  }

  function list() {
    return manifest.map((/** @type {any} */ m) => ({ ...m }))
  }

  /** @param {string} sha256 */
  function read(sha256) {
    const s = String(sha256 || '').toLowerCase()
    const hit = manifest.find((/** @type {any} */ m) => m && m.sha256 === s)
    if (!hit) return { ok: false, reason: '附件不存在' }
    const stored = String(hit.storedName || '').replace(/\\/g, '/')
    // 三段固定：ownerType/ownerId/uuid.ext。拒绝 ..、绝对路径与多余层级。
    const parts = stored.split('/')
    const valid = parts.length === 3 && parts.every(p => !!p && p !== '.' && p !== '..' && !p.includes('\0'))
    if (!valid || stored.startsWith('/')) return { ok: false, reason: '附件路径非法' }
    const file = path.join(dir, 'attachments', ...parts)
    try {
      const data = fs.readFileSync(file)
      return {
        ok: true,
        sha256: s,
        ownerType: String(hit.ownerType || ''),
        ownerId: String(hit.ownerId || ''),
        storedName: stored,
        name: String(hit.name || ''),
        bytes: data.length,
        category: String(hit.category || ''),
        sensitive: hit.sensitive === true,
        data: data.toString('base64')
      }
    } catch (_) {
      return { ok: false, reason: '附件文件读取失败' }
    }
  }

  return { setManifest, list, read }
}

module.exports = { createSyncAttachmentStore }
