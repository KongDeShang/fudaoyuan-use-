/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

const path = require('path')
const fs = require('fs')
const { normalizeManifest } = require('../../shared/syncManifest.mjs')
const { createBlobStore } = require('./blobStore')

/**
 * 附件传输的后端（S-1）：缓存本机附件清单，按 sha256 读回文件字节。
 * 清单由渲染层提供（它才有 store.attachments 元数据），文件落在
 * `<dir>/attachments/<ownerType>/<ownerId>/<uuid>.<ext>`。
 *
 * B3-1：除整读外补 `stat`（只取大小）与 `readChunk`（按偏移读一段），
 * 供大附件分块断点续传 —— 不再把整个文件 base64 塞进一次 JSON。
 */

/** v2 二进制单块上限 4MB；v1 JSON 仍由调用方使用更小分块。 */
const MAX_CHUNK_BYTES = 4 * 1024 * 1024

/** @param {{dir:string, blobStore?:ReturnType<typeof createBlobStore>}} options */
function createSyncAttachmentStore({ dir, blobStore: injectedBlobStore }) {
  const blobStore = injectedBlobStore || createBlobStore({ dir })
  const manifestFile = path.join(dir, 'cadre-sync', 'attachment-manifest.json')
  /** @type {any[]} */
  let manifest = []
  try {
    const saved = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
    manifest = normalizeManifest(saved)
  } catch (_) {
    manifest = []
  }

  function saveManifest() {
    fs.mkdirSync(path.dirname(manifestFile), { recursive: true })
    const temp = `${manifestFile}.${process.pid}.tmp`
    fs.writeFileSync(temp, JSON.stringify(manifest, null, 2))
    fs.renameSync(temp, manifestFile)
  }

  /** @param {any[]} next */
  function setManifest(next) {
    manifest = normalizeManifest(next)
    saveManifest()
    return { ok: true, count: manifest.length }
  }

  /** @param {any} entry */
  function upsert(entry) {
    const next = normalizeManifest([...manifest, entry])
    manifest = next
    saveManifest()
    return { ok: true, entry: next.find((item) => item.sha256 === String(entry && entry.sha256 || '').toLowerCase()) || null }
  }

  function list() {
    return manifest.map((/** @type {any} */ m) => ({ ...m }))
  }

  /**
   * 解析 sha256 → 合法文件路径；失败返回 {ok:false, reason}。
   * @param {string} sha256
   * @returns {{ok:true, hit:any, file:string} | {ok:false, reason:string}}
   */
  function resolveFile(sha256) {
    const s = String(sha256 || '').toLowerCase()
    const hit = manifest.find((/** @type {any} */ m) => m && m.sha256 === s)
    if (!hit) return { ok: false, reason: '附件不存在' }
    const stored = String(hit.storedName || '').replace(/\\/g, '/')
    const blobPath = blobStore.resolveStoredName(stored)
    if (blobPath) {
      if (path.basename(blobPath) !== String(hit.sha256 || '').toLowerCase()) {
        return { ok: false, reason: '附件路径非法' }
      }
      return { ok: true, hit, file: blobPath }
    }
    // 三段固定：ownerType/ownerId/uuid.ext。拒绝 ..、绝对路径与多余层级。
    const parts = stored.split('/')
    const valid = parts.length === 3 && parts.every(p => !!p && p !== '.' && p !== '..' && !p.includes('\0'))
    if (!valid || stored.startsWith('/')) return { ok: false, reason: '附件路径非法' }
    return {
      ok: true,
      hit,
      file: path.join(dir, 'attachments', ...parts)
    }
  }

  /** @param {string} sha256 */
  function read(sha256) {
    const r = resolveFile(sha256)
    if (!r.ok) return r
    try {
      const data = fs.readFileSync(r.file)
      return {
        ok: true,
        sha256: String(sha256 || '').toLowerCase(),
        ownerType: String(r.hit.ownerType || ''),
        ownerId: String(r.hit.ownerId || ''),
        storedName: String(r.hit.storedName || ''),
        name: String(r.hit.name || ''),
        bytes: data.length,
        category: String(r.hit.category || ''),
        sensitive: r.hit.sensitive === true,
        data: data.toString('base64')
      }
    } catch (_) {
      return { ok: false, reason: '附件文件读取失败' }
    }
  }

  /** 只取文件大小与元数据（不读字节），供分块前的 stat。 */
  /** @param {string} sha256 */
  function stat(sha256) {
    const r = resolveFile(sha256)
    if (!r.ok) return r
    try {
      const size = fs.statSync(r.file).size
      return {
        ok: true,
        sha256: String(sha256 || '').toLowerCase(),
        bytes: size,
        name: String(r.hit.name || ''),
        ownerType: String(r.hit.ownerType || ''),
        ownerId: String(r.hit.ownerId || ''),
        category: String(r.hit.category || ''),
        sensitive: r.hit.sensitive === true
      }
    } catch (_) {
      return { ok: false, reason: '附件文件读取失败' }
    }
  }

  /**
   * 按偏移读一段字节（含边界）。offset 必须是 0 或合法游标，length 有上限。
   * @param {string} sha256
   * @param {number} offset
   * @param {number} length
   */
  function readChunk(sha256, offset, length) {
    const r = resolveFile(sha256)
    if (!r.ok) return r
    const off = Number(offset)
    const len = Number(length)
    if (!Number.isInteger(off) || off < 0) return { ok: false, reason: '偏移量非法' }
    if (!Number.isInteger(len) || len <= 0 || len > MAX_CHUNK_BYTES) {
      return { ok: false, reason: `分块长度需在 1–${MAX_CHUNK_BYTES} 字节之间` }
    }
    try {
      const fd = fs.openSync(r.file, 'r')
      try {
        const stat = fs.fstatSync(fd)
        if (off >= stat.size) return { ok: false, reason: '偏移量超出文件范围' }
        const want = Math.min(len, stat.size - off)
        const buf = Buffer.alloc(want)
        let read = 0
        while (read < want) {
          const n = fs.readSync(fd, buf, read, want - read, off + read)
          if (n <= 0) break
          read += n
        }
        return {
          ok: true,
          sha256: String(sha256 || '').toLowerCase(),
          offset: off,
          bytes: read,
          total: stat.size,
          data: buf.subarray(0, read).toString('base64')
        }
      } finally {
        fs.closeSync(fd)
      }
    } catch (_) {
      return { ok: false, reason: '附件分块读取失败' }
    }
  }

  /** 异步分块读取，避免 4MB 文件 I/O 阻塞 Electron 主进程。 */
  /** @param {string} sha256 @param {number} offset @param {number} length */
  async function readChunkAsync(sha256, offset, length) {
    const r = resolveFile(sha256)
    if (!r.ok) return r
    const off = Number(offset)
    const len = Number(length)
    if (!Number.isInteger(off) || off < 0) return { ok: false, reason: '偏移量非法' }
    if (!Number.isInteger(len) || len <= 0 || len > MAX_CHUNK_BYTES) {
      return { ok: false, reason: `分块长度需在 1–${MAX_CHUNK_BYTES} 字节之间` }
    }
    let handle
    try {
      handle = await fs.promises.open(r.file, 'r')
      const fileStat = await handle.stat()
      if (off >= fileStat.size) return { ok: false, reason: '偏移量超出文件范围' }
      const want = Math.min(len, fileStat.size - off)
      const data = Buffer.alloc(want)
      const result = await handle.read(data, 0, want, off)
      return {
        ok: true,
        sha256: String(sha256 || '').toLowerCase(),
        offset: off,
        bytes: result.bytesRead,
        total: fileStat.size,
        data: data.subarray(0, result.bytesRead).toString('base64')
      }
    } catch (_) {
      return { ok: false, reason: '附件分块读取失败' }
    } finally {
      if (handle) await handle.close().catch(() => {})
    }
  }

  /**
   * 退出班级时清空本机同步附件清单。
   * 清单里的 storedName 可能指向业务附件原文件，所以这里只清索引，
   * 真正的同步 blob 副本由 blobStore.clearClassBlobs() 清理。
   */
  function clearManifest() {
    manifest = []
    saveManifest()
    return { ok: true }
  }

  return { setManifest, upsert, list, read, stat, readChunk, readChunkAsync, clearManifest }
}

module.exports = { createSyncAttachmentStore }
