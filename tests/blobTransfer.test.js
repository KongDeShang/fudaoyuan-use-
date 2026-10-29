import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createBlobStore } = require('../src/main/cadre/blobStore.js')
const { createTransferJournal } = require('../src/main/cadre/transferJournal.js')
const { createBlobDownloader } = require('../src/main/cadre/blobTransfer.js')

const bytes = Buffer.from('0123456789abcdefghij')
const sha256 = createHash('sha256').update(bytes).digest('hex')

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'ew-blob-transfer-'))
  const blobStore = createBlobStore({ dir })
  const journal = createTransferJournal({ dir, now: () => '2026-10-29T00:00:00.000Z' })
  return { dir, blobStore, journal }
}

describe('主进程附件下载器', () => {
  it('分块下载、校验并提交 blob', async () => {
    const { dir, blobStore, journal } = setup()
    const seen = []
    const downloader = createBlobDownloader({
      blobStore,
      journal,
      chunkSize: 4,
      concurrency: 2,
      fetchChunk: async (_sha, offset, length) => {
        seen.push(offset)
        const data = bytes.subarray(offset, offset + length)
        return {
          ok: true,
          data,
          offset,
          total: bytes.length,
          chunkSha256: createHash('sha256').update(data).digest('hex')
        }
      }
    })
    const result = await downloader.download({ sha256, totalBytes: bytes.length, sourceDeviceId: 'hub' })
    expect(result.ok).toBe(true)
    expect(blobStore.read(sha256).data.equals(bytes)).toBe(true)
    expect(seen.sort((a, b) => a - b)).toEqual([0, 4, 8, 12, 16])
    rmSync(dir, { recursive: true, force: true })
  })

  it('初次中断后只重拉缺失分块', async () => {
    const { dir, blobStore, journal } = setup()
    const firstSeen = []
    let failed = false
    const first = createBlobDownloader({
      blobStore,
      journal,
      chunkSize: 4,
      concurrency: 1,
      maxRetries: 1,
      sleep: async () => {},
      fetchChunk: async (_sha, offset, length) => {
        firstSeen.push(offset)
        if (offset === 8 && !failed) {
          failed = true
          return { ok: false, data: Buffer.alloc(0) }
        }
        const data = bytes.subarray(offset, offset + length)
        return { ok: true, data, offset, total: bytes.length }
      }
    })
    expect((await first.download({ sha256, totalBytes: bytes.length, sourceDeviceId: 'hub' })).ok).toBe(false)

    const resumedSeen = []
    const resumed = createBlobDownloader({
      blobStore,
      journal,
      chunkSize: 4,
      concurrency: 1,
      fetchChunk: async (_sha, offset, length) => {
        resumedSeen.push(offset)
        const data = bytes.subarray(offset, offset + length)
        return { ok: true, data, offset, total: bytes.length }
      }
    })
    const result = await resumed.download({ sha256, totalBytes: bytes.length, sourceDeviceId: 'hub' })
    expect(result.ok).toBe(true)
    expect(resumedSeen).toEqual([8, 12, 16])
    rmSync(dir, { recursive: true, force: true })
  })

  it('整文件 SHA 不符时不提交正式 blob', async () => {
    const { dir, blobStore, journal } = setup()
    const downloader = createBlobDownloader({
      blobStore,
      journal,
      chunkSize: 10,
      concurrency: 1,
      fetchChunk: async () => ({
        ok: true,
        data: Buffer.alloc(10, 9),
        offset: 0,
        total: 10
      })
    })
    const result = await downloader.download({ sha256, totalBytes: 10, sourceDeviceId: 'hub' })
    expect(result.ok).toBe(false)
    expect(blobStore.has(sha256)).toBe(false)
    rmSync(dir, { recursive: true, force: true })
  })

  it('并发数不超过配置', async () => {
    const { dir, blobStore, journal } = setup()
    let active = 0
    let peak = 0
    const downloader = createBlobDownloader({
      blobStore,
      journal,
      chunkSize: 2,
      concurrency: 2,
      fetchChunk: async (_sha, offset, length) => {
        active += 1
        peak = Math.max(peak, active)
        await new Promise((resolve) => setTimeout(resolve, 5))
        const data = bytes.subarray(offset, offset + length)
        active -= 1
        return { ok: true, data, offset, total: bytes.length }
      }
    })
    expect((await downloader.download({ sha256, totalBytes: bytes.length, sourceDeviceId: 'hub' })).ok).toBe(true)
    expect(peak).toBeLessThanOrEqual(2)
    rmSync(dir, { recursive: true, force: true })
  })
})
