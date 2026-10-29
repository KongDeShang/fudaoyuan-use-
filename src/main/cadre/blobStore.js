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

  /** @param {string} sha256Value */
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

  return {
    attachmentsRoot,
    blobRoot,
    stagingRoot,
    validSha,
    blobPath,
    stagingPath,
    ensureDirs,
    has,
    stat,
    commitBuffer,
    read,
    readChunk,
    resolveStoredName,
    listShas
  }
}

module.exports = { createBlobStore, sha256 }
