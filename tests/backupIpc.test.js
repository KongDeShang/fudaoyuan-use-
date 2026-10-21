import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  registerBackupIpc,
  resolveBackupDir,
  rotateBackups,
  readableFsError,
  readTrustedDir,
  hasOurBackups,
  BACKUP_PREFIX,
  LATEST_BACKUP_NAME,
  MAX_IMPORT_BYTES,
  TRUSTED_DIR_FILE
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
  it('超过 20 份时删最旧的，保留最近的 20 份', async () => {
    const dir = tmpDir()
    const base = Date.now() - 1000000
    for (let i = 0; i < 25; i++) seed(dir, `${BACKUP_PREFIX}${String(i).padStart(2, '0')}.json`, base + i * 1000)

    await rotateBackups(dir)

    const left = fs.readdirSync(dir).sort()
    expect(left).toHaveLength(20)
    // 最旧的 5 份（00~04）被删，05 起留下
    expect(left[0]).toBe(`${BACKUP_PREFIX}05.json`)
    expect(left).toContain(`${BACKUP_PREFIX}24.json`)
  })

  it('目录里**别人的** json 一个都不动（这是目录可配置带来新风险）', async () => {
    const dir = tmpDir()
    const base = Date.now() - 1000000
    for (let i = 0; i < 25; i++) seed(dir, `${BACKUP_PREFIX}${String(i).padStart(2, '0')}.json`, base + i * 1000)
    const mine1 = seed(dir, '我的资料.json', base + 500)
    const mine2 = seed(dir, '成绩表.JSON', base + 500)
    const mine3 = seed(dir, `${BACKUP_PREFIX}手写的.txt`, base + 500)

    await rotateBackups(dir)

    for (const p of [mine1, mine2, mine3]) expect(fs.existsSync(p)).toBe(true)
  })

  it('固定入口「最新备份.json」不会被自己轮转掉', async () => {
    const dir = tmpDir()
    const base = Date.now() - 1000000
    const latest = seed(dir, LATEST_BACKUP_NAME, base - 99999) // 故意做成最旧的一个
    for (let i = 0; i < 25; i++) seed(dir, `${BACKUP_PREFIX}${String(i).padStart(2, '0')}.json`, base + i * 1000)

    await rotateBackups(dir)

    expect(fs.existsSync(latest)).toBe(true)
  })

  it('不足 20 份时什么都不删', async () => {
    const dir = tmpDir()
    for (let i = 0; i < 3; i++) seed(dir, `${BACKUP_PREFIX}${i}.json`)
    await rotateBackups(dir)
    expect(fs.readdirSync(dir)).toHaveLength(3)
  })

  it('空目录不抛异常', async () => {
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

/**
 * 自动备份的落点闸门。
 *
 * `backup:autoExport` 会往调用方给的目录里写两份 JSON，并按前缀删旧文件。
 * 目录可配置之后这条路变成"渲染层传什么路径就往哪儿写"，而目录**本来就该
 * 只能来自系统目录选择对话框** —— 用户的手指点过那里，才算授权过这个位置。
 * 下面验的就是"没被选过的目录写不进去""选过的写进去""老机器升级后不误伤"。
 */
describe('backup:autoExport 只往"用户亲手选过"的目录写', () => {
  function setup({ trustedDir, dialogPick, pickCancel } = {}) {
    const handlers = {}
    const userData = tmpDir('ud')
    if (trustedDir !== undefined) {
      fs.writeFileSync(
        path.join(userData, TRUSTED_DIR_FILE),
        JSON.stringify({ dir: trustedDir }),
        'utf-8'
      )
    }
    registerBackupIpc({
      ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
      assertTrusted: () => {},
      getWindow: () => undefined,
      userDataDir: () => userData,
      dialogApi: {
        showOpenDialog: async () => (pickCancel ? { canceled: true, filePaths: [] } : { canceled: false, filePaths: [dialogPick] }),
        showSaveDialog: async () => ({ canceled: true })
      }
    })
    return { h: handlers, userData }
  }

  const autoExport = (h, options) => h['backup:autoExport']({}, { settings: {} }, options)

  it('没被选过的目录一律拒绝，并说清下一步怎么做', async () => {
    const { h } = setup({ trustedDir: 'D:/别的地方' })
    const evil = tmpDir('evil')
    const r = await autoExport(h, { dir: evil })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('重新选择一次备份目录')
    // 关键：一个字节都没落下去
    expect(fs.readdirSync(evil)).toEqual([])
  })

  it('未经选择时，往桌面/启动目录这类敏感位置写不进去', async () => {
    const { h } = setup()
    const r = await autoExport(h, { dir: tmpDir('sensitive') })
    expect(r.ok).toBe(false)
  })

  it('选过的目录（chooseDir 落清单）之后就写得进去', async () => {
    const picked = tmpDir('picked')
    const { h, userData } = setup({ dialogPick: picked })
    const chosen = await h['backup:chooseDir']({})
    expect(chosen.ok).toBe(true)
    expect(readTrustedDir(userData)).toBe(picked)
    // 试写用的探针文件不该留下
    expect(fs.readdirSync(picked)).toEqual([])

    const r = await autoExport(h, { dir: picked })
    expect(r.ok).toBe(true)
    expect(fs.existsSync(path.join(picked, LATEST_BACKUP_NAME))).toBe(true)
  })

  it.skipIf(process.platform !== 'win32')('大小写 / 末尾分隔符不同也算同一个目录（Windows 上这是同一个地方）', async () => {
    const picked = tmpDir('picked')
    const { h } = setup({ trustedDir: picked })
    expect((await autoExport(h, { dir: picked.toUpperCase() })).ok).toBe(true)
    expect((await autoExport(h, { dir: picked + path.sep })).ok).toBe(true)
  })

  it('默认目录（不传 dir）不受闸门影响 —— 那是主进程自己算的', async () => {
    const { h, userData } = setup()
    const r = await autoExport(h, { dir: '' })
    expect(r.ok).toBe(true)
    expect(fs.existsSync(path.join(userData, 'backups', LATEST_BACKUP_NAME))).toBe(true)
  })

  it('老机器升级：清单还没有，但目录里躺着我们写过的备份 → 认（不误伤既有用户）', async () => {
    const old = tmpDir('old')
    fs.writeFileSync(path.join(old, LATEST_BACKUP_NAME), '{}', 'utf-8')
    const { h } = setup() // userData 里没有清单文件
    expect(hasOurBackups(old)).toBe(true)
    expect((await autoExport(h, { dir: old })).ok).toBe(true)
  })

  it('目录里的用户文件不能充当"证据"', async () => {
    const dir = tmpDir('mine')
    fs.writeFileSync(path.join(dir, '我的资料.json'), '{}', 'utf-8')
    fs.writeFileSync(path.join(dir, `${BACKUP_PREFIX}手写的.txt`), 'x', 'utf-8')
    expect(hasOurBackups(dir)).toBe(false)
    const { h } = setup()
    expect((await autoExport(h, { dir })).ok).toBe(false)
  })

  it('取消选目录时不写清单，也不改变原状', async () => {
    const { h, userData } = setup({ pickCancel: true })
    const r = await h['backup:chooseDir']({})
    expect(r.canceled).toBe(true)
    expect(readTrustedDir(userData)).toBe('')
  })
})

/**
 * 导入侧：先量体积再读文件，非 JSON 给人话。
 * 这两条都不是"防坏人"，是"点错文件时别把应用拖死、别给一句看不懂的报错"。
 */
describe('backup:import 的体积上限与报错', () => {
  function setup(pickFile) {
    const handlers = {}
    registerBackupIpc({
      ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
      assertTrusted: () => {},
      getWindow: () => undefined,
      userDataDir: () => tmpDir('ud'),
      dialogApi: {
        showOpenDialog: async () => ({ canceled: false, filePaths: [pickFile] }),
        showSaveDialog: async () => ({ canceled: true })
      }
    })
    return handlers
  }

  it('正常 JSON 读得出来', async () => {
    const f = path.join(tmpDir(), 'ok.json')
    fs.writeFileSync(f, JSON.stringify({ students: [], schemaVersion: 2 }), 'utf-8')
    const r = await setup(f)['backup:import']({})
    expect(r.ok).toBe(true)
    expect(r.data.schemaVersion).toBe(2)
  })

  it('不是 JSON 时给一句人话，而不是 JSON.parse 的原始异常', async () => {
    const f = path.join(tmpDir(), 'photo.jpg')
    fs.writeFileSync(f, '\x00\x01\x02 不是文本', 'utf-8')
    const r = await setup(f)['backup:import']({})
    expect(r.ok).toBe(false)
    expect(r.error).toContain('不是有效的 JSON')
  })

  it('超过上限直接拒，且不把文件读进内存', async () => {
    const f = path.join(tmpDir(), 'huge.json')
    const stat = {
      isFile: () => true,
      size: MAX_IMPORT_BYTES + 1
    }
    const spy = vi.spyOn(fs, 'statSync').mockReturnValue(stat)
    const readSpy = vi.spyOn(fs.promises, 'readFile')
    const r = await setup(f)['backup:import']({})
    expect(r.ok).toBe(false)
    expect(r.error).toContain('文件过大')
    expect(readSpy).not.toHaveBeenCalled()
    readSpy.mockRestore()
    spy.mockRestore()
  })
})
