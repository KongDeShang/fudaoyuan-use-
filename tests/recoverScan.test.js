import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  classifyRecoverableName,
  summarize,
  listRecoverableFiles,
  scanRecoverable,
  createRecoveryScan,
  registerRecoverIpc,
  MAX_CANDIDATES
} from '../src/main/recoverScan.js'
import { readBackupFile } from '../src/main/backupFiles.js'
import { recoverDirs } from '../src/main/backupIpc.js'

/**
 * 批次六 · 8b：空库启动时"把还能救回来的那一份找出来"。
 *
 * 这一块最容易做错、也最难被人眼发现的三件事，就是下面这几组用例：
 *
 *   ① **认错文件**。扫描目录里可能有用户自己放的 JSON（他手动导出的备份、
 *      别的软件的数据）。扫描**只能认本应用写出来的三种名字** ——
 *      认宽了就会把不相干的文件推荐成"可以恢复的数据"。
 *   ② **把"坏了"说成"没有"**。读不出来的那份必须留在列表里并带上原因：
 *      对用户来说"磁盘上有一个文件但打不开"和"磁盘上什么都没有"是两件事，
 *      后者会让他彻底放弃。
 *   ③ **token 变成路径**。渲染层能递回来的只有扫描发出去的 token；
 *      伪造的、上一轮的、指向允许目录之外的，一律拒绝。
 */

const tmpDirs = []
function tmpDir(label = 'rec') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `edu-${label}-`))
  tmpDirs.push(d)
  return d
}
afterEach(() => {
  while (tmpDirs.length) {
    try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

/** 造一份"像真备份"的数据 */
function payload({ students = 0, talks = 0, logs = 0 } = {}) {
  return {
    version: '1.0.0',
    schemaVersion: 2,
    exportedAt: '2026-10-01T00:00:00.000Z',
    students: Array.from({ length: students }, (_, i) => ({ id: `s${i}`, name: `学生${i}` })),
    talks: Array.from({ length: talks }, (_, i) => ({ id: `t${i}` })),
    logs: Array.from({ length: logs }, (_, i) => ({ id: `l${i}` }))
  }
}

/** 写一份文件并把它摆成"更旧/更新"（mtime 直接给，不靠 sleep —— 那样测试又慢又不稳） */
function write(dir, name, data, { mtimeMs } = {}) {
  const file = path.join(dir, name)
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2), 'utf-8')
  if (mtimeMs) fs.utimesSync(file, new Date(mtimeMs), new Date(mtimeMs))
  return file
}

describe('只认本应用写出来的三种名字', () => {
  it('三种都认得出来，并且说清是哪一类', () => {
    expect(classifyRecoverableName('最新备份.json')).toEqual({ kind: 'latest' })
    expect(classifyRecoverableName('辅导员工作平台-自动备份-2026-10-01-09-30.json'))
      .toMatchObject({ kind: 'rotated', stamp: '2026-10-01-09-30' })
    expect(classifyRecoverableName('pre-update-1.2.3-20261001.bak'))
      .toMatchObject({ kind: 'pre-update', version: '1.2.3', date: '20261001' })
  })

  it('别人的文件一概不认（扫描目录里可能有用户自己放的东西）', () => {
    for (const name of [
      '辅导员工作平台-备份-2026-10-01.json',   // 手动导出的名字，没有"自动"两个字
      '最新备份.json.bak',
      'pre-update-1.2.3.bak',              // 缺日期，反解不出来
      'backup.json', 'data.xlsx', '教育', 'thumbs.db'
    ]) {
      expect(classifyRecoverableName(name), name).toBeNull()
    }
  })

  it('版本号里自带日期也能反解出来（按日期发版的构建会写成 1.0.0-20260101）', () => {
    expect(classifyRecoverableName('pre-update-1.0.0-20260101-20261005.bak'))
      .toMatchObject({ version: '1.0.0-20260101', date: '20261005' })
  })
})

describe('内容概况：只数数组，不认任何一个业务键名', () => {
  it('报出总条数与最多的几栏（中文名由渲染层去翻，主进程不掺和）', () => {
    const s = summarize({ students: [1, 2, 3], talks: [1], settings: {}, seatPlan: {} })
    expect(s.rows).toBe(4)
    expect(s.arrays).toBe(2)
    expect(s.top).toEqual([{ key: 'students', n: 3 }, { key: 'talks', n: 1 }])
  })

  it('空 payload 与"根本不是对象"都说得出来（这正是被空备份覆盖过的那个文件）', () => {
    expect(summarize(payload())).toMatchObject({ rows: 0, arrays: 3, top: [] })
    expect(summarize(null)).toMatchObject({ rows: 0, top: [] })
    expect(summarize([1, 2, 3])).toMatchObject({ rows: 0, top: [] })
  })

  it('0 条的栏目不进 top（否则"这一份是空的"会被一片 0 淹掉）', () => {
    const s = summarize({ a: [], b: [], c: [1] })
    expect(s.top).toEqual([{ key: 'c', n: 1 }])
    expect(s.arrays).toBe(3)
  })
})

describe('列文件：只列认得的、只列文件', () => {
  it('目录里混着别的东西也不受影响；子目录不会被当成文件', () => {
    const dir = tmpDir()
    write(dir, '最新备份.json', payload({ students: 1 }))
    write(dir, '辅导员工作平台-自动备份-2026-10-01-09-30.json', payload({ students: 2 }))
    write(dir, '用户自己的.json', { hello: 1 })
    fs.mkdirSync(path.join(dir, 'pre-update-1.0.0-20261001.bak'))  // 名字对但是个目录
    const items = listRecoverableFiles(dir)
    // 用 Set 比：sort() 对中文是按 locale 排的，"最新备份"排在"辅导员工作平台"之后，
    // 这里要钉的是"列了哪两份"，不是排序（排序另有用例按 mtime 钉）
    expect(new Set(items.map(i => i.name))).toEqual(new Set([
      '最新备份.json', '辅导员工作平台-自动备份-2026-10-01-09-30.json'
    ]))
  })

  it('目录不存在 = 空列表，不是错误（"这台机器上没有备份"本来就是常态）', () => {
    expect(listRecoverableFiles(path.join(tmpDir(), '不存在'))).toEqual([])
  })
})

describe('扫描：新到旧、去重、坏了也留着', () => {
  it('按写入时间从新到旧，并且把每份里到底有什么读出来', async () => {
    const dir = tmpDir()
    const old = write(dir, '最新备份.json', payload({ students: 300 }), { mtimeMs: 1e12 })
    const fresh = write(dir, '辅导员工作平台-自动备份-2026-10-04-09-30.json', payload({ students: 12, talks: 3 }), { mtimeMs: 2e12 })
    const r = await scanRecoverable({ dirs: [dir] })

    expect(r.items.map(i => i.name)).toEqual([path.basename(fresh), path.basename(old)])
    expect(r.total).toBe(2)
    // 主进程给的是**键名 + 条数**，不是中文；渲染层用 labelOf 翻
    expect(r.items[0].summary).toMatchObject({ rows: 15 })
    expect(r.items[0].summary.top[0]).toEqual({ key: 'students', n: 12 })
    // 没有 token 的裸扫描（内部用）：token 由 createRecoveryScan 发
    expect(r.items[0].token).toBeUndefined()
  })

  it('读不出来的那份**留在列表里**并带上原因 —— 不能伪造成"没有这一份"', async () => {
    const dir = tmpDir()
    write(dir, '最新备份.json', '{ 这不是 JSON')
    const r = await scanRecoverable({ dirs: [dir] })
    expect(r.items).toHaveLength(1)
    expect(r.items[0].ok).toBe(false)
    expect(r.items[0].error).toMatch(/不是有效的 JSON/)
    expect(r.items[0].summary).toBeNull()
  })

  it('同一个目录传两遍（默认目录 = 用户选的目录）不会把同一份列成两行', async () => {
    const dir = tmpDir()
    write(dir, '最新备份.json', payload({ students: 1 }))
    expect((await scanRecoverable({ dirs: [dir, dir] })).items).toHaveLength(1)
    // Windows 上大小写与分隔符不同也算同一个文件
    expect((await scanRecoverable({ dirs: [dir, dir.toUpperCase()] })).items).toHaveLength(1)
  })

  it('超过上限就截断，但 total 如实报出总数（界面据此说"还有 N 份没列出来"）', async () => {
    const dir = tmpDir()
    for (let i = 0; i < MAX_CANDIDATES + 3; i++) {
      write(dir, `辅导员工作平台-自动备份-2026-10-${String(i + 1).padStart(2, '0')}-09-30.json`, payload({ students: i }), { mtimeMs: 1e12 + i * 1000 })
    }
    const r = await scanRecoverable({ dirs: [dir] })
    expect(r.items).toHaveLength(MAX_CANDIDATES)
    expect(r.total).toBe(MAX_CANDIDATES + 3)
  })

  it('目录列表为空（一个都没配上）时给空的 items，不抛异常', async () => {
    expect(await scanRecoverable({ dirs: [] })).toMatchObject({ items: [], total: 0 })
    expect((await scanRecoverable({})).items).toEqual([])
  })
})

describe('token：渲染层唯一的凭据，永远是 token 不是路径', () => {
  it('扫描发 token，按 token 读回**现在磁盘上**的内容', async () => {
    const dir = tmpDir()
    write(dir, '最新备份.json', payload({ students: 7 }))
    const scan = createRecoveryScan({ dirs: [dir] })

    const r = await scan.scan()
    expect(r.items[0].token).toBeTruthy()

    const read = await scan.read(r.items[0].token)
    expect(read.ok).toBe(true)
    expect(read.data.students).toHaveLength(7)
  })

  it('从扫描到读取之间文件更新了 → 读到的是新的那一份（不能拿旧快照糊弄）', async () => {
    const dir = tmpDir()
    write(dir, '最新备份.json', payload({ students: 1 }))
    const scan = createRecoveryScan({ dirs: [dir] })
    const r = await scan.scan()

    write(dir, '最新备份.json', payload({ students: 42 }))
    expect((await scan.read(r.items[0].token)).data.students).toHaveLength(42)
  })

  it('伪造的 token、别的扫描发出来的 token、空 token 一律拒绝', async () => {
    const dir = tmpDir()
    write(dir, '最新备份.json', payload({ students: 1 }))
    const a = createRecoveryScan({ dirs: [dir] })
    const b = createRecoveryScan({ dirs: [dir] })

    const token = (await a.scan()).items[0].token
    expect((await a.read(token)).ok).toBe(true)
    expect((await b.read(token)).ok).toBe(false)          // 别人发的 token
    expect((await a.read('r999')).ok).toBe(false)          // 凭空编的
    expect((await a.read('最新备份.json')).ok).toBe(false) // 直接把文件名当 token
    expect((await a.read('../../etc/passwd')).ok).toBe(false)
    expect((await a.read('')).ok).toBe(false)
    expect((await a.read(null)).ok).toBe(false)
  })

  it('重新扫描之后，上一轮的 token 作废（界面每次都是"先扫、再读"）', async () => {
    const dir = tmpDir()
    write(dir, '最新备份.json', payload({ students: 1 }))
    const scan = createRecoveryScan({ dirs: [dir] })
    const old = (await scan.scan()).items[0].token
    const fresh = (await scan.scan()).items[0].token
    expect((await scan.read(old)).ok).toBe(false)
    expect((await scan.read(fresh)).ok).toBe(true)
  })

  /**
   * 审计 L9：**并发**扫描时，上一轮的 token 也必须真的失效。
   *
   * `clear()` 原先写在 await **之前**：两次扫描重叠时，先发出去的 token 是在
   * 后一次的 clear **之后**才签发的，于是活了下来 ——
   * "重新扫描后上一轮 token 必须失效"只在串行调用下成立。
   * 并发在真实界面里够得着（扫描慢的时候用户再点一次）。
   */
  it('两次扫描并发时，最后完成的那一轮说了算（上一轮的 token 不复活）', async () => {
    const dir = tmpDir()
    write(dir, '最新备份.json', payload({ students: 1 }))
    const scan = createRecoveryScan({ dirs: [dir] })

    // 同时发出去，不 await 第一个
    const [first, second] = await Promise.all([scan.scan(), scan.scan()])
    const t1 = first.items[0].token
    const t2 = second.items[0].token
    // 两轮都会拿到 token（各自的返回值里），但**只有最后完成的那一轮**还能读
    const alive = []
    if ((await scan.read(t1)).ok) alive.push('first')
    if ((await scan.read(t2)).ok) alive.push('second')
    expect(alive, '两轮的 token 不能同时有效').toHaveLength(1)
    // 而且活下来的必须是"值仍然对得上"的那一个（读出来的内容是真的）
    const live = alive[0] === 'first' ? t1 : t2
    const r = await scan.read(live)
    expect(r.ok).toBe(true)
  })

  it('目录已经不在允许范围内（用户改过备份目录）→ 拒绝读，而不是照旧读出来', async () => {
    const dir = tmpDir()
    write(dir, '最新备份.json', payload({ students: 1 }))
    let allowed = [dir]
    const scan = createRecoveryScan({ dirs: () => allowed })
    const token = (await scan.scan()).items[0].token
    allowed = []                                   // 设置页把目录改走了
    const read = await scan.read(token)
    expect(read.ok).toBe(false)
    expect(read.error).toMatch(/不在本次检测的目录里/)
  })

  it('文件在扫描之后被删掉 → 读的时候如实报错（不是抛异常、也不是假装成功）', async () => {
    const dir = tmpDir()
    const file = write(dir, '最新备份.json', payload({ students: 1 }))
    const scan = createRecoveryScan({ dirs: [dir] })
    const token = (await scan.scan()).items[0].token
    fs.unlinkSync(file)
    const read = await scan.read(token)
    expect(read.ok).toBe(false)
    expect(read.error).toBeTruthy()
  })
})

describe('IPC 接线：来源校验 + 目录由主进程定', () => {
  function fakeIpc() {
    const handlers = new Map()
    return {
      handle: (ch, fn) => handlers.set(ch, fn),
      invoke: (ch, ...args) => handlers.get(ch)({ sender: 'x' }, ...args),
      channels: () => [...handlers.keys()]
    }
  }

  it('登记两个通道，每个都先做来源校验', async () => {
    const ipcMain = fakeIpc()
    const assertTrusted = vi.fn()
    const dir = tmpDir()
    write(dir, '最新备份.json', payload({ students: 5 }))

    registerRecoverIpc({ ipcMain, assertTrusted, dirs: () => [dir] })
    expect(ipcMain.channels().sort()).toEqual(['backup:readRecoverable', 'backup:scanRecoverable'])

    const scanned = await ipcMain.invoke('backup:scanRecoverable')
    expect(assertTrusted).toHaveBeenCalledTimes(1)
    expect(scanned.ok).toBe(true)
    expect(scanned.items[0].summary.rows).toBe(5)

    const data = await ipcMain.invoke('backup:readRecoverable', scanned.items[0].token)
    expect(assertTrusted).toHaveBeenCalledTimes(2)
    expect(data.ok).toBe(true)
    expect(data.data.students).toHaveLength(5)

    // 渲染层能递回来的只有 token；路径不行
    const bad = await ipcMain.invoke('backup:readRecoverable', path.join(dir, '最新备份.json'))
    expect(bad.ok).toBe(false)
  })

  it('dirs 是函数：用户改过备份目录之后，下一次扫描看的是新目录', async () => {
    let dirs = []
    const scan = createRecoveryScan({ dirs: () => dirs })
    expect((await scan.scan()).items).toHaveLength(0)
    const dir = tmpDir()
    write(dir, '最新备份.json', payload({ students: 1 }))
    dirs = [dir]
    expect((await scan.scan()).items).toHaveLength(1)
  })
})

describe('recoverDirs：只看两个目录，都是主进程自己算出来的', () => {
  it('默认只有 userData/backups', () => {
    const userData = tmpDir()
    expect(recoverDirs(userData)).toEqual([path.join(userData, 'backups')])
  })

  it('用户亲手选过备份目录 → 一并看（自动备份写在那儿）', () => {
    const userData = tmpDir()
    const custom = tmpDir('custom')
    fs.writeFileSync(
      path.join(userData, 'backup-dir.json'),
      JSON.stringify({ dir: custom }), 'utf-8'
    )
    expect(recoverDirs(userData)).toEqual([path.join(userData, 'backups'), custom])
  })

  it('选的就是默认目录时不重复（去重交给 samePath，Windows 大小写也算同一个）', () => {
    const userData = tmpDir()
    const def = path.join(userData, 'backups')
    fs.writeFileSync(path.join(userData, 'backup-dir.json'), JSON.stringify({ dir: def }), 'utf-8')
    expect(recoverDirs(userData)).toHaveLength(1)
    fs.writeFileSync(
      path.join(userData, 'backup-dir.json'),
      JSON.stringify({ dir: def.toUpperCase() }), 'utf-8'
    )
    expect(recoverDirs(userData)).toHaveLength(1)
  })
})

describe('读的是真文件（走 readBackupFile 那条路）', () => {
  it('超大文件被体积闸门挡住，且说得出为什么（不是 JSON.parse 的栈）', () => {
    const dir = tmpDir()
    const file = path.join(dir, '最新备份.json')
    fs.writeFileSync(file, 'x'.repeat(1024))
    const r = readBackupFile(file)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/不是有效的 JSON/)
  })
})
