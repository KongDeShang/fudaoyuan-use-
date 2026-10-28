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

describe('自动完整备份（R2-2：每日 + 保留最近 5 份）', () => {
  function setup(userData) {
    const handlers = {}
    registerBackupArchiveIpc({
      ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
      assertTrusted: () => {},
      userDataDir: () => userData,
      dialog: {},
      getWindow: () => null
    })
    return handlers
  }

  it('同名覆盖最新完整备份，另留一份按日期副本，并清掉旧版自动 JSON，不动用户文件', async () => {
    const userData = tmpDir()
    const handlers = setup(userData)
    const backupDir = path.join(userData, 'backups')
    fs.mkdirSync(backupDir, { recursive: true })
    fs.writeFileSync(path.join(backupDir, '最新备份.json'), 'old-auto')
    fs.writeFileSync(path.join(backupDir, '辅导员工作平台-自动备份-2026.json'), 'old-rotated')
    fs.writeFileSync(path.join(backupDir, '用户自己的说明.txt'), 'keep')

    const payload = { schemaVersion: 5, students: [{ id: 's1' }] }
    const first = await handlers['backup:autoExportArchive']({}, payload, { dir: backupDir })
    expect(first.ok).toBe(true)
    expect(path.basename(first.path)).toBe('最新完整备份.zip')
    const names = fs.readdirSync(backupDir).sort()
    expect(names).toContain('最新完整备份.zip')
    expect(names).toContain('用户自己的说明.txt')
    expect(names.some(n => n.startsWith('自动备份-') && n.endsWith('.zip'))).toBe(true)
    expect(names).not.toContain('最新备份.json')
    expect(names).not.toContain('辅导员工作平台-自动备份-2026.json')
  })

  it('历史副本超过 5 份时只留最近 5 份', async () => {
    const userData = tmpDir()
    const handlers = setup(userData)
    const backupDir = path.join(userData, 'backups')
    fs.mkdirSync(backupDir, { recursive: true })
    for (const day of ['20260101', '20260102', '20260103', '20260104', '20260105', '20260106', '20260107']) {
      fs.writeFileSync(path.join(backupDir, `自动备份-${day}.zip`), 'x')
    }
    const payload = { schemaVersion: 5, students: [{ id: 's1' }] }
    const result = await handlers['backup:autoExportArchive']({}, payload, { dir: backupDir })
    expect(result.ok).toBe(true)
    const dated = fs.readdirSync(backupDir).filter(n => n.startsWith('自动备份-') && n.endsWith('.zip'))
    expect(dated.length).toBe(5)
    expect(dated).not.toContain('自动备份-20260101.zip')
    expect(dated).not.toContain('自动备份-20260102.zip')
    expect(fs.existsSync(path.join(backupDir, '最新完整备份.zip'))).toBe(true)
  })
})
