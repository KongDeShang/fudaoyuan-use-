import { describe, it, expect, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { registerBackupArchiveIpc } from '../src/main/backupArchive.js'

const dirs = []
function tmpDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-auto-archive-'))
  dirs.push(d)
  return d
}
afterEach(() => {
  while (dirs.length) {
    try { fs.rmSync(dirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

describe('自动完整备份只保留一份', () => {
  it('同名覆盖最新完整备份，并清掉旧版自动 JSON，不动用户文件', async () => {
    const userData = tmpDir()
    const handlers = {}
    registerBackupArchiveIpc({
      ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
      assertTrusted: () => {},
      userDataDir: () => userData,
      dialog: {},
      getWindow: () => null
    })
    const backupDir = path.join(userData, 'backups')
    fs.mkdirSync(backupDir, { recursive: true })
    fs.writeFileSync(path.join(backupDir, '最新备份.json'), 'old-auto')
    fs.writeFileSync(path.join(backupDir, '辅导员工作平台-自动备份-2026.json'), 'old-rotated')
    fs.writeFileSync(path.join(backupDir, '用户自己的说明.txt'), 'keep')

    const payload = { schemaVersion: 5, students: [{ id: 's1' }] }
    const first = await handlers['backup:autoExportArchive']({}, payload, { dir: backupDir })
    expect(first.ok).toBe(true)
    expect(path.basename(first.path)).toBe('最新完整备份.zip')
    expect(fs.readdirSync(backupDir).sort()).toEqual(['最新完整备份.zip', '用户自己的说明.txt'])

    const second = await handlers['backup:autoExportArchive']({}, payload, { dir: backupDir })
    expect(second.ok).toBe(true)
    expect(fs.readdirSync(backupDir).sort()).toEqual(['最新完整备份.zip', '用户自己的说明.txt'])
    expect(fs.statSync(second.path).size).toBeGreaterThan(0)
  })
})
