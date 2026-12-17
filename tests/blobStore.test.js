import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

  it('退出班级清同步副本，但不碰业务附件原文件（B-8）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-clear-'))
    const bytes = Buffer.from('sync-copy')
    const sha256 = shaOf(bytes)
    const store = createBlobStore({ dir })
    store.commitBuffer(sha256, bytes)
    store.prepareStaging(sha256, bytes.length)
    store.addReference({
      fileId: 'f1', sha256, ownerType: 'honor', ownerId: 'h1', name: 'a.pdf', bytes: bytes.length
    })

    // 业务附件原文件：渲染层写的，同步只是读它，退出班级不能删
    const bizDir = join(dir, 'attachments', 'honor', 'h1')
    mkdirSync(bizDir, { recursive: true })
    const bizFile = join(bizDir, 'original.pdf')
    writeFileSync(bizFile, Buffer.from('business-original'))

    expect(store.has(sha256)).toBe(true)
    expect(existsSync(store.stagingPath(sha256))).toBe(true)
    const cleared = store.clearClassBlobs()

    expect(cleared.ok).toBe(true)
    expect(cleared.files).toBeGreaterThanOrEqual(2) // blob + staging
    expect(cleared.bytes).toBeGreaterThan(0)
    expect(store.has(sha256)).toBe(false)
    expect(existsSync(store.stagingPath(sha256))).toBe(false)
    expect(store.findReference('f1')).toBeNull() // 引用表清空
    expect(readFileSync(bizFile).toString()).toBe('business-original')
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

  it('引用按文件 ID 计数，删除一个引用不误删共享 blob', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-store-'))
    const bytes = Buffer.from('shared')
    const sha256 = shaOf(bytes)
    const store = createBlobStore({ dir })
    store.commitBuffer(sha256, bytes)
    store.addReference({ fileId: 'att_a', sha256, ownerType: 'honor', ownerId: 'h1', name: 'a.pdf', bytes: 6 })
    store.addReference({ fileId: 'att_b', sha256, ownerType: 'finance', ownerId: 'f1', name: 'b.pdf', bytes: 6 })
    expect(store.ownerUsage('honor', 'h1')).toEqual({ files: 1, bytes: 6 })
    const removed = store.removeReference('att_a')
    expect(removed.activeReferences).toBe(1)
    expect(store.has(sha256)).toBe(true)
    expect(store.restoreReference('att_a').ok).toBe(true)
    expect(store.ownerUsage('honor', 'h1').files).toBe(1)
    rmSync(dir, { recursive: true, force: true })
  })

  it('按偏移写 staging，校验通过后原子提交', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-store-'))
    const bytes = Buffer.from('0123456789')
    const sha256 = shaOf(bytes)
    const store = createBlobStore({ dir })
    store.prepareStaging(sha256, bytes.length)
    store.writeStagingChunk(sha256, 0, bytes.subarray(0, 4))
    store.writeStagingChunk(sha256, 4, bytes.subarray(4))
    const committed = await store.commitStaging(sha256)
    expect(committed).toMatchObject({ ok: true, bytes: bytes.length, sha256 })
    expect(store.read(sha256).data.equals(bytes)).toBe(true)
    expect(existsSync(store.stagingPath(sha256))).toBe(false)
    rmSync(dir, { recursive: true, force: true })
  })

  it('staging 内容损坏时拒绝提交', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-store-'))
    const sha256 = shaOf(Buffer.from('expected'))
    const store = createBlobStore({ dir })
    store.prepareStaging(sha256, 8)
    store.writeStagingChunk(sha256, 0, Buffer.from('tampered'))
    expect(await store.commitStaging(sha256)).toMatchObject({ ok: false })
    expect(store.has(sha256)).toBe(false)
    rmSync(dir, { recursive: true, force: true })
  })

  it('只把超过保留期且无有效引用的 blob 判为可回收', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-store-'))
    const used = Buffer.from('used')
    const orphan = Buffer.from('orphan')
    const usedSha = shaOf(used)
    const orphanSha = shaOf(orphan)
    const store = createBlobStore({ dir })
    store.commitBuffer(usedSha, used)
    store.commitBuffer(orphanSha, orphan)
    store.addReference({ fileId: 'att_used', sha256: usedSha, ownerType: 'honor', ownerId: 'h1', name: 'u.pdf', bytes: 4 })
    const report = store.auditGarbage({ now: Date.now() + 31 * 24 * 60 * 60 * 1000, graceMs: 30 * 24 * 60 * 60 * 1000 })
    expect(report.totalBlobs).toBe(2)
    expect(report.orphanShas).toEqual([orphanSha])
    rmSync(dir, { recursive: true, force: true })
  })
})
