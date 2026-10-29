/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

const { chunkOffsets } = require('../../shared/attachmentChunk.mjs')

/** @param {number} ms */
function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * @param {{
 *   readChunk:(sha256:string, offset:number, length:number)=>any,
 *   getRemoteState:(sha256:string, totalBytes:number)=>Promise<any>,
 *   putChunk:(input:any)=>Promise<any>,
 *   chunkSize?:number,
 *   concurrency?:number,
 *   maxRetries?:number,
 *   sleep?:(ms:number)=>Promise<any>,
 *   onProgress?:(progress:any)=>void
 * }} options
 */
function createBlobUploader(options) {
  const chunkSize = Math.max(1, Number(options.chunkSize) || 2 * 1024 * 1024)
  const concurrency = Math.max(1, Math.min(6, Number(options.concurrency) || 4))
  const maxRetries = Math.max(1, Math.min(10, Number(options.maxRetries) || 5))
  const sleep = options.sleep || defaultSleep

  /** @param {any} input */
  async function upload(input) {
    const sha256 = String(input?.sha256 || '').toLowerCase()
    const totalBytes = Math.max(0, Number(input?.totalBytes) || 0)
    if (!/^[0-9a-f]{64}$/.test(sha256) || !totalBytes) {
      return { ok: false, reason: '附件上传参数不完整' }
    }
    const remote = await options.getRemoteState(sha256, totalBytes)
    if (!remote || remote.ok !== true) {
      return { ok: false, reason: remote?.reason || '远端附件状态不可用' }
    }
    if (remote.body?.committed) return { ok: true, committed: true, uploaded: 0 }
    if (Number(remote.body?.totalBytes) > 0 && Number(remote.body.totalBytes) !== totalBytes) {
      return { ok: false, reason: '远端附件大小与本机不一致' }
    }
    const sessionChunkSize = Math.max(1, Number(remote.body?.chunkSize) || chunkSize)
    const existing = new Set(remote.body?.verifiedOffsets || [])
    const allChunks = chunkOffsets(totalBytes, sessionChunkSize)
    const pending = allChunks.filter((item) => !existing.has(item.offset))
    let transferredBytes = allChunks
      .filter((item) => existing.has(item.offset))
      .reduce((sum, item) => sum + item.length, 0)
    const reportProgress = () => {
      if (!options.onProgress) return
      options.onProgress({
        sha256,
        bytesTransferred: Math.min(totalBytes, transferredBytes),
        bytesTotal: totalBytes,
        percent: Math.round((Math.min(totalBytes, transferredBytes) / totalBytes) * 100),
        sourceDeviceId: String(input.sourceDeviceId || '')
      })
    }
    reportProgress()
    let cursor = 0
    let uploaded = 0
    let firstError = ''
    let committed = false

    /** @param {any} item */
    async function sendOne(item) {
      const source = options.readChunk(sha256, item.offset, item.length)
      if (!source || source.ok !== true || !source.data) return { error: source?.reason || '本地附件不存在' }
      const data = Buffer.isBuffer(source.data) ? source.data : Buffer.from(source.data)
      let reason = ''
      for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
        const result = await options.putChunk({
          sha256,
          totalBytes,
          chunkSize: sessionChunkSize,
          offset: item.offset,
          sourceDeviceId: String(input.sourceDeviceId || ''),
          data
        })
        if (result && result.ok === true) {
          uploaded += 1
          transferredBytes += item.length
          reportProgress()
          if (result.body?.committed) committed = true
          return { ok: true }
        }
        reason = result?.reason || '附件分块上传失败'
        if (attempt < maxRetries) await sleep(Math.min(4000, 200 * (2 ** (attempt - 1))))
      }
      return { error: reason }
    }

    const workers = Array.from({ length: Math.min(concurrency, Math.max(1, pending.length)) }, async () => {
      while (cursor < pending.length && !firstError) {
        const item = pending[cursor]
        cursor += 1
        const result = await sendOne(item)
        if (result.error) {
          firstError = result.error
          return
        }
      }
    })
    await Promise.all(workers)
    if (firstError) return { ok: false, reason: firstError, uploaded }
    return { ok: true, committed, uploaded }
  }

  return { upload }
}

module.exports = { createBlobUploader }
