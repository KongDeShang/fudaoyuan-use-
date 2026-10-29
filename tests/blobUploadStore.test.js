import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createBlobStore } = require('../src/main/cadre/blobStore.js')
const { createTransferJournal } = require('../src/main/cadre/transferJournal.js')
const { createBlobUploadStore } = require('../src/main/cadre/blobUploadStore.js')

const bytes = Buffer.from('0123456789abcdefghij')
const sha256 = createHash('sha256').update(bytes).digest('hex')

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'ew-blob-upload-'))
  const blobStore = createBlobStore({ dir })
  const journal = createTransferJournal({ dir })
  return { dir, blobStore, journal, uploads: createBlobUploadStore({ blobStore, journal, chunkSize: 4 }) }
}

describe('接收端持久化分块上传', () => {
  it('乱序接收分块，状态可查询，集齐后自动提交', async () => {
    const { dir, blobStore, uploads } = setup()
    expect((await uploads.writeChunk({
      sha256, totalBytes: 20, offset: 8, sourceDeviceId: 'dev-a', data: bytes.subarray(8, 12)
    })).ok).toBe(true)
    expect((await uploads.writeChunk({
      sha256, totalBytes: 20, offset: 0, sourceDeviceId: 'dev-a', data: bytes.subarray(0, 4)
    })).ok).toBe(true)
    expect(uploads.state(sha256).verifiedOffsets).toEqual([0, 8])
    for (const offset of [4, 12, 16]) {
      const result = await uploads.writeChunk({
        sha256, totalBytes: 20, offset, sourceDeviceId: 'dev-a', data: bytes.subarray(offset, offset + 4)
      })
      if (offset === 16) expect(result.committed).toBe(true)
    }
    expect(blobStore.read(sha256).data.equals(bytes)).toBe(true)
    rmSync(dir, { recursive: true, force: true })
  })

  it('相同分块重复写入保持幂等', async () => {
    const { dir, uploads } = setup()
    const chunk = { sha256, totalBytes: 20, offset: 0, sourceDeviceId: 'dev-a', data: bytes.subarray(0, 4) }
    expect((await uploads.writeChunk(chunk)).ok).toBe(true)
    expect((await uploads.writeChunk(chunk)).ok).toBe(true)
    expect(uploads.state(sha256).verifiedOffsets).toEqual([0])
    rmSync(dir, { recursive: true, force: true })
  })

  it('拒绝越界、未对齐或长度不符的分块，不推进续传状态', async () => {
    const { dir, uploads } = setup()
    expect((await uploads.writeChunk({
      sha256, totalBytes: 20, offset: 19, chunkSize: 4, sourceDeviceId: 'dev-a', data: bytes.subarray(19)
    }))).toMatchObject({ ok: false })
    expect((await uploads.writeChunk({
      sha256, totalBytes: 20, offset: 2, chunkSize: 4, sourceDeviceId: 'dev-a', data: bytes.subarray(2, 6)
    }))).toMatchObject({ ok: false })
    expect((await uploads.writeChunk({
      sha256, totalBytes: 20, offset: 0, chunkSize: 4, sourceDeviceId: 'dev-a', data: bytes.subarray(0, 3)
    }))).toMatchObject({ ok: false })
    expect(uploads.state(sha256)).toBeNull()
    rmSync(dir, { recursive: true, force: true })
  })

  it('沿用首次会话的合法分块大小，避免跨重启后位图边界漂移', async () => {
    const { dir, uploads } = setup()
    expect((await uploads.writeChunk({
      sha256, totalBytes: 20, offset: 0, chunkSize: 4, sourceDeviceId: 'dev-a', data: bytes.subarray(0, 4)
    })).ok).toBe(true)
    expect((await uploads.writeChunk({
      sha256, totalBytes: 20, offset: 4, chunkSize: 8, sourceDeviceId: 'dev-a', data: bytes.subarray(4, 12)
    }))).toMatchObject({ ok: false })
    expect(uploads.state(sha256).chunkSize).toBe(4)
    rmSync(dir, { recursive: true, force: true })
  })
})
