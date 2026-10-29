import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createBlobStore } = require('../src/main/cadre/blobStore.js')

function shaOf(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

describe('内容寻址 Blob Store', () => {
  it('按 SHA 原子提交并支持重复读取', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-store-'))
    const bytes = Buffer.from('blob content')
    const sha256 = shaOf(bytes)
    const store = createBlobStore({ dir })
    const committed = store.commitBuffer(sha256, bytes)

    expect(committed.ok).toBe(true)
    expect(store.has(sha256)).toBe(true)
    expect(store.read(sha256).data.equals(bytes)).toBe(true)
    expect(store.readChunk(sha256, 2, 5).data.equals(bytes.subarray(2, 7))).toBe(true)
    expect(store.commitBuffer(sha256, bytes)).toMatchObject({ ok: true, deduplicated: true })
    rmSync(dir, { recursive: true, force: true })
  })

  it('SHA 不符、非法 SHA、绝对路径式 storedName 全部拒绝', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-store-'))
    const store = createBlobStore({ dir })
    expect(store.commitBuffer('a'.repeat(64), Buffer.from('wrong')).ok).toBe(false)
    expect(store.has('not-sha')).toBe(false)
    expect(store.resolveStoredName('../secret')).toBeNull()
    expect(store.resolveStoredName('_blobs/not-sha')).toBeNull()
    rmSync(dir, { recursive: true, force: true })
  })

  it('正式 blob 位于附件根内，便于现有完整备份覆盖', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-store-'))
    const bytes = Buffer.from('backup me')
    const sha256 = shaOf(bytes)
    const store = createBlobStore({ dir })
    store.commitBuffer(sha256, bytes)
    const expected = join(dir, 'attachments', '_blobs', sha256)
    expect(existsSync(expected)).toBe(true)
    expect(readFileSync(expected).equals(bytes)).toBe(true)
    rmSync(dir, { recursive: true, force: true })
  })
})
