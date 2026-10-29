import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { buildArchive, buildArchiveToFile, stageArchive, commitArchive, discardArchive } from '../src/main/backupArchive.js'
import { readZip } from '../src/main/zip.js'

const tmpDirs = []
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-archive-'))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

const payload = { schemaVersion: 5, students: [{ id: 's1' }], attachments: [{ id: 'a1' }] }

describe('完整备份归档', () => {
  it('把 backup.json、附件、资料库和旧附件目录一起装进 ZIP，并能解回暂存', () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'attachments', 'honor', 'h1'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'attachments', 'honor', 'h1', 'x.pdf'), 'pdf')
    fs.mkdirSync(path.join(userData, 'attachments', '_blobs'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'attachments', '_blobs', 'a'.repeat(64)), 'blob')
    fs.mkdirSync(path.join(userData, 'documents'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'documents', 'a.txt'), 'doc')
    fs.mkdirSync(path.join(userData, 'comp-files'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'comp-files', 'n.pdf'), 'notice')
    fs.mkdirSync(path.join(userData, 'photos'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'photos', 'p.jpg'), 'photo')

    const made = buildArchive({ userDataDir: userData, payload })
    expect(made.stats.files).toBe(5)
    expect(made.manifest.files.length).toBe(5)
    expect(made.manifest.containsCryptoVault).toBe(false)
    expect(made.manifest.files.map(f => f.name).sort()).toEqual([
      `attachments/_blobs/${'a'.repeat(64)}`, 'attachments/honor/h1/x.pdf', 'comp-files/n.pdf', 'documents/a.txt', 'photos/p.jpg'
    ])

    const staged = stageArchive({ buffer: made.buffer, userDataDir: userData })
    expect(staged.data.schemaVersion).toBe(5)
    expect(staged.stats.files).toBe(5)
    expect(fs.existsSync(path.join(userData, '.backup-import', staged.stagingId, 'attachments/honor/h1/x.pdf'))).toBe(true)
    expect(fs.existsSync(path.join(userData, '.backup-import', staged.stagingId, 'attachments', '_blobs', 'a'.repeat(64)))).toBe(true)

    // 正式目录已有旧文件：commit 应替换成归档里的版本
    fs.writeFileSync(path.join(userData, 'documents', 'old.txt'), 'old')
    const committed = commitArchive({ userDataDir: userData, stagingId: staged.stagingId })
    expect(committed.ok).toBe(true)
    expect(fs.readFileSync(path.join(userData, 'documents', 'a.txt'), 'utf8')).toBe('doc')
    expect(fs.existsSync(path.join(userData, 'documents', 'old.txt'))).toBe(false)
    expect(fs.existsSync(path.join(userData, 'attachments', 'honor', 'h1', 'x.pdf'))).toBe(true)
    expect(fs.existsSync(path.join(userData, 'attachments', '_blobs', 'a'.repeat(64)))).toBe(true)
  })

  it('manifest 显式声明是否携带本地静态加密凭据（G-1）', () => {
    const userData = tmpDir()
    const plain = buildArchive({ userDataDir: userData, payload })
    expect(plain.manifest.containsCryptoVault).toBe(false)

    const vaulted = buildArchive({
      userDataDir: userData,
      payload: { ...payload, cryptoVault: { magic: 'edu-workbench-vault', wrap: { iv: 'x', ciphertext: 'y' } } }
    })
    expect(vaulted.manifest.containsCryptoVault).toBe(true)

    const staged = stageArchive({ buffer: vaulted.buffer, userDataDir: userData })
    expect(staged.containsCryptoVault).toBe(true)
  })

  it('取消导入只丢弃暂存，不动正式目录', () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'documents'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'documents', 'keep.txt'), 'keep')
    const made = buildArchive({ userDataDir: userData, payload })
    const staged = stageArchive({ buffer: made.buffer, userDataDir: userData })
    discardArchive({ userDataDir: userData, stagingId: staged.stagingId })
    expect(fs.existsSync(path.join(userData, 'documents', 'keep.txt'))).toBe(true)
    expect(fs.existsSync(path.join(userData, '.backup-import', staged.stagingId))).toBe(false)
  })

  it('没有 backup.json 的 ZIP 不会被当成完整备份', () => {
    const userData = tmpDir()
    expect(() => stageArchive({ buffer: Buffer.from('not a zip'), userDataDir: userData })).toThrow()
  })
})

describe('buildArchiveToFile：流式写盘（P4-4）', () => {
  it('写出的 ZIP 与 buildArchive 同一套内容，且 stats/manifest 一致', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'documents'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'documents', 'a.txt'), 'doc')
    fs.mkdirSync(path.join(userData, 'photos'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'photos', 'p.jpg'), 'photo')
    const out = path.join(userData, 'out.zip')

    const made = await buildArchiveToFile({ userDataDir: userData, payload, filePath: out })
    expect(made.stats.files).toBe(2)
    expect(made.manifest.files.map(f => f.name).sort()).toEqual(['documents/a.txt', 'photos/p.jpg'])

    const entries = readZip(fs.readFileSync(out))
    const names = entries.map(e => e.name).sort()
    expect(names).toContain('backup.json')
    expect(names).toContain('manifest.json')
    expect(names).toContain('documents/a.txt')
    expect(JSON.parse(entries.find(e => e.name === 'backup.json').data.toString()).schemaVersion).toBe(5)
  })
})

describe('buildArchiveToFile：三类故障注入（P4-5）', () => {
  it('读取失败：文件读不出来 → 抛错，且不留下半截 .part', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'documents'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'documents', 'a.txt'), 'doc')
    const out = path.join(userData, 'out.zip')

    const spy = vi.spyOn(fs.promises, 'readFile').mockRejectedValueOnce(new Error('磁盘读取失败'))
    try {
      await expect(buildArchiveToFile({ userDataDir: userData, payload, filePath: out }))
        .rejects.toThrow('磁盘读取失败')
      expect(fs.existsSync(out)).toBe(false)
    } finally {
      spy.mockRestore()
    }
  })

  it('写入失败：目标目录不存在 → 抛错，不挂起', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'documents'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'documents', 'a.txt'), 'doc')
    const out = path.join(userData, '不存在的目录', 'out.zip')

    await expect(buildArchiveToFile({ userDataDir: userData, payload, filePath: out }))
      .rejects.toThrow()
  })

  it('数据无法序列化（BigInt）→ 在写盘前就拒绝，不留下半截文件', async () => {
    const userData = tmpDir()
    const out = path.join(userData, 'out.zip')
    const badPayload = { schemaVersion: 5, students: [{ id: 's1', big: 123n }] }
    await expect(buildArchiveToFile({ userDataDir: userData, payload: badPayload, filePath: out }))
      .rejects.toThrow()
    expect(fs.existsSync(out)).toBe(false)
  })
})
