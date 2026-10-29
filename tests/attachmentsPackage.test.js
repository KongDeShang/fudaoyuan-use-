import { describe, expect, it, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { registerAttachmentsIpc } from '../src/main/attachmentsIpc.js'
import { readZip } from '../src/main/zip.js'

const dirs = []
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-package-'))
  dirs.push(d)
  return d
}
afterEach(() => {
  while (dirs.length) {
    try { fs.rmSync(dirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

describe('材料包导出', () => {
  it('只装元数据指向的真实附件，并写说明和缺失清单', async () => {
    const userData = tmpDir()
    const attachmentDir = path.join(userData, 'attachments', 'honor', 'h1')
    fs.mkdirSync(attachmentDir, { recursive: true })
    fs.writeFileSync(path.join(attachmentDir, 'a.pdf'), 'material')
    const handlers = {}
    registerAttachmentsIpc({
      ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
      assertTrusted: () => {},
      userDataDir: () => userData,
      dialog: { showSaveDialog: async () => ({ canceled: false, filePath: path.join(userData, '包.zip') }) }
    })
    const result = await handlers['attachments:exportPackage']({}, {
      fileName: '包.zip',
      entries: [
        { ownerType: 'honor', ownerId: 'h1', storedName: 'honor/h1/a.pdf', name: '证书.pdf', category: 'certificate' },
        { ownerType: 'honor', ownerId: 'h1', storedName: 'honor/h1/missing.pdf', name: '缺失.pdf' }
      ],
      summary: { type: 'classHonor', className: 'A班' }
    })
    expect(result.ok).toBe(true)
    expect(result.files).toBe(1)
    expect(result.missing).toHaveLength(1)
    const zip = readZip(fs.readFileSync(path.join(userData, '包.zip')))
    const names = zip.map(e => e.name)
    expect(names).toContain('说明.json')
    expect(names).toContain('材料/honor/h1/证书.pdf')
    expect(zip.find(e => e.name === '说明.json').data.toString('utf8')).toContain('classHonor')
  })

  it('可把内容寻址 blob 写入材料包', async () => {
    const userData = tmpDir()
    const sha = 'b'.repeat(64)
    const blobDir = path.join(userData, 'attachments', '_blobs')
    fs.mkdirSync(blobDir, { recursive: true })
    fs.writeFileSync(path.join(blobDir, sha), 'blob-material')
    const handlers = {}
    registerAttachmentsIpc({
      ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
      assertTrusted: () => {},
      userDataDir: () => userData,
      dialog: { showSaveDialog: async () => ({ canceled: false, filePath: path.join(userData, 'blob.zip') }) }
    })
    const result = await handlers['attachments:exportPackage']({}, {
      fileName: 'blob.zip',
      entries: [{
        ownerType: 'honor',
        ownerId: 'h1',
        storedName: `_blobs/${sha}`,
        name: '证书.pdf',
        category: 'certificate'
      }]
    })
    expect(result.ok).toBe(true)
    const zip = readZip(fs.readFileSync(path.join(userData, 'blob.zip')))
    expect(zip.find((entry) => entry.name === '材料/honor/h1/证书.pdf').data.toString()).toBe('blob-material')
  })
})
