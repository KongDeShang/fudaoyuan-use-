import { describe, it, expect, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { registerAppIpc, FACTORY_RESET_KEEP, STORAGE_CLEANUP_DIRS, diagnosticsDir } from '../src/main/appIpc.js'
import { crashReportsDir } from '../src/main/crashGuard.js'
import { readZip } from '../src/main/zip.js'
import { ATTACHMENT_DIR, ATTACHMENT_EXT } from '../src/main/feedbackIpc.js'

/**
 * 应用级 IPC 的两件要紧事：
 *   · 恢复出厂**到底删了什么、留了什么**，删不掉的有没有如实报回去
 *   · 打开路径的闸门（appIpc 用的是 trust.js 的 isInsideDir，这里连真实现一起验）
 *
 * 用的是真 fs、真临时目录、真删除 —— 这段代码的全部作用就是删文件，
 * 而"删了哪些"用假 fs 验等于没验（假 fs 里没有"用户目录下本来还有什么"）。
 */

const tmpDirs = []
function tmpDir(label = 'appipc') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `edu-${label}-`))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

/**
 * 审计 M12 的**跨模块**那半：反馈附件的白名单目录必须**就是**诊断目录。
 *
 * 两边各写一个目录名就会分家 —— 到时候用户勾了"附带诊断包"却收到
 * "附件只能取自诊断目录"的拒绝，而代码看起来完全正常（两个常量各自都对）。
 * 这条用例把两个模块的名字钉在一起：谁改了名，这里立刻红。
 */
describe('诊断目录的名字只有一处口径（审计 M12）', () => {
  it('feedbackIpc 允许的附件目录 == appIpc 的诊断目录', () => {
    expect(diagnosticsDir('C:/data')).toBe(path.join('C:/data', ATTACHMENT_DIR))
  })

  it('诊断目录里真实产出的文件类型都在白名单里（txt 诊断信息、zip 诊断包）', () => {
    // appIpc 落在这两个目录里的就是 .txt 与 .zip
    expect(ATTACHMENT_EXT.has('.txt')).toBe(true)
    expect(ATTACHMENT_EXT.has('.zip')).toBe(true)
    // 而 json 是备份与导出的格式，必须不在名单里 —— 那是 M12 的第二个口子
    expect(ATTACHMENT_EXT.has('.json')).toBe(false)
  })
})

/** 造一个最小的 ipcMain 收集器：拿到 handler 之后直接调用，不经过 Electron */
function collector() {
  const handlers = new Map()
  return {
    handlers,
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
    call: (channel, ...args) => handlers.get(channel)({ senderFrame: { url: 'http://localhost:5173/#/' } }, ...args)
  }
}

function setup({
  userData,
  opened = [],
  now,
  session,
  packaged = false,
  spawn,
  execPath,
  beforePurge,
  scheduleDeferredPurge,
  additionalPurgeDirs
} = {}) {
  const c = collector()
  registerAppIpc({
    ipcMain: c.ipcMain,
    assertTrusted: (event, channel) => {
      const url = event?.senderFrame?.url || ''
      if (!url.startsWith('http://localhost:5173')) throw new Error(`拒绝：${channel}`)
    },
    app: {
      getVersion: () => '1.1.0',
      isPackaged: packaged,
      getPath: () => userData,
      getLocale: () => 'zh-CN',
      quit: () => {}
    },
    shell: { openPath: async (p) => { opened.push(p) } },
    dialog: {},
    session,
    userDataDir: () => userData,
    now: now || (() => new Date('2026-10-04T08:00:00.000Z')),
    spawn,
    execPath,
    beforePurge,
    scheduleDeferredPurge,
    additionalPurgeDirs
  })
  return c
}

describe('app:version / app:userDataPath', () => {
  it('透传 app 的版本与数据目录', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    expect(await c.call('app:version')).toBe('1.1.0')
    expect(await c.call('app:userDataPath')).toBe(userData)
  })

  it('bootInfo 同一次主进程返回同一个 id，供开机动画区分重载', async () => {
    const c = setup({ userData: tmpDir() })
    const a = await c.call('app:bootInfo')
    const b = await c.call('app:bootInfo')
    expect(typeof a.id).toBe('string')
    expect(a.id.length).toBeGreaterThan(0)
    expect(b.id).toBe(a.id)
  })
})

describe('app:openPath：只放行数据目录内的路径', () => {
  it('目录内 → 交给 shell.openPath（路径已 resolve）', async () => {
    const userData = tmpDir()
    const opened = []
    const c = setup({ userData, opened })
    await c.call('app:openPath', path.join(userData, 'backups', 'x.json'))
    expect(opened).toHaveLength(1)
    expect(opened[0]).toBe(path.join(userData, 'backups', 'x.json'))
  })

  it('同前缀的兄弟目录 → 抛「路径越界」，且**不**调用 shell', async () => {
    const userData = tmpDir()
    const opened = []
    const c = setup({ userData, opened })
    await expect(c.call('app:openPath', `${userData}-evil/x`)).rejects.toThrow('路径越界')
    expect(opened).toEqual([])
  })

  it('`..` 绕出去 → 越界', async () => {
    const userData = tmpDir()
    const c = setup({ userData, opened: [] })
    await expect(c.call('app:openPath', path.join(userData, '..', '..', 'windows', 'system32'))).rejects.toThrow('路径越界')
  })
})

describe('app:factoryReset：清空整个本机数据目录，删不掉的要报出来', () => {
  it('业务数据、模型、备份、附件、日志、授权、试用与更新源全部清除', async () => {
    const userData = tmpDir()
    const keepFiles = {
      'license.json': { activated: true, tier: 'standard' },
      'trial.json': { startAt: '2026-01-01T00:00:00.000Z', endAt: '2026-01-31T00:00:00.000Z' },
      'update-source.json': { url: 'https://updates.example.com/' },
      'revoked.json': ['revoked-license']
    }
    for (const [name, data] of Object.entries(keepFiles)) {
      fs.writeFileSync(path.join(userData, name), JSON.stringify(data))
    }
    const removeDirs = ['IndexedDB', 'Local Storage', 'models', 'backups', 'diagnostics', 'documents', 'policy-files', 'comp-files', 'Cache']
    for (const name of removeDirs) {
      fs.mkdirSync(path.join(userData, name), { recursive: true })
      fs.writeFileSync(path.join(userData, name, 'remove.txt'), 'x')
    }
    fs.writeFileSync(path.join(userData, 'lock.json'), JSON.stringify({ pinSet: true }))
    fs.writeFileSync(path.join(userData, 'model-pref.json'), '{}')

    const c = setup({ userData })
    expect(await c.call('app:factoryReset')).toMatchObject({ ok: true, failed: [] })

    for (const name of Object.keys(keepFiles)) {
      expect(fs.existsSync(path.join(userData, name)), `${name} 也应删除`).toBe(false)
    }
    for (const name of removeDirs) {
      expect(fs.existsSync(path.join(userData, name)), `${name} 应该被删除`).toBe(false)
    }
    expect(fs.existsSync(path.join(userData, 'lock.json'))).toBe(false)
    expect(fs.existsSync(path.join(userData, 'model-pref.json'))).toBe(false)
  })

  it('应用管理的 backups 与 userData 内的自选备份目录都会清除，仍不触碰 userData 外的目录', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'backups'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'backups', '最新备份.json'), '{}')
    const custom = path.join(userData, '我的备份')
    fs.mkdirSync(custom, { recursive: true })
    fs.writeFileSync(path.join(custom, '辅导员工作平台-自动备份-20260101.json'), '{"private":true}')
    fs.writeFileSync(path.join(userData, 'backup-dir.json'), JSON.stringify({ dir: custom }))
    const external = path.join(tmpDir('external-backup'), '保留.zip')
    fs.writeFileSync(external, 'keep')

    const c = setup({ userData })
    expect(await c.call('app:factoryReset')).toMatchObject({ ok: true, failed: [] })

    expect(fs.existsSync(path.join(userData, 'backups')), '应用管理的备份应清除').toBe(false)
    expect(fs.existsSync(custom), 'userData 内的自选备份也属于本机应用数据').toBe(false)
    expect(fs.existsSync(path.join(userData, 'backup-dir.json')), '备份目录配置属于设置，应清除').toBe(false)
    expect(fs.readFileSync(external, 'utf8')).toBe('keep')
  })

  /**
   * license.json 必须单独钉一次：它是**文件**，与目录删除走不同边界。
   * B-26 后“恢复出厂=全部文件”包含授权，不能因为历史兼容悄悄留下。
   */
  it('license.json 也属于本机全部数据，恢复出厂必须删除', async () => {
    const userData = tmpDir()
    const license = { schemaVersion: 1, activated: true, tier: 'standard', licenseInfo: {}, code: 'x.y', activatedAt: '2026-01-01T00:00:00.000Z' }
    fs.writeFileSync(path.join(userData, 'license.json'), JSON.stringify(license))

    const c = setup({ userData })
    expect(await c.call('app:factoryReset')).toMatchObject({ ok: true, failed: [] })

    const p = path.join(userData, 'license.json')
    expect(fs.existsSync(p), '授权文件也应删除').toBe(false)
  })

  it('用户导入的资料与附件属于业务数据，恢复出厂时一并清除', async () => {
    const userData = tmpDir()
    const layout = {
      documents: ['报告.pdf'],
      'policy-files': ['学生手册.pdf'],
      'comp-files': ['通知.pdf']
    }
    for (const [dir, files] of Object.entries(layout)) {
      fs.mkdirSync(path.join(userData, dir), { recursive: true })
      for (const f of files) fs.writeFileSync(path.join(userData, dir, f), 'x')
    }
    const c = setup({ userData })
    expect(await c.call('app:factoryReset')).toMatchObject({ ok: true, failed: [] })

    for (const [dir, files] of Object.entries(layout)) {
      expect(fs.existsSync(path.join(userData, dir)), `${dir} 应被删除`).toBe(false)
      expect(files.length).toBeGreaterThan(0)
    }
  })

  it('恢复出厂的"会清 / 会留"清单是主进程给的，界面照着说（不再只有一句含糊的"清除所有数据"）', async () => {
    const c = setup({ userData: tmpDir() })
    const info = await c.call('app:factoryResetInfo')
    expect(info.ok).toBe(true)
    expect(info.clears.join('|')).toContain('学生')
    expect(info.clears.join('|')).toContain('授权')
    const keeps = info.keeps.join('|')
    expect(keeps).toContain('安装文件')
    expect(keeps).not.toContain('授权')
    expect(FACTORY_RESET_KEEP).toEqual([])
    expect(info.stats).toHaveProperty('models')
    expect(info.stats).toHaveProperty('backups')
  })

  it('影响预览返回真实文件数量', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'models'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'models', '4b.gguf'), 'x')
    fs.writeFileSync(path.join(userData, 'models', '8b.gguf'), 'x')
    fs.mkdirSync(path.join(userData, 'backups'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'backups', 'one.json'), 'x')
    fs.mkdirSync(path.join(userData, 'diagnostics'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'diagnostics', 'one.txt'), 'x')

    const c = setup({ userData })
    const info = await c.call('app:factoryResetInfo')
    expect(info.stats).toMatchObject({ models: 2, backups: 1, diagnostics: 1, attachments: 0 })
  })

  it('删不掉的进 failed 并返回 ok:false（以前是空 catch，静默算成功）', async () => {
    const userData = tmpDir()
    const locked = path.join(userData, 'locked')
    fs.mkdirSync(locked, { recursive: true })
    fs.writeFileSync(path.join(userData, 'ok.txt'), 'x')

    const c = setup({ userData })
    // 只让 locked 这一项删除抛错，模拟"文件被别的进程占用"
    const realRm = fs.rmSync
    fs.rmSync = (p, opts) => {
      if (String(p).includes('locked')) { const e = new Error('EPERM: operation not permitted'); e.code = 'EPERM'; throw e }
      return realRm(p, opts)
    }
    let result
    try {
      result = await c.call('app:factoryReset')
    } finally {
      fs.rmSync = realRm
    }

    expect(result.ok).toBe(false)
    expect(result.failed).toHaveLength(1)
    expect(result.failed[0].name).toBe('locked')
    expect(result.failed[0].error).toMatch(/EPERM/)
    // 删得掉的仍然要删掉：一项失败不该让整轮中止
    expect(fs.existsSync(path.join(userData, 'ok.txt'))).toBe(false)
  })

  it('模型与 Chromium 文件被占用时，先释放会话并安排退出后补删', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'IndexedDB'), { recursive: true })
    fs.mkdirSync(path.join(userData, 'Cache'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'students-keep.txt'), 'x')

    const calls = { storage: 0, cache: 0, code: 0, release: 0 }
    const session = {
      defaultSession: {
        clearStorageData: async () => { calls.storage++ },
        clearCache: async () => { calls.cache++ },
        clearCodeCaches: async () => { calls.code++ }
      }
    }
    const scheduled = []
    const realRm = fs.rmSync
    fs.rmSync = (p, opts) => {
      if (/[/\\](IndexedDB|Cache)$/.test(String(p))) {
        const e = new Error('EBUSY: resource busy'); e.code = 'EBUSY'; throw e
      }
      return realRm(p, opts)
    }
    let result
    try {
      const c = setup({
        userData,
        session,
        beforePurge: async () => { calls.release++ },
        scheduleDeferredPurge: async (payload) => { scheduled.push(payload); return { ok: true } }
      })
      result = await c.call('app:factoryReset')
    } finally {
      fs.rmSync = realRm
    }

    expect(calls).toEqual({ storage: 1, cache: 1, code: 1, release: 1 })
    expect(result).toMatchObject({ ok: true, failed: [], deferred: true, quitRequired: true })
    expect(result.remaining).toEqual(expect.arrayContaining(['IndexedDB', 'Cache']))
    expect(scheduled).toHaveLength(1)
    expect(fs.existsSync(path.join(userData, 'students-keep.txt'))).toBe(true)
  })

  it('session 没清成功且无法安排补删时，失败仍要如实报', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'IndexedDB'), { recursive: true })
    const session = {
      defaultSession: {
        clearStorageData: async () => { throw new Error('session 不可用') },
        clearCache: async () => {}
      }
    }
    const realRm = fs.rmSync
    fs.rmSync = (p, opts) => {
      if (/[/\\]IndexedDB$/.test(String(p))) {
        const e = new Error('EBUSY: resource busy'); e.code = 'EBUSY'; throw e
      }
      return realRm(p, opts)
    }
    let result
    try {
      const c = setup({ userData, session })
      result = await c.call('app:factoryReset')
    } finally {
      fs.rmSync = realRm
    }
    expect(result.ok).toBe(false)
    expect(result.failed.map(item => item.name)).toEqual(expect.arrayContaining(['浏览器存储', 'IndexedDB']))
  })

  it('空的数据目录不抛（全新安装第一次点这个按钮）', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    expect(await c.call('app:factoryReset')).toMatchObject({ ok: true, failed: [] })
  })

  it('Chromium 锁文件保留到退出后补删，避免应用提前退出', async () => {
    const userData = tmpDir()
    fs.writeFileSync(path.join(userData, 'lockfile'), 'locked')
    const scheduled = []
    const c = setup({
      userData,
      scheduleDeferredPurge: async (payload) => {
        scheduled.push(payload)
        return { ok: true }
      }
    })

    const result = await c.call('app:factoryReset')

    expect(result).toMatchObject({ ok: true, deferred: true, quitRequired: true })
    expect(result.remaining).toContain('lockfile')
    expect(fs.existsSync(path.join(userData, 'lockfile'))).toBe(true)
    expect(scheduled[0].targets).toContain(userData)
  })

  it('恢复出厂同时删除 updater 缓存目录', async () => {
    const userData = tmpDir()
    const updater = path.join(tmpDir('updater'), 'edu-updater')
    fs.mkdirSync(updater, { recursive: true })
    fs.writeFileSync(path.join(updater, 'pending.exe'), 'x')

    const c = setup({ userData, additionalPurgeDirs: [updater] })
    const result = await c.call('app:factoryReset')

    expect(result.ok).toBe(true)
    expect(fs.existsSync(updater)).toBe(false)
  })
})

/**
 * 批次五 · 7b：数据目录占用。
 *
 * 这张卡片是给用户拿主意的（"要不要清一清"、"卸载会不会丢"），所以它有两个
 * 必须钉住的性质：**数得准**（体积真的加起来）与**不撒谎**（读不动的条目要
 * 标成"读不动"，不能报成 0 B）。
 */
describe('app:storageInfo：数据目录的路径与占用', () => {
  it('返回路径、总体积，并把占地方的大头排前面', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'models'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'models', 'a.gguf'), Buffer.alloc(30 * 1024))
    fs.mkdirSync(path.join(userData, 'backups', 'sub'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'backups', 'b.json'), Buffer.alloc(2 * 1024))
    fs.writeFileSync(path.join(userData, 'backups', 'sub', 'c.json'), Buffer.alloc(1024))
    fs.writeFileSync(path.join(userData, 'stray.txt'), Buffer.alloc(10))

    const c = setup({ userData })
    const r = await c.call('app:storageInfo')

    expect(r.ok).toBe(true)
    expect(r.userDataDir).toBe(userData)
    // 3000 + 2048 + 1024 + 10 —— 子目录要递归进去，不是只看一层
    expect(r.totalBytes).toBe(30 * 1024 + 2 * 1024 + 1024 + 10)
    expect(r.entries.map(e => e.name)).toEqual(['models', 'backups', 'stray.txt'])
    expect(r.entries[0].dir).toBe(true)
    expect(r.entries[2].dir).toBe(false)
    expect(r.entries.find(e => e.name === 'backups').bytes).toBe(3 * 1024)
    expect(r.entries.every(e => e.readable === true)).toBe(true)
  })

  it('只读不动：统计完目录里的东西原样都在', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'IndexedDB'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'IndexedDB', 'x.leveldb'), 'x')
    fs.writeFileSync(path.join(userData, 'model-pref.json'), '{}')

    const c = setup({ userData })
    await c.call('app:storageInfo')

    expect(fs.existsSync(path.join(userData, 'IndexedDB', 'x.leveldb'))).toBe(true)
    expect(fs.existsSync(path.join(userData, 'model-pref.json'))).toBe(true)
  })

  it('条目里只有 name/dir/bytes/readable —— 不许把磁盘路径或文件内容带出去', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'IndexedDB'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'IndexedDB', '000001.log'), '学生姓名不该出现在这里')

    const c = setup({ userData })
    const r = await c.call('app:storageInfo')

    for (const e of r.entries) {
      expect(Object.keys(e).sort()).toEqual(['bytes', 'dir', 'name', 'readable'])
    }
    expect(JSON.stringify(r)).not.toContain('学生姓名')
    // entries 里给的是**直接子项**的名字，不是完整路径 ——
    // 完整路径只有顶层 userDataDir 那一份，条目各带一份没有意义、还多一处要脱敏的地方
    expect(JSON.stringify(r.entries)).not.toContain('IndexedDB' + path.sep)
    expect(r.entries[0].name).toBe('IndexedDB')
  })

  it('读不动的条目标成 readable:false（0 B 与"没权限看"不是一回事）', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'locked'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'ok.txt'), 'x')

    const c = setup({ userData })
    const realStat = fs.statSync
    fs.statSync = (p, ...rest) => {
      if (String(p).endsWith('locked')) { const e = new Error('EACCES'); e.code = 'EACCES'; throw e }
      return realStat(p, ...rest)
    }
    let r
    try {
      r = await c.call('app:storageInfo')
    } finally {
      fs.statSync = realStat
    }

    expect(r.ok).toBe(true)
    expect(r.entries.find(e => e.name === 'locked').readable).toBe(false)
    expect(r.entries.find(e => e.name === 'ok.txt').readable).toBe(true)
  })

  it('目录还不存在 → ok:false 并给出路径，而不是一份"0 B"的假明细', async () => {
    const missing = path.join(tmpDir(), '还没建过')
    const c = setup({ userData: missing })
    const r = await c.call('app:storageInfo')
    expect(r.ok).toBe(false)
    expect(r.userDataDir).toBe(missing)
    expect(r.error).toMatch(/尚未创建/)
  })

  it('空目录 → ok:true 且占用为 0（真的是空的，这时 0 是真话）', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    const r = await c.call('app:storageInfo')
    expect(r).toMatchObject({ ok: true, totalBytes: 0, entries: [] })
  })
})

describe('app:cleanupStorageCategory：只清理白名单里的可再生数据', () => {
  it('缓存与诊断可分别清理，业务库、模型和备份原样保留', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'Cache'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'Cache', 'cache.bin'), Buffer.alloc(1024))
    fs.mkdirSync(path.join(userData, 'diagnostics'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'diagnostics', 'report.txt'), Buffer.alloc(2048))
    for (const name of ['IndexedDB', 'models', 'backups']) {
      fs.mkdirSync(path.join(userData, name), { recursive: true })
      fs.writeFileSync(path.join(userData, name, 'keep.bin'), Buffer.alloc(4096))
    }

    const c = setup({ userData })
    const cache = await c.call('app:cleanupStorageCategory', 'cache')
    expect(cache).toMatchObject({ ok: true, removedBytes: 1024 })
    expect(fs.existsSync(path.join(userData, 'Cache'))).toBe(false)
    expect(fs.existsSync(path.join(userData, 'diagnostics'))).toBe(true)

    const diagnostics = await c.call('app:cleanupStorageCategory', 'diagnostics')
    expect(diagnostics).toMatchObject({ ok: true, removedBytes: 2048 })
    expect(fs.existsSync(path.join(userData, 'diagnostics'))).toBe(false)
    for (const name of ['IndexedDB', 'models', 'backups']) {
      expect(fs.existsSync(path.join(userData, name, 'keep.bin'))).toBe(true)
    }
  })

  it('未知类别直接拒绝，不把白名单外的目录交给渲染层', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'IndexedDB'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'IndexedDB', 'keep.bin'), 'keep')
    const c = setup({ userData })

    const result = await c.call('app:cleanupStorageCategory', '../')
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/不支持/)
    expect(fs.existsSync(path.join(userData, 'IndexedDB', 'keep.bin'))).toBe(true)
    expect(STORAGE_CLEANUP_DIRS.cache).toContain('Cache')
    expect(STORAGE_CLEANUP_DIRS.diagnostics).toEqual(['diagnostics'])
  })

  it('清缓存前先释放 Electron 存储、网络缓存与代码缓存，并返回实际释放量', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'Cache'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'Cache', 'cache.bin'), Buffer.alloc(4096))
    fs.mkdirSync(path.join(userData, 'models'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'models', 'keep.gguf'), Buffer.alloc(1024))
    const calls = []
    const session = {
      defaultSession: {
        clearStorageData: async () => calls.push('storage'),
        clearCache: async () => calls.push('cache'),
        clearCodeCaches: async () => calls.push('code')
      }
    }

    const c = setup({ userData, session })
    const result = await c.call('app:cleanupStorageCategory', 'cache')

    expect(calls).toEqual(['storage', 'cache', 'code'])
    expect(result).toMatchObject({ ok: true, removedBytes: 4096, remaining: [] })
    expect(fs.existsSync(path.join(userData, 'models', 'keep.gguf'))).toBe(true)
    expect(result.completedAt).toBeTruthy()
  })
})

describe('app:diagnostics：写出一份报告，只含计数不含学生数据正文', () => {
  it('落盘到 userData/diagnostics/ 并返回路径', async () => {
    const userData = tmpDir()
    fs.mkdirSync(path.join(userData, 'models'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'models', 'qwen.gguf'), Buffer.alloc(2048))

    const c = setup({ userData })
    const r = await c.call('app:diagnostics', {
      version: '1.1.0',
      route: '/settings',
      storage: 'IndexedDB：已就绪',
      counts: { 学生档案: 240, 谈话记录: 12 },
      errors: [{ time: '2026-10-04T07:00:00.000Z', source: 'vue', message: '渲染出错', stack: 'at X' }]
    })

    expect(r.ok).toBe(true)
    expect(r.dir).toBe(diagnosticsDir(userData))
    expect(fs.existsSync(r.path)).toBe(true)

    const text = fs.readFileSync(r.path, 'utf8')
    expect(text).toContain('诊断信息')
    expect(text).toContain('学生档案: 240')
    expect(text).toContain('qwen.gguf')
    expect(text).toContain('渲染出错')
    expect(text).toContain('/settings')
  })

  it('rendererInfo 是垃圾时不炸（主进程不能因为界面传了个 null 就崩）', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    for (const v of [undefined, null, 'string', 42]) {
      const r = await c.call('app:diagnostics', v)
      expect(r.ok).toBe(true)
    }
  })

  /**
   * 审计 S3：txt 诊断报告**必须**先脱敏，而正文里印着"不含任何学生数据的正文，
   * 可安全发送给开发者" —— 用户正是照着这句话把这份 txt 贴出去的。
   * zip 那条路早就洗过（diagnosticPackage 的 scrubErrors），只有 txt 漏了。
   */
  it('渲染层报错里夹着的学号/手机号先脱敏再进正文（同 zip 那份清洗）', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    const r = await c.call('app:diagnostics', {
      version: '1.1.0',
      errors: [
        { time: '2026-10-04T07:00:00.000Z', source: 'app', message: '读取学号 2024010001 失败', stack: 'at A()' },
        { time: '2026-10-04T07:01:00.000Z', source: 'app', message: '手机号 13812345678 校验失败', stack: '' }
      ]
    })
    const text = fs.readFileSync(r.path, 'utf8')

    // 两个原始号码都不许出现
    expect(text).not.toContain('2024010001')
    expect(text).not.toContain('13812345678')
    // 但"哪一条报错、错在哪个字段"必须仍然看得出来 ——
    // 为了脱敏把整段抹掉，等于把这份报告唯一的用途也抹掉了
    expect(text).toContain('读取学号')
    expect(text).toContain('校验失败')
    expect(text).toContain('2024****01')
  })

  it('会把崩溃报告的尾部一起带上（没报告时说明是好事）', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    const r1 = await c.call('app:diagnostics', {})
    expect(fs.readFileSync(r1.path, 'utf8')).toContain('没有崩溃报告')

    const dir = crashReportsDir(userData)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, '2026-10-04T07-00-00-000Z.log'), '时间：…\n类型：uncaughtException\n○ 标记行\n')
    const r2 = await c.call('app:diagnostics', {})
    const text = fs.readFileSync(r2.path, 'utf8')
    expect(text).toContain('○ 标记行')
    expect(text).toContain('2026-10-04T07-00-00-000Z.log')
  })

  it('崩溃报告尾部里的手机号/本地路径会被脱敏', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    const dir = crashReportsDir(userData)
    fs.mkdirSync(dir, { recursive: true })
    // 尾部是错误 message/stack 的自由文本，可能混进学生手机号与本地路径
    fs.writeFileSync(path.join(dir, '2026-10-04T07-00-00-000Z.log'),
      '时间：…\n类型：uncaughtException\n读取学号 2024010001 手机 13812345678 失败\nC:\\Users\\kou\\学生名单.xlsx')
    const r = await c.call('app:diagnostics', {})
    const text = fs.readFileSync(r.path, 'utf8')
    expect(text).not.toContain('13812345678')
    expect(text).not.toContain('C:\\Users\\kou')
    expect(text).toContain('2026-10-04T07-00-00-000Z.log')
  })

  it('文件名带时间戳，两次导出不互相覆盖', async () => {
    const userData = tmpDir()
    let t = 0
    const c = setup({ userData, now: () => new Date(1_700_000_000_000 + t++ * 1000) })
    const a = await c.call('app:diagnostics', {})
    const b = await c.call('app:diagnostics', {})
    expect(a.path).not.toBe(b.path)
    expect(fs.existsSync(a.path)).toBe(true)
    expect(fs.existsSync(b.path)).toBe(true)
    expect(path.basename(a.path)).toMatch(/^diagnostics-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.txt$/)
  })
})

describe('app:exportDiagnosticPackage：真落一个 zip，且里面没有学生数据', () => {
  it('返回 ok 与路径，盘上确实是个能被 readZip 解开的包', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    const r = await c.call('app:exportDiagnosticPackage', {
      tierLabel: '标准版',
      activated: false,
      rendererInfo: { version: '1.1.0', route: '/settings', counts: { 学生档案: 240 }, errors: [] },
      settings: { userName: '王老师', licenseKey: 'SECRET-CODE' },
      logs: [{
        id: 'l1', timestamp: '2026-10-04T07:00:00.000Z', module: '重点学生', action: '编辑',
        target: '张三', person: true, diff: [{ field: 'notes', label: '备注', old: '父亲患病', new: '' }]
      }]
    })

    expect(r.ok).toBe(true)
    expect(r.dir).toBe(diagnosticsDir(userData))
    expect(path.basename(r.path)).toMatch(/^诊断包_辅导员工作平台_v1\.1\.0_\d{8}_\d{6}\.zip$/)

    const back = readZip(fs.readFileSync(r.path))
    expect(back.map(e => e.name)).toContain('README.txt')
    expect(back.map(e => e.name)).toContain('operation-logs.json')

    const all = back.map(e => e.data.toString('utf8')).join('\n')
    expect(all).not.toContain('张三')
    expect(all).not.toContain('SECRET-CODE')
    expect(all).not.toContain('父亲患病')
    // 诊断要的东西还在
    expect(all).toContain('标准版')
    expect(all).toContain('重点学生')
  })

  it('payload 是垃圾（null / 字符串）时也能导，不炸', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    for (const v of [undefined, null, 'x', 42]) {
      const r = await c.call('app:exportDiagnosticPackage', v)
      expect(r.ok).toBe(true)
    }
  })

  it('同一秒连点两次不覆盖：第二次带序号，两个文件都在', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    const a = await c.call('app:exportDiagnosticPackage', {})
    const b = await c.call('app:exportDiagnosticPackage', {})
    expect(a.path).not.toBe(b.path)
    expect(fs.existsSync(a.path)).toBe(true)
    expect(fs.existsSync(b.path)).toBe(true)
    expect(path.basename(b.path)).toMatch(/-1\.zip$/)
  })
})

/**
 * P-3：卸载程序。
 * - 开发环境（isPackaged=false）不可用，界面据此隐藏按钮；
 * - 安装版但目录里找不到 Uninstall*.exe 时同样不可用；
 * - 都满足时拉起卸载器（不传 /S，交给向导），随后退出应用。
 */
describe('P-3 app:uninstall 卸载程序', () => {
  function installDir() {
    const dir = tmpDir('uninstall')
    return dir
  }

  it('开发环境不可用（reason=dev）', async () => {
    const c = setup({ userData: tmpDir(), packaged: false })
    const info = await c.call('app:uninstallInfo')
    expect(info).toMatchObject({ ok: true, available: false, reason: 'dev' })
    expect(await c.call('app:uninstall')).toMatchObject({ available: false, reason: 'dev' })
  })

  it('安装版但找不到卸载器时不可用（reason=not-installed）', async () => {
    const dir = installDir()
    fs.writeFileSync(path.join(dir, 'app.exe'), '')
    const c = setup({ userData: tmpDir(), packaged: true, execPath: path.join(dir, 'app.exe') })
    const info = await c.call('app:uninstallInfo')
    expect(info).toMatchObject({ ok: true, available: false, reason: 'not-installed' })
  })

  it('安装版 + 有卸载器：拉起卸载器并安排退出', async () => {
    const dir = installDir()
    fs.writeFileSync(path.join(dir, 'app.exe'), '')
    fs.writeFileSync(path.join(dir, 'Uninstall 辅导员工作平台.exe'), '')
    const spawned = []
    const c = setup({
      userData: tmpDir(),
      packaged: true,
      execPath: path.join(dir, 'app.exe'),
      spawn: (cmd, args, opts) => { spawned.push({ cmd, args, opts }); return { unref() {} } }
    })
    const info = await c.call('app:uninstallInfo')
    expect(info).toMatchObject({ ok: true, available: true })
    const result = await c.call('app:uninstall')
    expect(result.ok).toBe(true)
    expect(spawned).toHaveLength(1)
    expect(spawned[0].cmd).toContain('Uninstall')
    expect(spawned[0].args).toEqual([])
    expect(spawned[0].opts.detached).toBe(true)
  })
})
