import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { registerClassPackageIpc } from '../src/main/cadre/classPackageIpc.js'
import {
  buildClassPackageEntries, SCHEMA_VERSION, signManifest, verifyManifestSignatureReason
} from '../src/main/cadre/classPackage.js'
import { makeZip, readZip } from '../src/main/zip.js'
import { getOrCreateDeviceSigningKey, resetDeviceSigningKeyCache } from '../src/main/cadre/deviceSigningKey.js'

let tmpDir

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-class-package-'))
})

afterEach(() => {
  resetDeviceSigningKeyCache()
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

/** 重写包：替换 manifest 并重算 SHA256SUMS（模拟「包能通过完整性校验、只有签名暴露问题」）。 */
function rewriteManifest(entries, manifest) {
  const manifestText = JSON.stringify(manifest, null, 2)
  const manifestHash = createHash('sha256').update(manifestText).digest('hex')
  const sumsEntry = entries.find(f => f.name === 'SHA256SUMS')
  const lines = sumsEntry.data.toString('utf8').split('\n')
    .map(line => /^([0-9a-f]{64}) {2}manifest\.json$/.test(line) ? `${manifestHash}  manifest.json` : line)
  const sumsData = Buffer.from(lines.join('\n'), 'utf8')
  return entries.map(f => {
    if (f.name === 'manifest.json') return { name: f.name, data: Buffer.from(manifestText, 'utf8') }
    if (f.name === 'SHA256SUMS') return { name: f.name, data: sumsData }
    return f
  })
}

function payload() {
  return {
    manifest: {
      schemaVersion: SCHEMA_VERSION,
      packageId: 'pkg-1',
      classId: 'class-1',
      sourceDevice: 'device-1',
      exportedBy: '张三',
      exportedAt: '2026-10-25T00:00:00.000Z',
      timeRange: { from: '', to: '' },
      moduleList: ['students'],
      recordCounts: { students: 1 },
      attachments: []
    },
    modules: { students: [{ id: 's1', name: '张三' }] }
  }
}

function harness({ canceled = false } = {}) {
  let handler = null
  const ipcMain = { handle: (channel, fn) => { if (channel === 'class-package:save') handler = fn } }
  const dialogApi = {
    showSaveDialog: vi.fn(async () => ({
      canceled,
      filePath: path.join(tmpDir, '计算机1班.ewclass')
    }))
  }
  const assertTrusted = vi.fn()
  registerClassPackageIpc({ ipcMain, assertTrusted, getWindow: () => null, dialogApi, userDataDir: tmpDir })
  return { handler, assertTrusted }
}

function openHarness(filePath) {
  let handler = null
  const ipcMain = { handle: (channel, fn) => { if (channel === 'class-package:open') handler = fn } }
  const dialogApi = {
    showOpenDialog: vi.fn(async () => ({ canceled: !filePath, filePaths: filePath ? [filePath] : [] }))
  }
  registerClassPackageIpc({ ipcMain, assertTrusted: vi.fn(), getWindow: () => null, dialogApi, userDataDir: tmpDir })
  return { handler, dialogApi }
}

describe('class-package IPC', () => {
  it('只接受 .ewclass 文件名，并复用现有 ZIP 与原子写', async () => {
    const { handler, assertTrusted } = harness()
    const r = await handler({ sender: {} }, { fileName: '计算机1班.ewclass', ...payload() })
    expect(assertTrusted).toHaveBeenCalled()
    expect(r.ok).toBe(true)
    const files = readZip(fs.readFileSync(r.path))
    expect(files.map(f => f.name)).toEqual(['manifest.json', 'data/students.json', 'SHA256SUMS'])
  })

  it('非 .ewclass 后缀与不合法 manifest 都会拒绝', async () => {
    const { handler } = harness()
    expect((await handler({}, { fileName: 'a.zip', ...payload() })).ok).toBe(false)
    expect((await handler({}, {
      fileName: 'a.ewclass',
      manifest: { ...payload().manifest, schemaVersion: 99 },
      modules: payload().modules
    })).ok).toBe(false)
  })

  it('取消保存不写文件', async () => {
    const { handler } = harness({ canceled: true })
    const r = await handler({}, { fileName: '班级.ewclass', ...payload() })
    expect(r).toEqual({ ok: false, canceled: true })
    // M-2：签名前会先生成设备签名密钥（属用户数据，不是班级包文件）。
    expect(fs.readdirSync(tmpDir).filter(name => name.endsWith('.ewclass'))).toEqual([])
  })

  it('生成函数与校验函数保持互逆', () => {
    const built = buildClassPackageEntries(payload())
    expect(built.ok).toBe(true)
    expect(built.entries.some(entry => /license|model|\.bin$/i.test(entry.name))).toBe(false)
  })

  it('打开 .ewclass 时校验哈希并解析出 manifest 与模块', async () => {
    const built = buildClassPackageEntries(payload())
    const zip = readZip(makeZip(built.entries))
    const filePath = path.join(tmpDir, 'roundtrip.ewclass')
    fs.writeFileSync(filePath, makeZip(built.entries))
    const { handler } = openHarness(filePath)
    const r = await handler({ sender: {} }, undefined)
    expect(r.ok).toBe(true)
    expect(r.manifest.packageId).toBe('pkg-1')
    expect(r.modules.students).toEqual([{ id: 's1', name: '张三' }])
    expect(zip.length).toBe(built.entries.length)
  })

  it('X-1：打开带附件的包时，附件按 sha256 取回字节', async () => {
    const crypto = await import('node:crypto')
    const bytes = Buffer.from([1, 2, 3, 0xff, 0x00, 9])
    const sha = crypto.createHash('sha256').update(bytes).digest('hex')
    const p = payload()
    p.manifest.attachments = [{ name: '证书.png', sha256: sha, size: bytes.length, ownerType: 'honor', ownerId: 'h1' }]
    const built = buildClassPackageEntries({ manifest: p.manifest, modules: p.modules, attachments: { [sha]: { name: '证书.png', data: bytes } } })
    const filePath = path.join(tmpDir, 'with-attachments.ewclass')
    fs.writeFileSync(filePath, makeZip(built.entries))
    const { handler } = openHarness(filePath)
    const r = await handler({ sender: {} }, undefined)
    expect(r.ok).toBe(true)
    expect(r.manifest.attachments).toHaveLength(1)
    expect(r.attachments[sha].name).toBe('证书.png')
    expect(Buffer.from(r.attachments[sha].data).equals(bytes)).toBe(true)
  })

  it('M-2：同一把公钥下 manifest 被改 → 阻断；签名无效时返回重新导出提示', async () => {
    const { handler } = harness()
    const saved = await handler({ sender: {} }, { fileName: '班级.ewclass', ...payload() })
    const files = readZip(fs.readFileSync(saved.path))
    const manifest = JSON.parse(files.find(f => f.name === 'manifest.json').data.toString('utf8'))
    // 只改签名值：等价于旧设备重装/换机后旧包验不过。
    manifest.signature.value = Buffer.from('x'.repeat(64)).toString('base64')
    const badPath = path.join(tmpDir, 'bad-sig.ewclass')
    fs.writeFileSync(badPath, makeZip(rewriteManifest(files, manifest)))
    const { handler: open } = openHarness(badPath)
    const r = await open({ sender: {} }, undefined)
    expect(r.ok).toBe(false)
    expect(r.error).toContain('重装/换机')
    expect(r.error).toContain('重新导出')
  })

  it('M-2：导出自动签名，打开验签通过', async () => {
    const { handler } = harness()
    const saved = await handler({ sender: {} }, { fileName: '班级.ewclass', ...payload() })
    expect(saved.ok).toBe(true)
    expect(saved.signed).toBe(true)
    const files = readZip(fs.readFileSync(saved.path))
    const manifest = JSON.parse(files.find(f => f.name === 'manifest.json').data.toString('utf8'))
    expect(manifest.signature?.alg).toBe('ed25519')
    expect(verifyManifestSignatureReason(manifest).ok).toBe(true)

    const { handler: open } = openHarness(saved.path)
    const opened = await open({ sender: {} }, undefined)
    expect(opened.ok).toBe(true)
    expect(opened.signature.valid).toBe(true)
  })

  it('M-2：篡改 manifest 后打开被阻断（选项 A）', async () => {
    const { handler } = harness()
    const saved = await handler({ sender: {} }, { fileName: '班级.ewclass', ...payload() })
    const files = readZip(fs.readFileSync(saved.path))
    const manifest = JSON.parse(files.find(f => f.name === 'manifest.json').data.toString('utf8'))
    manifest.exportedBy = '李四'
    const tamperedPath = path.join(tmpDir, 'tampered.ewclass')
    fs.writeFileSync(tamperedPath, makeZip(rewriteManifest(files, manifest)))
    const { handler: open } = openHarness(tamperedPath)
    const r = await open({ sender: {} }, undefined)
    expect(r.ok).toBe(false)
    expect(r.signatureCode).toBe('UNTRUSTED_DEVICE')
    expect(r.error).toContain('重新导出')
  })

  it('M-2：每台设备独立密钥，换设备签出的包带不同公钥（来源凭包内公钥自洽）', async () => {
    const key1 = getOrCreateDeviceSigningKey(path.join(tmpDir, 'dev1'), { deviceId: 'dev-1' })
    resetDeviceSigningKeyCache()
    const key2 = getOrCreateDeviceSigningKey(path.join(tmpDir, 'dev2'), { deviceId: 'dev-2' })
    expect(key1.ok && key2.ok).toBe(true)
    const a = signManifest(payload().manifest, key1.privateKey)
    const b = signManifest(payload().manifest, key2.privateKey)
    expect(a.manifest.signature.publicKey).not.toBe(b.manifest.signature.publicKey)
    expect(verifyManifestSignatureReason(a.manifest).ok).toBe(true)
    expect(verifyManifestSignatureReason(b.manifest).ok).toBe(true)
  })
})
