/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

const crypto = require('crypto')
const { chunkOffsets } = require('../../shared/attachmentChunk.mjs')

const DEFAULT_CHUNK_SIZE = 2 * 1024 * 1024
const DEFAULT_CONCURRENCY = 4
const DEFAULT_RETRIES = 5

/** @param {number} ms */
function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 主进程附件下载引擎。网络取块通过 fetchChunk 注入，便于真实 HTTP 与单测共用。
 *
 * @param {{
 *   blobStore:any,
 *   journal:any,
 *   fetchChunk:(sha256:string, offset:number, length:number)=>Promise<any>,
 *   chunkSize?:number,
 *   concurrency?:number,
 *   maxRetries?:number,
 *   sleep?:(ms:number)=>Promise<any>,
 *   onProgress?:(progress:any)=>void
 * }} options
 */
function createBlobDownloader(options) {
  const chunkSize = Math.max(1, Number(options.chunkSize) || DEFAULT_CHUNK_SIZE)
  const concurrency = Math.max(1, Math.min(8, Number(options.concurrency) || DEFAULT_CONCURRENCY))
  const maxRetries = Math.max(1, Math.min(10, Number(options.maxRetries) || DEFAULT_RETRIES))
  const sleep = options.sleep || defaultSleep
  /** @type {Map<string, Promise<any>>} */
  const active = new Map()

  /** @param {any} input */
  async function runDownload(input) {
    const sha256 = String(input && input.sha256 || '').toLowerCase()
    const totalBytes = Math.max(0, Number(input && input.totalBytes) || 0)
    const sourceDeviceId = String(input && input.sourceDeviceId || '')
    if (!/^[0-9a-f]{64}$/.test(sha256) || totalBytes <= 0) {
      return { ok: false, errorCode: 'INVALID_INPUT', reason: '附件下载参数不完整' }
    }
    if (options.blobStore.has(sha256)) {
      return { ok: true, sha256, bytes: totalBytes, deduplicated: true }
    }

    let state = options.journal.load(sha256)
    if (state && (Number(state.totalBytes) !== totalBytes || Number(state.chunkSize) !== chunkSize)) {
      options.journal.clear(sha256)
      state = null
    }
    const prepared = options.blobStore.prepareStaging(sha256, totalBytes)
    if (!prepared.ok) {
      return { ok: false, errorCode: 'STAGING_FAILED', reason: prepared.reason }
    }
    if (state?.verifiedOffsets?.length) {
      const maxVerified = Math.max(...state.verifiedOffsets)
      const expectedSize = Math.min(totalBytes, maxVerified + chunkSize)
      if (Number(prepared.size) < expectedSize) {
        options.journal.clear(sha256)
        options.blobStore.prepareStaging(sha256, totalBytes)
        state = null
      }
    }
    const verified = new Set(state?.verifiedOffsets || [])
    if (!state) {
      const saved = options.journal.save({
        sha256,
        totalBytes,
        chunkSize,
        sourceDeviceId,
        status: 'transferring',
        verifiedOffsets: []
      })
      if (!saved.ok) return { ok: false, errorCode: 'STATE_WRITE_FAILED', reason: saved.reason }
    }

    const offsets = chunkOffsets(totalBytes, chunkSize)
    const pending = offsets.filter((item) => !verified.has(item.offset))
    let cursor = 0
    let firstError = ''
    let committedBytes = verified.size * chunkSize
    let stateLock = Promise.resolve()

    /** @param {number} offset */
    const persistVerified = (offset) => {
      stateLock = stateLock.then(async () => {
        const result = options.journal.markVerified(sha256, offset)
        if (!result.ok) throw new Error(result.reason || '传输状态写入失败')
      })
      return stateLock
    }

    /** @param {{offset:number, length:number}} item */
    async function fetchOne(item) {
      let lastReason = ''
      for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
        if (input.shouldStop && input.shouldStop()) return { stopped: true }
        const result = await options.fetchChunk(sha256, item.offset, item.length)
        if (result && result.ok && result.data) {
          const data = Buffer.isBuffer(result.data) ? result.data : Buffer.from(result.data)
          if (data.length !== item.length) {
            lastReason = '分块长度不符'
          } else {
            const chunkSha = crypto.createHash('sha256').update(data).digest('hex')
            if (result.chunkSha256 && String(result.chunkSha256).toLowerCase() !== chunkSha) {
              lastReason = '分块 SHA 不符'
            } else {
              const written = options.blobStore.writeStagingChunk(sha256, item.offset, data)
              if (!written.ok) return { error: written.reason || '分块写入失败' }
              await persistVerified(item.offset)
              verified.add(item.offset)
              committedBytes = Math.min(totalBytes, committedBytes + data.length)
              if (options.onProgress) {
                options.onProgress({
                  sha256,
                  bytesTransferred: committedBytes,
                  bytesTotal: totalBytes,
                  percent: Math.round((verified.size / offsets.length) * 100),
                  sourceDeviceId
                })
              }
              return { ok: true }
            }
          }
        } else {
          lastReason = result?.reason || '分块下载失败'
        }
        if (attempt < maxRetries) await sleep(Math.min(4000, 200 * (2 ** (attempt - 1))))
      }
      return { error: lastReason || '分块下载未完成' }
    }

    const workers = Array.from({ length: Math.min(concurrency, Math.max(1, pending.length)) }, async () => {
      while (cursor < pending.length && !firstError) {
        const item = pending[cursor]
        cursor += 1
        const result = await fetchOne(item)
        if (result.stopped) {
          firstError = 'CANCELED'
          return
        }
        if (result.error) {
          firstError = result.error
          return
        }
      }
    })
    await Promise.all(workers)

    if (firstError) {
      options.journal.save({
        ...options.journal.load(sha256),
        sha256,
        totalBytes,
        chunkSize,
        sourceDeviceId,
        status: firstError === 'CANCELED' ? 'paused' : 'failed',
        errorCode: firstError === 'CANCELED' ? 'CANCELED' : 'TRANSFER_FAILED',
        verifiedOffsets: [...verified]
      })
      options.journal.appendEvent({
        type: firstError === 'CANCELED' ? 'paused' : 'failed',
        sha256,
        bytes: committedBytes,
        sourceDeviceId,
        errorCode: firstError === 'CANCELED' ? 'CANCELED' : 'TRANSFER_FAILED'
      })
      return { ok: false, errorCode: firstError === 'CANCELED' ? 'CANCELED' : 'TRANSFER_FAILED', reason: firstError }
    }

    const committed = await options.blobStore.commitStaging(sha256)
    if (!committed.ok) {
      options.journal.save({
        ...options.journal.load(sha256),
        sha256,
        totalBytes,
        chunkSize,
        sourceDeviceId,
        status: 'failed',
        errorCode: 'CHECKSUM_MISMATCH',
        verifiedOffsets: [...verified]
      })
      options.journal.appendEvent({
        type: 'failed',
        sha256,
        bytes: committed.bytes || totalBytes,
        sourceDeviceId,
        errorCode: 'CHECKSUM_MISMATCH'
      })
      return { ok: false, errorCode: 'CHECKSUM_MISMATCH', reason: committed.reason }
    }
    options.journal.save({
      sha256,
      totalBytes,
      chunkSize,
      sourceDeviceId,
      status: 'committed',
      verifiedOffsets: offsets.map((item) => item.offset),
      errorCode: ''
    })
    options.journal.appendEvent({
      type: 'committed',
      sha256,
      bytes: totalBytes,
      sourceDeviceId
    })
    return {
      ok: true,
      sha256,
      bytes: totalBytes,
      deduplicated: committed.deduplicated === true
    }
  }

  /** @param {any} input */
  function download(input) {
    const sha = String(input && input.sha256 || '').toLowerCase()
    if (active.has(sha)) return active.get(sha)
    const job = runDownload(input).finally(() => active.delete(sha))
    active.set(sha, job)
    return job
  }

  return { download }
}

module.exports = { createBlobDownloader }
