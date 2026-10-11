import { describe, it, expect, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { registerAppIpc, FACTORY_RESET_KEEP, diagnosticsDir } from '../src/main/appIpc.js'
import { crashReportsDir } from '../src/main/crashGuard.js'
import { readZip } from '../src/main/zip.js'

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

/** 造一个最小的 ipcMain 收集器：拿到 handler 之后直接调用，不经过 Electron */
function collector() {
  const handlers = new Map()
  return {
    handlers,
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
    call: (channel, ...args) => handlers.get(channel)({ senderFrame: { url: 'http://localhost:5173/#/' } }, ...args)
  }
}

function setup({ userData, opened = [], now } = {}) {
  const c = collector()
  registerAppIpc({
    ipcMain: c.ipcMain,
    assertTrusted: (event, channel) => {
      const url = event?.senderFrame?.url || ''
      if (!url.startsWith('http://localhost:5173')) throw new Error(`拒绝：${channel}`)
    },
    app: {
      getVersion: () => '1.1.0',
      isPackaged: false,
      getPath: () => userData,
      getLocale: () => 'zh-CN'
    },
    shell: { openPath: async (p) => { opened.push(p) } },
    dialog: {},
    userDataDir: () => userData,
    now: now || (() => new Date('2026-10-04T08:00:00.000Z'))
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

describe('app:factoryReset：删业务数据、留模型，且删不掉的要报出来', () => {
  it('保留名单里的目录原样留下（models 是资源不是数据）', async () => {
    const userData = tmpDir()
    for (const name of FACTORY_RESET_KEEP) {
      fs.mkdirSync(path.join(userData, name), { recursive: true })
      fs.writeFileSync(path.join(userData, name, 'keep.txt'), 'x')
    }
    // 几个该被删的：IndexedDB 里是学生数据，reports 是导出物，root 级的散文件
    fs.mkdirSync(path.join(userData, 'reports'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'reports', 'r.html'), 'x')
    fs.writeFileSync(path.join(userData, 'model-pref.json'), '{}')
    fs.writeFileSync(path.join(userData, 'stray.txt'), 'x')

    const c = setup({ userData })
    expect(await c.call('app:factoryReset')).toEqual({ ok: true, failed: [] })

    for (const name of FACTORY_RESET_KEEP) {
      expect(fs.existsSync(path.join(userData, name)), `${name} 不该被删`).toBe(true)
      expect(fs.existsSync(path.join(userData, name, 'keep.txt')), `${name} 的内容不该被删`).toBe(true)
    }
    expect(fs.existsSync(path.join(userData, 'reports'))).toBe(false)
    expect(fs.existsSync(path.join(userData, 'model-pref.json'))).toBe(false)
    expect(fs.existsSync(path.join(userData, 'stray.txt'))).toBe(false)
  })

  /**
   * 上面那条循环是**跟着 FACTORY_RESET_KEEP 走的** —— 谁把某一项从名单里删掉，
   * 那条断言就跟着少一条，测试照样绿。所以"保留备份"这件事必须单独钉一次：
   * 它防的是一条真正的数据全丢路径（数据没了、本机仅存的救援副本也没了）。
   */
  it('backups 里的救援副本必须留下 —— 恢复出厂不该连备份一起删', async () => {
    const userData = tmpDir()
    // 真实布局：userData/backups/ 下既有自动备份，也有更新前备份
    fs.mkdirSync(path.join(userData, 'backups'), { recursive: true })
    fs.writeFileSync(path.join(userData, 'backups', '最新备份.json'), '{}')
    fs.writeFileSync(path.join(userData, 'backups', 'pre-update-2.0.0-20260101.bak'), '{}')

    const c = setup({ userData })
    expect(await c.call('app:factoryReset')).toEqual({ ok: true, failed: [] })

    expect(fs.existsSync(path.join(userData, 'backups', '最新备份.json')), '自动备份不该被删').toBe(true)
    expect(fs.existsSync(path.join(userData, 'backups', 'pre-update-2.0.0-20260101.bak')), '更新前备份不该被删').toBe(true)
  })

  /**
   * license.json 也必须单独钉一次，两个原因：
   *   ① 与上一条同理 —— 跟着常量走的循环钉不住"某一项被删掉"；
   *   ② 它是**文件**，而那条循环给每个保留项建的是**目录**
   *      （`mkdirSync(userData/<name>)`）。也就是说循环里的 license.json 是一个
   *      同名目录，根本没覆盖真实情况。
   * 它防的是：用户（或客服让他）点一次「恢复出厂」排查故障，**授权就没了**。
   */
  it('license.json 必须留下 —— 恢复出厂不该把用户买来的授权删掉', async () => {
    const userData = tmpDir()
    const license = { schemaVersion: 1, activated: true, tier: 'standard', licenseInfo: {}, code: 'x.y', activatedAt: '2026-01-01T00:00:00.000Z' }
    fs.writeFileSync(path.join(userData, 'license.json'), JSON.stringify(license))

    const c = setup({ userData })
    expect(await c.call('app:factoryReset')).toEqual({ ok: true, failed: [] })

    const p = path.join(userData, 'license.json')
    expect(fs.existsSync(p), '授权文件被删了 —— 用户得重新输激活码').toBe(true)
    // 内容也要原样：删了再补一份空的等于没保留
    expect(JSON.parse(fs.readFileSync(p, 'utf8')).tier).toBe('standard')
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

  it('空的数据目录不抛（全新安装第一次点这个按钮）', async () => {
    const userData = tmpDir()
    const c = setup({ userData })
    expect(await c.call('app:factoryReset')).toEqual({ ok: true, failed: [] })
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
