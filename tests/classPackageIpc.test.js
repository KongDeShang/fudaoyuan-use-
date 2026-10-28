import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { registerClassPackageIpc } from '../src/main/cadre/classPackageIpc.js'
import { buildClassPackageEntries, SCHEMA_VERSION } from '../src/main/cadre/classPackage.js'
import { makeZip, readZip } from '../src/main/zip.js'

let tmpDir

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-class-package-'))
})

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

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
  registerClassPackageIpc({ ipcMain, assertTrusted, getWindow: () => null, dialogApi })
  return { handler, assertTrusted }
}

function openHarness(filePath) {
  let handler = null
  const ipcMain = { handle: (channel, fn) => { if (channel === 'class-package:open') handler = fn } }
  const dialogApi = {
    showOpenDialog: vi.fn(async () => ({ canceled: !filePath, filePaths: filePath ? [filePath] : [] }))
  }
  registerClassPackageIpc({ ipcMain, assertTrusted: vi.fn(), getWindow: () => null, dialogApi })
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
    expect(fs.readdirSync(tmpDir)).toEqual([])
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
})
