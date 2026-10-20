import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { registerClassArchiveIpc, safeEntryName } from '../src/main/classArchiveIpc.js'
import { readZip } from '../src/main/zip.js'

let tmpDir

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-class-archive-'))
})

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

function harness({ canceled = false, fileName = 'out.zip' } = {}) {
  let handler = null
  const ipcMain = { handle: (channel, fn) => { if (channel === 'class-archive:save') handler = fn } }
  const dialogApi = {
    showSaveDialog: vi.fn(async () => ({
      canceled,
      filePath: path.join(tmpDir, fileName)
    }))
  }
  const assertTrusted = vi.fn()
  registerClassArchiveIpc({ ipcMain, assertTrusted, getWindow: () => null, dialogApi })
  return { handler, dialogApi, assertTrusted }
}

describe('class-archive IPC', () => {
  it('校验来源并用现有 ZIP 实现落盘', async () => {
    const { handler, assertTrusted } = harness()
    const r = await handler({ sender: {} }, {
      fileName: '班级.zip',
      entries: [
        { name: '说明.txt', data: 'hello' },
        { name: '照片/a.png', data: new Uint8Array([1, 2, 3]) }
      ]
    })
    expect(assertTrusted).toHaveBeenCalled()
    expect(r.ok).toBe(true)
    const files = readZip(fs.readFileSync(r.path))
    expect(files.map(f => f.name)).toEqual(['说明.txt', '照片/a.png'])
    expect(files[0].data.toString('utf8')).toBe('hello')
  })

  it('取消保存不写文件', async () => {
    const { handler } = harness({ canceled: true })
    const r = await handler({}, {
      fileName: '班级.zip',
      entries: [{ name: '说明.txt', data: 'hello' }]
    })
    expect(r).toEqual({ ok: false, canceled: true })
    expect(fs.readdirSync(tmpDir)).toEqual([])
  })

  it('拒绝路径穿越和绝对路径', async () => {
    const { handler } = harness()
    for (const bad of ['../x.txt', '/x.txt', 'C:/x.txt', '照片/../../x.txt', '照片//x.png']) {
      const r = await handler({}, {
        fileName: '班级.zip',
        entries: [{ name: bad, data: 'x' }]
      })
      expect(r.ok).toBe(false)
      expect(r.error).toContain('非法文件名')
    }
    expect(safeEntryName('照片/a.png')).toBe('照片/a.png')
  })

  it('拒绝空条目和非 zip 文件名', async () => {
    const { handler } = harness()
    expect((await handler({}, { fileName: 'a.txt', entries: [] })).ok).toBe(false)
    expect((await handler({}, { fileName: 'a.zip', entries: [] })).ok).toBe(false)
  })
})
