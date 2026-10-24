import { describe, it, expect, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { registerAttachmentsIpc, MAX_FILES_PER_OWNER } from '../src/main/attachmentsIpc.js'

const tmpDirs = []
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-att-'))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

function setup({ userData = tmpDir() } = {}) {
  const handlers = {}
  const opened = []
  const revealed = []
  registerAttachmentsIpc({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
    assertTrusted: () => {},
    userDataDir: () => userData,
    openPath: async (p) => { opened.push(p); return '' },
    revealPath: (p) => { revealed.push(p) }
  })
  return { h: handlers, userData, opened, revealed }
}

async function call(handlers, ch, payload) {
  try {
    return { ok: true, value: await handlers[ch]({}, payload) }
  } catch (e) {
    return { ok: false, error: String(e.message || e) }
  }
}

const owner = { ownerType: 'honor', ownerId: 'hon_1' }

describe('记录材料落盘与边界', () => {
  it('按 owner 分目录落盘，能读回、打开、定位', async () => {
    const { h, userData, opened, revealed } = setup()
    const r = await call(h, 'attachments:addFile', {
      ...owner, name: '证书.pdf', buffer: Buffer.from('pdf')
    })
    expect(r.ok).toBe(true)
    expect(r.value.storedName).toMatch(/^honor\/hon_1\/[0-9a-f-]+\.pdf$/)
    expect(fs.existsSync(path.join(userData, 'attachments', r.value.storedName))).toBe(true)

    const read = await call(h, 'attachments:readFile', { storedName: r.value.storedName })
    expect(read.ok).toBe(true)
    expect(Buffer.from(read.value.data).toString()).toBe('pdf')

    expect((await call(h, 'attachments:openFile', { storedName: r.value.storedName })).ok).toBe(true)
    expect((await call(h, 'attachments:revealFile', { storedName: r.value.storedName })).ok).toBe(true)
    expect(opened.length).toBe(1)
    expect(revealed.length).toBe(1)
  })

  it('拒绝可执行/脚本文件、越界 owner、越界 storedName', async () => {
    const { h } = setup()
    expect((await call(h, 'attachments:addFile', { ...owner, name: 'x.exe', buffer: Buffer.from('x') })).ok).toBe(false)
    expect((await call(h, 'attachments:addFile', { ...owner, name: 'x.svg', buffer: Buffer.from('x') })).ok).toBe(false)
    expect((await call(h, 'attachments:addFile', { ownerType: 'evil', ownerId: 'x', name: 'x.pdf', buffer: Buffer.from('x') })).ok).toBe(false)
    expect((await call(h, 'attachments:addFile', { ownerType: 'honor', ownerId: '../x', name: 'x.pdf', buffer: Buffer.from('x') })).ok).toBe(false)
    expect((await call(h, 'attachments:readFile', { storedName: '../secret.pdf' })).ok).toBe(false)
    expect((await call(h, 'attachments:readFile', { storedName: 'C:/secret.pdf' })).ok).toBe(false)
  })

  it('删除移入 trash 后可恢复，listPresent 能反映存在性', async () => {
    const { h, userData } = setup()
    const r = await call(h, 'attachments:addFile', { ...owner, name: '照片.jpg', buffer: Buffer.from('jpg') })
    const storedName = r.value.storedName
    expect((await h['attachments:listPresent']({})).includes(storedName)).toBe(true)

    expect((await call(h, 'attachments:deleteFile', { storedName })).ok).toBe(true)
    expect(fs.existsSync(path.join(userData, 'attachments', storedName))).toBe(false)
    expect(fs.existsSync(path.join(userData, 'attachments-trash', storedName))).toBe(true)
    expect((await h['attachments:listPresent']({})).includes(storedName)).toBe(false)
    expect((await call(h, 'attachments:readFile', { storedName })).ok).toBe(false)

    expect((await call(h, 'attachments:restoreFile', { storedName })).ok).toBe(true)
    expect(fs.existsSync(path.join(userData, 'attachments', storedName))).toBe(true)
    expect((await call(h, 'attachments:readFile', { storedName })).ok).toBe(true)
  })

  it('同一 owner 超过文件数上限时拒绝', async () => {
    const { h } = setup()
    for (let i = 0; i < MAX_FILES_PER_OWNER; i += 1) {
      const r = await call(h, 'attachments:addFile', { ...owner, name: `x${i}.pdf`, buffer: Buffer.from('x') })
      expect(r.ok).toBe(true)
    }
    const over = await call(h, 'attachments:addFile', { ...owner, name: 'over.pdf', buffer: Buffer.from('x') })
    expect(over.ok).toBe(false)
    expect(over.error).toContain('30')
  })
})
