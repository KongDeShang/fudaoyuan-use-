import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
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
})
