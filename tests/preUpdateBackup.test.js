import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  preUpdateDir,
  preUpdateFileName,
  parsePreUpdateName,
  sanitizeVersion,
  listPreUpdateBackups,
  rotatePreUpdateBackups,
  prunePreUpdateBackups,
  writePreUpdateBackup,
  createPreUpdateGuard,
  PRE_UPDATE_PREFIX
} from '../src/main/preUpdateBackup.js'
import { registerBackupIpc, BACKUP_PREFIX } from '../src/main/backupIpc.js'

/**
 * 更新前备份（批次六 · 8a）的落盘规则。
 *
 * 这一块有两个"写错了不会报错、只会悄悄做错事"的地方，也是这个文件存在的理由：
 *
 *   ① **命名/反解**。版本号里可以有连字符（1.0.0-beta.1），日期锚定必须从右往左。
 *      反解错了不会抛异常，只会让 7 天清理的"版本换过没有"判断永远为真 ——
 *      于是刚更新完、最需要它的那一份会被立刻删掉。
 *
 *   ② **7 天清理的两个条件**（版本确实换过 + 距今超过 7 天）。少一个条件，
 *      结果分别是"删掉了刚更新完的那份"和"永远不清理"。两个方向都要有断言。
 */

const tmpDirs = []
function tmpDir(label = 'pub') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `edu-${label}-`))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

/** 造一份备份文件；mtime 显式给，不靠 sleep 拉时间差（那样测试要么慢要么不稳） */
function seed(userData, name, mtimeMs) {
  const dir = preUpdateDir(userData)
  fs.mkdirSync(dir, { recursive: true })
  const p = path.join(dir, name)
  fs.writeFileSync(p, '{}', 'utf-8')
  if (mtimeMs) fs.utimesSync(p, new Date(mtimeMs), new Date(mtimeMs))
  return p
}

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date('2026-10-05T12:00:00')

describe('命名与反解', () => {
  it('名字是 pre-update-{版本}-{yyyyMMdd}.bak，日期取本地日历', () => {
    // 本地时间 6:00 —— 用 toISOString 会算成前一天，这里必须还是 20261005
    expect(preUpdateFileName('1.2.3', new Date(2026, 9, 5, 6, 0, 0)))
      .toBe('pre-update-1.2.3-20261005.bak')
  })

  it('版本里的路径字符被清掉，清空了就写 unknown（不猜）', () => {
    expect(sanitizeVersion('1.0.0-beta.1+build5')).toBe('1.0.0-beta.1build5')
    expect(sanitizeVersion('../etc')).toBe('..etc')
    expect(sanitizeVersion('')).toBe('unknown')
    expect(sanitizeVersion(undefined)).toBe('unknown')
    // 分隔符不可能出现在文件名里 —— 否则会写进一个不存在的子目录
    expect(sanitizeVersion('1.0/2.0')).not.toContain('/')
  })

  it('带连字符的版本能原样反解回来（日期只能是最后那 8 位）', () => {
    expect(parsePreUpdateName('pre-update-1.0.0-20261005.bak'))
      .toEqual({ version: '1.0.0', date: '20261005' })
    expect(parsePreUpdateName('pre-update-1.0.0-beta.1-20261005.bak'))
      .toEqual({ version: '1.0.0-beta.1', date: '20261005' })
    // 版本自己带一段日期（按日期发版的构建就是这么命名的）：日期仍必须是**末尾**那 8 位。
    // 解错的话不报错，只是日期错了 —— 而日期正是 7 天清理与界面显示都要用的东西。
    expect(parsePreUpdateName('pre-update-1.0.0-20260101-20261005.bak'))
      .toEqual({ version: '1.0.0-20260101', date: '20261005' })
  })

  it('不是我们写的一律不认（自动备份、用户自己的文件、缺日期的）', () => {
    for (const name of [
      `${BACKUP_PREFIX}2026-10-05-10-00.json`,
      '最新备份.json',
      'pre-update-1.0.0.bak',
      'pre-update-1.0.0-2026-10-05.bak',
      'pre-update--20261005.bak'
    ]) {
      expect(parsePreUpdateName(name)).toBe(null)
    }
  })
})

describe('列表与轮转', () => {
  it('目录不存在 → 空列表（还没更新过本来就是常态，不是错误）', () => {
    expect(listPreUpdateBackups(tmpDir())).toEqual([])
  })

  it('按写入时间从新到旧，且不认别的文件', () => {
    const ud = tmpDir()
    seed(ud, 'pre-update-1.0.0-20261001.bak', NOW.getTime() - 3 * DAY)
    seed(ud, 'pre-update-1.1.0-20261004.bak', NOW.getTime() - 1 * DAY)
    seed(ud, 'pre-update-1.2.0-20261005.bak', NOW.getTime())
    seed(ud, `${BACKUP_PREFIX}20261005.json`, NOW.getTime())
    const items = listPreUpdateBackups(ud)
    expect(items.map(i => i.name)).toEqual([
      'pre-update-1.2.0-20261005.bak',
      'pre-update-1.1.0-20261004.bak',
      'pre-update-1.0.0-20261001.bak'
    ])
    expect(items[0].version).toBe('1.2.0')
    expect(items[0].bytes).toBeGreaterThan(0)
  })

  it('超过 5 份只留最新的 5 份，别人的文件一份都不动', () => {
    const ud = tmpDir()
    for (let i = 0; i < 6; i++) {
      seed(ud, preUpdateFileName('1.0.0', new Date(NOW.getTime() - (6 - i) * DAY)), NOW.getTime() - (6 - i) * DAY)
    }
    const foreign = seed(ud, `${BACKUP_PREFIX}20261001.json`, NOW.getTime() - 30 * DAY)
    const removed = rotatePreUpdateBackups(ud)
    expect(removed).toHaveLength(1)
    expect(listPreUpdateBackups(ud)).toHaveLength(5)
    expect(fs.existsSync(foreign)).toBe(true)
    expect(listPreUpdateBackups(ud).map(i => i.date)).not.toContain('20260929')
  })
})

describe('7 天清理：两个条件必须同时成立', () => {
  it('版本已换过 + 超过 7 天 → 删掉', () => {
    const ud = tmpDir()
    seed(ud, 'pre-update-1.0.0-20260920.bak', NOW.getTime() - 10 * DAY)
    const removed = prunePreUpdateBackups(ud, { currentVersion: '1.1.0', now: NOW })
    expect(removed).toEqual(['pre-update-1.0.0-20260920.bak'])
    expect(listPreUpdateBackups(ud)).toEqual([])
  })

  it('版本已换过但还不到 7 天 → 留着（新版本装上前几天正是要它的时候）', () => {
    const ud = tmpDir()
    seed(ud, 'pre-update-1.0.0-20261004.bak', NOW.getTime() - 1 * DAY)
    expect(prunePreUpdateBackups(ud, { currentVersion: '1.1.0', now: NOW })).toEqual([])
    expect(listPreUpdateBackups(ud)).toHaveLength(1)
  })

  it('版本没换（还是同一版在跑）+ 很久以前 → 也留着（那次更新没成，还得靠它）', () => {
    const ud = tmpDir()
    seed(ud, 'pre-update-1.0.0-20260101.bak', NOW.getTime() - 200 * DAY)
    expect(prunePreUpdateBackups(ud, { currentVersion: '1.0.0', now: NOW })).toEqual([])
    expect(listPreUpdateBackups(ud)).toHaveLength(1)
  })

  it('版本号里的字符差异不影响判定（文件名里存的是 sanitize 过的那个）', () => {
    const ud = tmpDir()
    const name = preUpdateFileName('1.0.0-beta.1+build5', new Date(NOW.getTime() - 30 * DAY))
    seed(ud, name, NOW.getTime() - 30 * DAY)
    // 同一版在跑：不清理
    expect(prunePreUpdateBackups(ud, { currentVersion: '1.0.0-beta.1+build5', now: NOW })).toEqual([])
    // 换了版本：清理（说明两边的 sanitize 是同一套）
    expect(prunePreUpdateBackups(ud, { currentVersion: '1.0.0-beta.1+build6', now: NOW })).toEqual([name])
  })
})

describe('写入', () => {
  it('写进 userData/backups，内容与传进来的 payload 一致，并顺手轮转', () => {
    const ud = tmpDir()
    const payload = { students: [{ id: 's1', name: '张三' }], settings: { userName: '王老师' } }
    const r = writePreUpdateBackup({ userDataDir: ud, payload, version: '1.0.0', now: NOW })
    expect(r.ok).toBe(true)
    expect(r.name).toBe('pre-update-1.0.0-20261005.bak')
    expect(r.dir).toBe(preUpdateDir(ud))
    expect(JSON.parse(fs.readFileSync(r.path, 'utf-8'))).toEqual(payload)
    expect(r.rotated).toEqual([])
  })

  it('写不进去时如实返回失败与原因（这里由注入的翻译函数给），且不抛出去', () => {
    const ud = tmpDir()
    // 把 userData 指向一个**文件**：mkdir 必然失败（Windows 上是 ENOTDIR/EEXIST）
    const asFile = path.join(ud, 'not-a-dir')
    fs.writeFileSync(asFile, 'x', 'utf-8')
    const translateError = vi.fn((e, dir) => `没有权限写入「${dir}」`)
    const r = writePreUpdateBackup({
      userDataDir: asFile, payload: {}, version: '1.0.0', now: NOW, translateError
    })
    expect(r.ok).toBe(false)
    expect(r.error).toBe(`没有权限写入「${preUpdateDir(asFile)}」`)
    expect(translateError).toHaveBeenCalled()
  })
})

describe('安装放行的凭据', () => {
  it('没备份过就不放行；备份过且是当前这一版才放行', () => {
    const guard = createPreUpdateGuard({ currentVersion: () => '1.0.0' })
    expect(guard.ready()).toBe(false)
    guard.mark('1.0.0')
    expect(guard.ready()).toBe(true)
    expect(guard.state().forVersion).toBe('1.0.0')
  })

  it('为「别的版本」备份过不算数（这份凭据必须对应即将被替换掉的那一版）', () => {
    const guard = createPreUpdateGuard({ currentVersion: () => '1.1.0' })
    guard.mark('1.0.0')
    expect(guard.ready()).toBe(false)
  })

  it('reset 之后回到"没备份过"', () => {
    const guard = createPreUpdateGuard({ currentVersion: () => '1.0.0' })
    guard.mark('1.0.0')
    guard.reset()
    expect(guard.ready()).toBe(false)
  })
})

describe('IPC：目录、清单、按文件名读取', () => {
  function setup({ version = '1.0.0', userData } = {}) {
    const handlers = {}
    const ud = userData || tmpDir('ud')
    const guard = createPreUpdateGuard({ currentVersion: () => version })
    registerBackupIpc({
      ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
      assertTrusted: () => {},
      getWindow: () => undefined,
      userDataDir: () => ud,
      dialogApi: { showOpenDialog: async () => ({ canceled: true }), showSaveDialog: async () => ({ canceled: true }) },
      currentVersion: () => version,
      preUpdateBackup: guard
    })
    return { h: handlers, ud, guard }
  }

  it('写进 userData/backups，名字带的是主进程自己那一版', async () => {
    const { h, ud } = setup()
    const r = await h['backup:preUpdateWrite']({}, { students: [{ id: 's1' }] })
    expect(r.ok).toBe(true)
    expect(path.dirname(r.path)).toBe(preUpdateDir(ud))
    expect(r.name).toMatch(/^pre-update-1\.0\.0-\d{8}\.bak$/)
    expect(JSON.parse(fs.readFileSync(r.path, 'utf-8')).students).toHaveLength(1)
  })

  it('写成功才给安装放行；写失败时凭据必须**原样不动**', async () => {
    const ok = setup()
    await ok.h['backup:preUpdateWrite']({}, { students: [] })
    expect(ok.guard.ready()).toBe(true)

    // 把 userData 换成一个文件，让写入失败
    const bad = setup({ userData: (() => {
      const d = tmpDir('bad')
      const f = path.join(d, 'file')
      fs.writeFileSync(f, 'x', 'utf-8')
      return f
    })() })
    const r = await bad.h['backup:preUpdateWrite']({}, { students: [] })
    expect(r.ok).toBe(false)
    expect(bad.guard.ready()).toBe(false)
  })

  it('清单带回保留规则，界面上的数字不用自己写一份', async () => {
    const { h, ud } = setup()
    seed(ud, 'pre-update-1.0.0-20261005.bak', NOW.getTime())
    const r = await h['backup:listPreUpdate']({})
    expect(r.ok).toBe(true)
    expect(r.items.map(i => i.name)).toEqual(['pre-update-1.0.0-20261005.bak'])
    expect(r.keepMax).toBe(5)
    expect(r.pruneAfterDays).toBe(7)
    expect(r.currentVersion).toBe('1.0.0')
  })

  it('读一份备份能拿到内容', async () => {
    const { h, ud } = setup()
    seed(ud, 'pre-update-1.0.0-20261005.bak', NOW.getTime())
    fs.writeFileSync(path.join(preUpdateDir(ud), 'pre-update-1.0.0-20261005.bak'), '{"students":[{"id":"s1"}]}', 'utf-8')
    const r = await h['backup:readPreUpdate']({}, 'pre-update-1.0.0-20261005.bak')
    expect(r.ok).toBe(true)
    expect(r.data.students).toHaveLength(1)
  })

  it('带路径 / 不是本应用命名的名字一律拒绝 —— 不然这就是"读本机任意文件"', async () => {
    const { h, ud } = setup()
    const outside = path.join(ud, 'secret.json')
    fs.writeFileSync(outside, '{"a":1}', 'utf-8')
    for (const name of [
      '../secret.json',
      '..\\secret.json',
      'sub/pre-update-1.0.0-20261005.bak',
      'secret.json',
      '最新备份.json',
      ''
    ]) {
      const r = await h['backup:readPreUpdate']({}, name)
      expect(r.ok).toBe(false)
      expect(r.data).toBeUndefined()
      expect(r.error).toContain('拒绝读取')
    }
  })

  it('前缀常量各管各的：轮转只看 PRE_UPDATE_PREFIX', () => {
    expect(PRE_UPDATE_PREFIX).toBe('pre-update-')
    expect(BACKUP_PREFIX).not.toBe(PRE_UPDATE_PREFIX)
  })
})
