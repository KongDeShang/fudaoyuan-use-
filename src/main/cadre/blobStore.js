/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

const path = require('path')
const fs = require('fs')
const crypto = require('crypto')

const SHA256_RE = /^[0-9a-f]{64}$/i

/** @param {Buffer} data */
function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex')
}

/**
 * 内容寻址附件仓库。正式文件放在 attachments/_blobs/<sha256>，因此现有
 * 完整备份会随 attachments 根一起收集。
 *
 * @param {{dir:string}} options
 */
function createBlobStore({ dir }) {
  const attachmentsRoot = path.join(dir, 'attachments')
  const blobRoot = path.join(attachmentsRoot, '_blobs')
  const stagingRoot = path.join(attachmentsRoot, '_staging')
  const refsFile = path.join(dir, 'cadre-sync', 'attachment-refs.json')

  function loadRefs() {
    try {
      const parsed = JSON.parse(fs.readFileSync(refsFile, 'utf8'))
      return parsed && parsed.refs && typeof parsed.refs === 'object' ? parsed : { version: 1, refs: {} }
    } catch (_) {
      return { version: 1, refs: {} }
    }
  }

  /** @param {any} value */
  function saveRefs(value) {
    fs.mkdirSync(path.dirname(refsFile), { recursive: true })
    const temp = `${refsFile}.${process.pid}.tmp`
    fs.writeFileSync(temp, JSON.stringify(value, null, 2))
    fs.renameSync(temp, refsFile)
  }

  /** @param {any} sha256Value */
  function validSha(sha256Value) {
    const value = String(sha256Value || '').toLowerCase()
    return SHA256_RE.test(value) ? value : ''
  }

  /** @param {string} sha256Value */
  function blobPath(sha256Value) {
    const sha = validSha(sha256Value)
    return sha ? path.join(blobRoot, sha) : ''
  }

  /** @param {string} sha256Value */
  function stagingPath(sha256Value) {
    const sha = validSha(sha256Value)
    return sha ? path.join(stagingRoot, `${sha}.part`) : ''
  }

  function ensureDirs() {
    fs.mkdirSync(blobRoot, { recursive: true })
    fs.mkdirSync(stagingRoot, { recursive: true })
  }

  /** @param {string} sha256Value */
  function has(sha256Value) {
    const target = blobPath(sha256Value)
    return !!target && fs.existsSync(target)
  }

  /** @param {string} sha256Value */
  function stat(sha256Value) {
    const target = blobPath(sha256Value)
    if (!target) return { ok: false, reason: '附件 SHA 非法' }
    try {
      const value = fs.statSync(target)
      if (!value.isFile()) return { ok: false, reason: '附件不是文件' }
      return { ok: true, bytes: value.size, path: target }
    } catch (_) {
      return { ok: false, reason: '附件不存在' }
    }
  }

  /**
   * @param {string} sha256Value
   * @param {Buffer|Uint8Array|string} data
   */
  function commitBuffer(sha256Value, data) {
    const sha = validSha(sha256Value)
    if (!sha) return { ok: false, reason: '附件 SHA 非法' }
    let buffer
    try {
      buffer = Buffer.isBuffer(data) ? data : Buffer.from(/** @type {any} */ (data))
    } catch (_) {
      return { ok: false, reason: '附件内容无效' }
    }
    if (!buffer.length) return { ok: false, reason: '附件内容为空' }
    const actual = sha256(buffer)
    if (actual !== sha) return { ok: false, reason: '附件 SHA 校验失败', actual }

    ensureDirs()
    const target = blobPath(sha)
    if (fs.existsSync(target)) return { ok: true, sha256: sha, bytes: buffer.length, deduplicated: true }

    const temp = path.join(stagingRoot, `${sha}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`)
    try {
      fs.writeFileSync(temp, buffer)
      try {
        fs.renameSync(temp, target)
      } catch (error) {
        if (fs.existsSync(target)) {
          fs.rmSync(temp, { force: true })
          return { ok: true, sha256: sha, bytes: buffer.length, deduplicated: true }
        }
        throw error
      }
      return { ok: true, sha256: sha, bytes: buffer.length, deduplicated: false }
    } catch (error) {
      try { fs.rmSync(temp, { force: true }) } catch (_) {}
      return { ok: false, reason: (error && error.message) || String(error) }
    }
  }

  /** @param {string} sha256Value */
  function read(sha256Value) {
    const target = blobPath(sha256Value)
    if (!target) return { ok: false, reason: '附件 SHA 非法' }
    try {
      const data = fs.readFileSync(target)
      return { ok: true, data, bytes: data.length, path: target }
    } catch (_) {
      return { ok: false, reason: '附件不存在' }
    }
  }

  /**
   * @param {string} sha256Value
   * @param {number} offset
   * @param {number} length
   */
  function readChunk(sha256Value, offset, length) {
    const target = blobPath(sha256Value)
    if (!target) return { ok: false, reason: '附件 SHA 非法' }
    const off = Number(offset)
    const len = Number(length)
    if (!Number.isInteger(off) || off < 0 || !Number.isInteger(len) || len <= 0) {
      return { ok: false, reason: '分块范围非法' }
    }
    try {
      const fd = fs.openSync(target, 'r')
      try {
        const total = fs.fstatSync(fd).size
        if (off >= total) return { ok: false, reason: '偏移量超出文件范围' }
        const want = Math.min(len, total - off)
        const data = Buffer.alloc(want)
        let readBytes = 0
        while (readBytes < want) {
          const count = fs.readSync(fd, data, readBytes, want - readBytes, off + readBytes)
          if (count <= 0) break
          readBytes += count
        }
        return { ok: true, offset: off, bytes: readBytes, total, data: data.subarray(0, readBytes) }
      } finally {
        fs.closeSync(fd)
      }
    } catch (_) {
      return { ok: false, reason: '附件不存在' }
    }
  }

  /** @param {string} sha256Value @param {number} totalBytes */
  function prepareStaging(sha256Value, totalBytes) {
    const target = stagingPath(sha256Value)
    const total = Math.max(0, Number(totalBytes) || 0)
    if (!target || !total) return { ok: false, reason: 'staging 参数非法' }
    ensureDirs()
    try {
      if (fs.existsSync(target) && fs.statSync(target).size > total) fs.rmSync(target, { force: true })
      if (!fs.existsSync(target)) fs.closeSync(fs.openSync(target, 'w'))
      return { ok: true, path: target, size: fs.statSync(target).size }
    } catch (error) {
      return { ok: false, reason: (error && error.message) || String(error) }
    }
  }

  /** @param {string} sha256Value @param {number} offset @param {Buffer|Uint8Array} data */
  function writeStagingChunk(sha256Value, offset, data) {
    const target = stagingPath(sha256Value)
    const off = Number(offset)
    if (!target || !Number.isInteger(off) || off < 0) return { ok: false, reason: 'staging 写入参数非法' }
    let buffer
    try {
      buffer = Buffer.isBuffer(data) ? data : Buffer.from(/** @type {any} */ (data))
    } catch (_) {
      return { ok: false, reason: 'staging 写入内容无效' }
    }
    ensureDirs()
    try {
      if (!fs.existsSync(target)) fs.closeSync(fs.openSync(target, 'w'))
      const fd = fs.openSync(target, 'r+')
      try {
        let written = 0
        while (written < buffer.length) {
          written += fs.writeSync(fd, buffer, written, buffer.length - written, off + written)
        }
      } finally {
        fs.closeSync(fd)
      }
      return { ok: true, bytes: buffer.length }
    } catch (error) {
      return { ok: false, reason: (error && error.message) || String(error) }
    }
  }

  /** @param {string} sha256Value */
  function commitStaging(sha256Value) {
    const sha = validSha(sha256Value)
    const source = stagingPath(sha)
    if (!sha || !source || !fs.existsSync(source)) {
      return Promise.resolve({ ok: false, reason: 'staging 文件不存在' })
    }
    return new Promise((resolve) => {
      const hash = crypto.createHash('sha256')
      let bytes = 0
      fs.createReadStream(source)
        .on('data', (chunk) => {
          hash.update(chunk)
          bytes += chunk.length
        })
        .on('error', (error) => resolve({ ok: false, reason: (error && error.message) || String(error) }))
        .on('end', () => {
          const actual = hash.digest('hex')
          if (actual !== sha) {
            resolve({ ok: false, reason: '附件 SHA 校验失败', actual, bytes })
            return
          }
          ensureDirs()
          const target = blobPath(sha)
          try {
            if (fs.existsSync(target)) {
              fs.rmSync(source, { force: true })
              resolve({ ok: true, sha256: sha, bytes, deduplicated: true })
              return
            }
            fs.renameSync(source, target)
            resolve({ ok: true, sha256: sha, bytes, deduplicated: false })
          } catch (error) {
            resolve({ ok: false, reason: (error && error.message) || String(error) })
          }
        })
    })
  }

  /** @param {string} storedName */
  function resolveStoredName(storedName) {
    const value = String(storedName || '').replace(/\\/g, '/')
    const match = value.match(/^_blobs\/([0-9a-f]{64})$/i)
    if (!match) return null
    return blobPath(match[1])
  }

  function listShas() {
    if (!fs.existsSync(blobRoot)) return []
    return fs.readdirSync(blobRoot, { withFileTypes: true })
      .filter((entry) => entry.isFile() && SHA256_RE.test(entry.name))
      .map((entry) => entry.name.toLowerCase())
  }

  /** @param {any} input */
  function addReference(input) {
    const state = loadRefs()
    const fileId = String(input?.fileId || '')
    const sha = validSha(input?.sha256)
    const ownerType = String(input?.ownerType || '')
    const ownerId = String(input?.ownerId || '')
    if (!fileId || !sha || !ownerType || !ownerId) return { ok: false, reason: '附件引用字段不完整' }
    // L-6：同一 fileId 只能指向同一份内容。已配对设备不能把同编号附件换成别的 sha
    // （那等于悄悄替换了别人已经看过的材料），内容不同一律拒绝并留痕。
    const sameId = state.refs[fileId]
    if (sameId && !sameId.deletedAt && sameId.sha256 !== sha) {
      return {
        ok: false,
        reason: '同一附件编号已指向另一份内容，已拒绝替换',
        conflict: { fileId, existingSha256: sameId.sha256, incomingSha256: sha }
      }
    }
    const existing = Object.values(state.refs).find((/** @type {any} */ ref) =>
      ref && ref.sha256 === sha
      && ref.ownerType === ownerType
      && ref.ownerId === ownerId
      && ref.name === String(input?.name || '')
      && !ref.deletedAt
    )
    if (existing) return { ok: true, reference: { ...existing }, deduplicated: true }
    state.refs[fileId] = {
      fileId,
      sha256: sha,
      ownerType,
      ownerId,
      name: String(input?.name || ''),
      ext: String(input?.ext || '').toLowerCase(),
      bytes: Math.max(0, Number(input?.bytes) || 0),
      createdAt: String(input?.createdAt || new Date().toISOString()),
      deletedAt: null
    }
    try {
      saveRefs(state)
      return { ok: true, reference: { ...state.refs[fileId] }, deduplicated: false }
    } catch (error) {
      return { ok: false, reason: (error && error.message) || String(error) }
    }
  }

  /** @param {{fileId?:string, sha256?:string, ownerType?:string, ownerId?:string, name?:string}} input */
  function findReference(input = {}) {
    const state = loadRefs()
    if (input.fileId && state.refs[input.fileId]) return { ...state.refs[input.fileId] }
    const sha = validSha(input.sha256)
    return Object.values(state.refs)
      .find((/** @type {any} */ ref) => ref
        && (!sha || ref.sha256 === sha)
        && (!input.ownerType || ref.ownerType === input.ownerType)
        && (!input.ownerId || ref.ownerId === input.ownerId)
        && (!input.name || ref.name === input.name)
        && !ref.deletedAt) || null
  }

  /** @param {string} sha256Value */
  function referencesForSha(sha256Value) {
    const sha = validSha(sha256Value)
    if (!sha) return []
    const state = loadRefs()
    return Object.values(state.refs).filter((/** @type {any} */ ref) => ref && ref.sha256 === sha)
  }

  /** @param {string} fileId */
  function removeReference(fileId) {
    const state = loadRefs()
    const ref = state.refs[String(fileId || '')]
    if (!ref) return { ok: false, reason: '附件引用不存在' }
    ref.deletedAt = new Date().toISOString()
    try {
      saveRefs(state)
      return {
        ok: true,
        reference: { ...ref },
        activeReferences: Object.values(state.refs).filter((/** @type {any} */ item) =>
          item && item.sha256 === ref.sha256 && !item.deletedAt).length
      }
    } catch (error) {
      return { ok: false, reason: (error && error.message) || String(error) }
    }
  }

  /** @param {string} fileId */
  function restoreReference(fileId) {
    const state = loadRefs()
    const ref = state.refs[String(fileId || '')]
    if (!ref) return { ok: false, reason: '附件引用不存在' }
    ref.deletedAt = null
    try {
      saveRefs(state)
      return { ok: true, reference: { ...ref } }
    } catch (error) {
      return { ok: false, reason: (error && error.message) || String(error) }
    }
  }

  /** @param {string} ownerType @param {string} ownerId */
  function ownerUsage(ownerType, ownerId) {
    const state = loadRefs()
    const active = Object.values(state.refs).filter((/** @type {any} */ ref) =>
      ref && ref.ownerType === ownerType && ref.ownerId === ownerId && !ref.deletedAt)
    return {
      files: active.length,
      bytes: active.reduce((sum, ref) => sum + Number(ref.bytes || 0), 0)
    }
  }

  /** @param {{now?:number, graceMs?:number}} [options] */
  function auditGarbage(options = {}) {
    const now = Number(options.now) || Date.now()
    const graceMs = Math.max(0, Number(options.graceMs) || 30 * 24 * 60 * 60 * 1000)
    const cutoff = now - graceMs
    const shas = listShas()
    const orphanShas = []
    let reclaimBytes = 0
    for (const sha of shas) {
      const refs = referencesForSha(sha)
      const active = refs.filter((reference) => !reference.deletedAt)
      if (active.length) continue
      const latestDeleted = refs
        .map((reference) => Date.parse(reference.deletedAt || ''))
        .filter(Number.isFinite)
        .sort((a, b) => b - a)[0]
      const statValue = stat(sha)
      const modified = statValue.ok && statValue.path ? fs.statSync(statValue.path).mtimeMs : now
      if (refs.length && !(latestDeleted && latestDeleted <= cutoff)) continue
      if (!refs.length && modified > cutoff) continue
      orphanShas.push(sha)
      reclaimBytes += Number(statValue.bytes) || 0
    }
    return { totalBlobs: shas.length, orphanShas, reclaimBytes, cutoff: new Date(cutoff).toISOString() }
  }

  /**
   * 退出班级时清理同步专属的 blob 缓存（`_blobs` / `_staging` / 引用表）。
   *
   * 边界：`attachments/<ownerType>/<ownerId>/` 下的业务附件**不碰** —— 那是渲染层
   * 业务库的文件，unbind 的既定语义是不动业务数据。内容寻址的 blob 是同步副本，
   * 留着会让下一个班按相同 ownerId 读到旧班文件（B-8 跨班串数据）。
   *
   * 只删两个专用目录中的普通文件，不递归删子目录：将来若加分层，不会因为
   * 这里的一次"顺手清干净"把新结构一起端掉。
   *
   * @returns {{ok:boolean, files:number, bytes:number}}
   */
  function clearClassBlobs() {
    let files = 0
    let bytes = 0
    for (const root of [blobRoot, stagingRoot]) {
      /** @type {string[]} */
      let names
      try { names = fs.readdirSync(root) } catch (_) { continue }
      for (const name of names) {
        const target = path.join(root, name)
        try {
          const info = fs.lstatSync(target)
          if (!info.isFile()) continue
          bytes += info.size
          fs.rmSync(target, { force: true })
          files += 1
        } catch (_) {
          // 单个文件删不掉不阻断退出班级；诊断事件里会带上清理数量供核对
        }
      }
    }
    try { saveRefs({ version: 1, refs: {} }) } catch (_) {}
    return { ok: true, files, bytes }
  }

  return {
    attachmentsRoot,
    blobRoot,
    stagingRoot,
    clearClassBlobs,
    validSha,
    blobPath,
    stagingPath,
    ensureDirs,
    has,
    stat,
    commitBuffer,
    read,
    readChunk,
    prepareStaging,
    writeStagingChunk,
    commitStaging,
    resolveStoredName,
    listShas,
    addReference,
    findReference,
    referencesForSha,
    removeReference,
    restoreReference,
    ownerUsage,
    auditGarbage
  }
}

module.exports = { createBlobStore, sha256 }
