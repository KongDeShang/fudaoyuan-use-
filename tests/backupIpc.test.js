import { describe, it, expect, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  resolveBackupDir,
  rotateBackups,
  readableFsError,
  BACKUP_PREFIX,
  LATEST_BACKUP_NAME
} from '../src/main/backupIpc.js'

/**
 * 备份落盘的两条纯逻辑（F1 目录解析、轮转清理）。
 *
 * 轮转这一段是本批**唯一会删东西的代码**，而且它删东西的资格是刚刚才有的：
 * 目录可配置之前，备份目录是应用自己建的、里面只有自己写的文件，
 * 所以老代码筛 `f.endsWith('.json')` 是安全的；目录一旦可配置，
 * 用户完全可能把它指向"本来就有别的东西"的文件夹（D 盘的数据目录、U 盘根目录），
 * 那时这条筛选就变成了**删用户的文件**。这里把这条边界钉住。
 */

const tmpDirs = []
function tmpDir(label = 'bak') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `edu-${label}-`))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

/** 直接造文件，mtime 递增 —— 不靠 sleep 去拉开时间差（那样测试要么慢要么不稳） */
function seed(dir, name, mtimeMs) {
  const p = path.join(dir, name)
  fs.writeFileSync(p, '{}', 'utf-8')
  if (mtimeMs) fs.utimesSync(p, new Date(mtimeMs), new Date(mtimeMs))
  return p
}

describe('resolveBackupDir：空值走默认，相对路径一律拒绝', () => {
  it('空串 / undefined / 纯空白 → 默认目录（userData/backups）', () => {
    for (const v of ['', '   ', undefined, null]) {
      expect(resolveBackupDir(v, 'C:/ud')).toEqual({ ok: true, dir: path.join('C:/ud', 'backups') })
    }
  })

  it('绝对路径原样采用', () => {
    expect(resolveBackupDir('D:/bak', 'C:/ud')).toEqual({ ok: true, dir: 'D:/bak' })
  })

  it('相对路径被拒绝 —— 打包后它的基准是安装目录，不是用户以为的地方', () => {
    const r = resolveBackupDir('bak', 'C:/ud')
    expect(r.ok).toBe(false)
    expect(r.error).toContain('绝对路径')
  })
})

describe('rotateBackups：只删自己写的，最多留 20 份', () => {
  it('超过 20 份时删最旧的，保留最近的 20 份', () => {
    const dir = tmpDir()
    const base = Date.now() - 1000000
    for (let i = 0; i < 25; i++) seed(dir, `${BACKUP_PREFIX}${String(i).padStart(2, '0')}.json`, base + i * 1000)

    rotateBackups(dir)

    const left = fs.readdirSync(dir).sort()
    expect(left).toHaveLength(20)
    // 最旧的 5 份（00~04）被删，05 起留下
    expect(left[0]).toBe(`${BACKUP_PREFIX}05.json`)
    expect(left).toContain(`${BACKUP_PREFIX}24.json`)
  })

  it('目录里**别人的** json 一个都不动（这是目录可配置带来新风险）', () => {
    const dir = tmpDir()
    const base = Date.now() - 1000000
    for (let i = 0; i < 25; i++) seed(dir, `${BACKUP_PREFIX}${String(i).padStart(2, '0')}.json`, base + i * 1000)
    const mine1 = seed(dir, '我的资料.json', base + 500)
    const mine2 = seed(dir, '成绩表.JSON', base + 500)
    const mine3 = seed(dir, `${BACKUP_PREFIX}手写的.txt`, base + 500)

    rotateBackups(dir)

    for (const p of [mine1, mine2, mine3]) expect(fs.existsSync(p)).toBe(true)
  })

  it('固定入口「最新备份.json」不会被自己轮转掉', () => {
    const dir = tmpDir()
    const base = Date.now() - 1000000
    const latest = seed(dir, LATEST_BACKUP_NAME, base - 99999) // 故意做成最旧的一个
    for (let i = 0; i < 25; i++) seed(dir, `${BACKUP_PREFIX}${String(i).padStart(2, '0')}.json`, base + i * 1000)

    rotateBackups(dir)

    expect(fs.existsSync(latest)).toBe(true)
  })

  it('不足 20 份时什么都不删', () => {
    const dir = tmpDir()
    for (let i = 0; i < 3; i++) seed(dir, `${BACKUP_PREFIX}${i}.json`)
    rotateBackups(dir)
    expect(fs.readdirSync(dir)).toHaveLength(3)
  })

  it('空目录不抛异常', () => {
    expect(() => rotateBackups(tmpDir())).not.toThrow()
  })
})

describe('readableFsError：把 errno 说成人话', () => {
  it.each([
    ['EACCES', '没有权限写入'],
    ['EPERM', '没有权限写入'],
    ['ENOENT', '目录不存在'],
    ['ENOSPC', '磁盘空间不足'],
    ['EROFS', '只读']
  ])('%s → 中文说明里带目录路径', (code, expectText) => {
    const msg = readableFsError({ code }, 'D:/bak')
    expect(msg).toContain(expectText)
    expect(msg).toContain('D:/bak')
  })

  it('认不出的错误退回原始 message，不吞掉信息', () => {
    expect(readableFsError({ code: 'EWEIRD', message: '奇怪的失败' }, 'D:/bak')).toBe('奇怪的失败')
  })
})
