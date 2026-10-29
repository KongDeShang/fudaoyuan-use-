import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createBlobStore } = require('../src/main/cadre/blobStore.js')
const { createBlobUploader } = require('../src/main/cadre/blobUploader.js')

describe('主进程附件上传器', () => {
  it('先查远端状态，只上传缺失分块', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-uploader-'))
    const bytes = Buffer.from('abcdefgh')
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const blobStore = createBlobStore({ dir })
    blobStore.commitBuffer(sha256, bytes)
    const sent = []
    const written = new Map()
    const uploader = createBlobUploader({
      chunkSize: 4,
      concurrency: 2,
      readChunk: blobStore.readChunk,
      getRemoteState: async () => ({ ok: true, body: { verifiedOffsets: [0] } }),
      putChunk: async ({ offset, data, totalBytes }) => {
        sent.push(offset)
        written.set(offset, data)
        return {
          ok: true,
          body: { committed: written.size === totalBytes / 4 }
        }
      }
    })
    const result = await uploader.upload({ sha256, totalBytes: bytes.length, sourceDeviceId: 'dev-a' })
    expect(result.ok).toBe(true)
    expect(sent.sort((a, b) => a - b)).toEqual([4])
    rmSync(dir, { recursive: true, force: true })
  })

  it('远端已完整存在时零上传', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-uploader-'))
    const bytes = Buffer.from('same')
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const blobStore = createBlobStore({ dir })
    blobStore.commitBuffer(sha256, bytes)
    let uploads = 0
    const uploader = createBlobUploader({
      chunkSize: 4,
      readChunk: blobStore.readChunk,
      getRemoteState: async () => ({ ok: true, body: { committed: true, verifiedOffsets: [0] } }),
      putChunk: async () => { uploads += 1; return { ok: true, body: {} } }
    })
    expect((await uploader.upload({ sha256, totalBytes: 4 })).ok).toBe(true)
    expect(uploads).toBe(0)
    rmSync(dir, { recursive: true, force: true })
  })

  it('远端已有续传会话时沿用远端分块大小', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-uploader-'))
    const bytes = Buffer.from('abcdefghijkl')
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const blobStore = createBlobStore({ dir })
    blobStore.commitBuffer(sha256, bytes)
    const sent = []
    const uploader = createBlobUploader({
      chunkSize: 4,
      concurrency: 1,
      readChunk: (sha, offset, length) => {
        sent.push({ offset, length })
        return blobStore.readChunk(sha, offset, length)
      },
      getRemoteState: async () => ({
        ok: true,
        body: { chunkSize: 6, verifiedOffsets: [0] }
      }),
      putChunk: async ({ offset, data, chunkSize }) => {
        expect(chunkSize).toBe(6)
        expect(data.length).toBe(offset === 6 ? 6 : 0)
        return { ok: true, body: { committed: offset === 6 } }
      }
    })
    const result = await uploader.upload({ sha256, totalBytes: bytes.length, sourceDeviceId: 'dev-a' })
    expect(result.ok).toBe(true)
    expect(sent).toEqual([{ offset: 6, length: 6 }])
    rmSync(dir, { recursive: true, force: true })
  })

  it('断点续传与上传过程中报告真实字节进度', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-uploader-'))
    const bytes = Buffer.from('abcdefghijkl')
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const blobStore = createBlobStore({ dir })
    blobStore.commitBuffer(sha256, bytes)
    const progress = []
    const uploader = createBlobUploader({
      chunkSize: 6,
      concurrency: 1,
      readChunk: blobStore.readChunk,
      getRemoteState: async () => ({ ok: true, body: { chunkSize: 6, verifiedOffsets: [0] } }),
      putChunk: async ({ offset }) => ({ ok: true, body: { committed: offset === 6 } }),
      onProgress: (value) => progress.push(value)
    })
    expect((await uploader.upload({ sha256, totalBytes: bytes.length })).ok).toBe(true)
    expect(progress).toEqual([
      expect.objectContaining({ bytesTransferred: 6, bytesTotal: 12, percent: 50 }),
      expect.objectContaining({ bytesTransferred: 12, bytesTotal: 12, percent: 100 })
    ])
    rmSync(dir, { recursive: true, force: true })
  })
})
