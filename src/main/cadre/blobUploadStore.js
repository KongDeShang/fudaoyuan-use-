/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

const { chunkOffsets } = require('../../shared/attachmentChunk.mjs')

/**
 * 接收端 blob 上传状态。分块写入 staging，集齐全部 offset 后原子提交。
 * @param {{blobStore:any, journal:any, chunkSize?:number}} options
 */
function createBlobUploadStore({ blobStore, journal, chunkSize = 2 * 1024 * 1024 }) {
  const defaultSize = Math.max(1, Number(chunkSize) || 2 * 1024 * 1024)
  /** @type {Map<string, Promise<any>>} */
  const locks = new Map()

  /** @param {string} sha256 @param {()=>Promise<any>} task */
  function withLock(sha256, task) {
    const previous = locks.get(sha256) || Promise.resolve()
    const current = previous.catch(() => null).then(task)
    locks.set(sha256, current)
    return current.finally(() => {
      if (locks.get(sha256) === current) locks.delete(sha256)
    })
  }

  /** @param {string} sha256 */
  function state(sha256) {
    return journal.load(String(sha256 || '').toLowerCase())
  }

  /**
   * @param {{sha256:string,totalBytes:number,offset:number,sourceDeviceId:string,data:Buffer,chunkSize?:number}} input
   */
  function writeChunk(input) {
    const sha256 = String(input.sha256 || '').toLowerCase()
    const totalBytes = Math.max(0, Number(input.totalBytes) || 0)
    const offset = Number(input.offset)
    const data = Buffer.isBuffer(input.data) ? input.data : Buffer.from(input.data || [])
    return withLock(sha256, async () => {
      if (blobStore.has(sha256)) {
        const blob = blobStore.stat(sha256)
        if (!blob.ok || Number(blob.bytes) !== totalBytes) {
          return { ok: false, reason: '附件总大小与已有文件不一致' }
        }
        return { ok: true, committed: true, deduplicated: true, bytesTotal: totalBytes }
      }
      const current = journal.load(sha256)
      if (current && Number(current.totalBytes) !== totalBytes) {
        return { ok: false, reason: '附件总大小与已有会话不一致' }
      }
      const requestedChunkSize = Math.max(1, Number(input.chunkSize) || defaultSize)
      if (current && Number(current.chunkSize) !== requestedChunkSize) {
        return { ok: false, reason: '分块大小与已有会话不一致' }
      }
      const sessionChunkSize = current ? Number(current.chunkSize) : requestedChunkSize
      const expectedChunk = chunkOffsets(totalBytes, sessionChunkSize).find((item) => item.offset === offset)
      if (!expectedChunk || expectedChunk.length !== data.length) {
        return { ok: false, reason: '分块偏移或长度不符合续传会话' }
      }
      if (!current) {
        const prepared = blobStore.prepareStaging(sha256, totalBytes)
        if (!prepared.ok) return prepared
        const saved = journal.save({
          sha256,
          totalBytes,
          chunkSize: sessionChunkSize,
          sourceDeviceId: String(input.sourceDeviceId || ''),
          status: 'transferring',
          verifiedOffsets: []
        })
        if (!saved.ok) return saved
      }
      const written = blobStore.writeStagingChunk(sha256, offset, data)
      if (!written.ok) return written
      const marked = journal.markVerified(sha256, offset)
      if (!marked.ok) return marked
      const stateNow = marked.state
      const expected = chunkOffsets(totalBytes, sessionChunkSize)
      const complete = expected.every((item) => stateNow.verifiedOffsets.includes(item.offset))
      if (!complete) {
        return { ok: true, committed: false, verifiedOffsets: stateNow.verifiedOffsets, bytesTotal: totalBytes }
      }
      const committed = await blobStore.commitStaging(sha256)
      if (!committed.ok) {
        journal.save({ ...stateNow, status: 'failed', errorCode: 'CHECKSUM_MISMATCH' })
        return { ok: false, reason: committed.reason || '附件校验失败' }
      }
      journal.save({
        ...stateNow,
        status: 'committed',
        errorCode: ''
      })
      journal.appendEvent({
        type: 'committed',
        sha256,
        bytes: totalBytes,
        sourceDeviceId: String(input.sourceDeviceId || '')
      })
      return {
        ok: true,
        committed: true,
        deduplicated: committed.deduplicated === true,
        bytesTotal: totalBytes
      }
    })
  }

  return { state, writeChunk }
}

module.exports = { createBlobUploadStore }
