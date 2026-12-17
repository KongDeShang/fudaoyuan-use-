import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncAttachmentStore } from '../src/main/cadre/syncAttachmentStore.js'

describe('附件传输后端（S-1）', () => {
  it('setManifest/list/read 往返：按 sha256 读回文件字节（base64）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-sync-att-'))
    const file = join(dir, 'attachments', 'honor', 'h1', 'u.jpg')
    mkdirSync(join(dir, 'attachments', 'honor', 'h1'), { recursive: true })
    writeFileSync(file, Buffer.from([1, 2, 3]))
    const store = createSyncAttachmentStore({ dir })
    store.setManifest([
      { sha256: 'a'.repeat(64), ownerType: 'honor', ownerId: 'h1', storedName: 'honor/h1/u.jpg', name: '证书.jpg' }
    ])
    expect(store.list()).toHaveLength(1)
    const read = store.read('a'.repeat(64))
    expect(read.ok).toBe(true)
    expect(read.data).toBe(Buffer.from([1, 2, 3]).toString('base64'))
    rmSync(dir, { recursive: true, force: true })
  })

  it('退出班级清空同步清单，但不动磁盘上的业务附件原文件（B-8）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-sync-att-'))
    const file = join(dir, 'attachments', 'honor', 'h1', 'u.jpg')
    mkdirSync(join(dir, 'attachments', 'honor', 'h1'), { recursive: true })
    writeFileSync(file, Buffer.from([1, 2, 3]))
    const store = createSyncAttachmentStore({ dir })
    store.setManifest([
      { sha256: 'e'.repeat(64), ownerType: 'honor', ownerId: 'h1', storedName: 'honor/h1/u.jpg', name: '证书.jpg' }
    ])

    expect(store.clearManifest()).toEqual({ ok: true })
    expect(store.list()).toEqual([])
    expect(existsSync(file)).toBe(true)
    rmSync(dir, { recursive: true, force: true })
  })

  it('路径穿越 / 多余层级 / 缺文件一律拒绝', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-sync-att-'))
    const store = createSyncAttachmentStore({ dir })
    store.setManifest([
      { sha256: 'b'.repeat(64), ownerType: 'honor', ownerId: 'h1', storedName: '../secret/key', name: 'x' },
      { sha256: 'c'.repeat(64), ownerType: 'honor', ownerId: 'h1', storedName: 'honor/h1/a/b.jpg', name: 'y' },
      { sha256: 'd'.repeat(64), ownerType: 'honor', ownerId: 'h1', storedName: 'honor/h1/missing.jpg', name: 'z' }
    ])
    expect(store.read('b'.repeat(64)).ok).toBe(false)
    expect(store.read('c'.repeat(64)).ok).toBe(false)
    expect(store.read('d'.repeat(64)).ok).toBe(false)
    rmSync(dir, { recursive: true, force: true })
  })

  it('stat 只取大小；readChunk 按偏移读一段，越界/超限拒绝', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-sync-att-'))
    const file = join(dir, 'attachments', 'honor', 'h1', 'u.bin')
    mkdirSync(join(dir, 'attachments', 'honor', 'h1'), { recursive: true })
    const bytes = Buffer.from([10, 20, 30, 40, 50])
    writeFileSync(file, bytes)
    const store = createSyncAttachmentStore({ dir })
    store.setManifest([
      { sha256: 'e'.repeat(64), ownerType: 'honor', ownerId: 'h1', storedName: 'honor/h1/u.bin', name: 'x.bin' }
    ])
    const sha = 'e'.repeat(64)
    expect(store.stat(sha)).toMatchObject({ ok: true, bytes: 5 })

    const chunk = store.readChunk(sha, 1, 3)
    expect(chunk.ok).toBe(true)
    expect(chunk).toMatchObject({ offset: 1, bytes: 3, total: 5 })
    expect(Buffer.from(chunk.data, 'base64')).toEqual(Buffer.from([20, 30, 40]))

    expect(store.readChunk(sha, 5, 1).ok).toBe(false) // 越界
    expect(store.readChunk(sha, 0, 0).ok).toBe(false) // 长度非法
    rmSync(dir, { recursive: true, force: true })
  })

  it('可直接解析 _blobs/<sha256> 内容寻址路径', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-sync-att-'))
    const sha = 'f'.repeat(64)
    const file = join(dir, 'attachments', '_blobs', sha)
    mkdirSync(join(dir, 'attachments', '_blobs'), { recursive: true })
    writeFileSync(file, Buffer.from('blob'))
    const store = createSyncAttachmentStore({ dir })
    store.setManifest([{
      sha256: sha,
      ownerType: 'honor',
      ownerId: 'h1',
      storedName: `_blobs/${sha}`,
      name: 'x.pdf',
      bytes: 4
    }])
    expect(store.stat(sha)).toMatchObject({ ok: true, bytes: 4 })
    expect(store.readChunk(sha, 0, 4).ok).toBe(true)
    rmSync(dir, { recursive: true, force: true })
  })
})
