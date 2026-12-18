import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * 自动备份的**接线**（F1 目录 / F5 失败可见）。
 *
 * 判定本身在 backup.test.js 里单测过了；这里只验三件容易接错的事：
 *   1. 用户设的目录真的传下去了（F1）—— 不传的话界面上改了目录、实际还写老地方；
 *   2. 失败真的落到 settings（F5）—— 只返回 { ok:false } 而不记录，设置页就永远是"正常"；
 *   3. 成功真的把失败痕迹清掉 —— 否则"上次失败"会永远挂在那儿。
 *
 * ebridge 被 mock 成"受控的 IPC"：真机上的备份行为由临时探针验证过（不入库），
 * 这里要的是分支接线，不是文件系统。
 */

vi.mock('../src/renderer/src/utils/ebridge.js', () => ({
  // 都必须是 vi.fn：返回普通箭头函数就没法 mockReturnValue / 断言调用参数
  isElectron: vi.fn(() => true),
  autoExportBackupArchiveNative: vi.fn()
}))

const { autoBackupFlow, buildImportReport } = await import('../src/renderer/src/utils/backupFlow.js')
const { isElectron, autoExportBackupArchiveNative } = await import('../src/renderer/src/utils/ebridge.js')
const { backupStateOf, BACKUP_COLLECTIONS } = await import('../src/renderer/src/utils/backup.js')

/**
 * 够用的假 store：只需 settings / markDirty / 几个集合。
 *
 * **默认带一名学生**：批次六 · 8b 之后，空库的自动备份会被守卫挡掉（见下面那条用例），
 * 于是"空 store"已经不是一个普通的输入，而是一个专门的分支 —— 它得单独写清楚。
 */
function fakeStore(settings = {}, { students = [{ id: 's1' }] } = {}) {
  return {
    settings,
    students,
    dirty: [],
    markDirty(key) { this.dirty.push(key) }
  }
}

describe('autoBackupFlow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    isElectron.mockReturnValue(true)
  })

  it('锁定态直接跳过：不生成备份，避免用空敏感集合覆盖唯一完整备份（G-1）', async () => {
    const store = fakeStore({ backupDir: 'D:/bak' })
    store.cryptoLocked = true

    const r = await autoBackupFlow(store)

    expect(r).toMatchObject({ ok: false, skipped: true, reason: 'locked' })
    expect(autoExportBackupArchiveNative).not.toHaveBeenCalled()
    expect(store.settings.lastBackupAt).toBeUndefined()
  })

  it('把 settings.backupDir 传给主进程（F1）', async () => {
    autoExportBackupArchiveNative.mockResolvedValue({ ok: true, path: 'D:/bak/最新备份.json', dir: 'D:/bak' })
    const store = fakeStore({ backupDir: 'D:/bak' })
    await autoBackupFlow(store)
    expect(autoExportBackupArchiveNative).toHaveBeenCalledWith(expect.anything(), { dir: 'D:/bak' })
  })

  it('没设目录时传空串（主进程据此用默认 userData/backups）', async () => {
    autoExportBackupArchiveNative.mockResolvedValue({ ok: true })
    await autoBackupFlow(fakeStore({}))
    expect(autoExportBackupArchiveNative).toHaveBeenCalledWith(expect.anything(), { dir: '' })
  })

  it('失败时把原因写进 settings 并标脏（F5）', async () => {
    autoExportBackupArchiveNative.mockResolvedValue({
      ok: false, dir: 'E:\\', error: '没有权限写入「E:\\」'
    })
    const store = fakeStore({ backupDir: 'E:\\' })
    const r = await autoBackupFlow(store)

    expect(r.ok).toBe(false)
    expect(r.error).toBe('没有权限写入「E:\\」')
    expect(store.settings.lastBackupError).toBe('没有权限写入「E:\\」')
    expect(store.settings.lastBackupFailedAt).toBeTruthy()
    expect(store.dirty).toContain('settings')
    expect(backupStateOf(store.settings).failing).toBe(true)
  })

  it('失败但主进程没给原因：兜个"未知原因"，不能写进去一个空字符串', async () => {
    autoExportBackupArchiveNative.mockResolvedValue({ ok: false })
    const store = fakeStore({})
    const r = await autoBackupFlow(store)
    expect(r.error).toBe('未知原因')
    expect(backupStateOf(store.settings).error).toBe('未知原因')
  })

  it('用户取消不算失败，不写失败痕迹', async () => {
    autoExportBackupArchiveNative.mockResolvedValue({ ok: false, canceled: true })
    const store = fakeStore({})
    const r = await autoBackupFlow(store)
    expect(r.canceled).toBe(true)
    expect(store.settings.lastBackupFailedAt).toBeUndefined()
    expect(store.dirty).not.toContain('settings')
  })

  it('一次成功之后，之前的失败痕迹被清掉（且不再判为失败）', async () => {
    autoExportBackupArchiveNative.mockResolvedValue({ ok: true, path: 'D:/bak/x.json', dir: 'D:/bak' })
    const store = fakeStore({
      backupDir: 'D:/bak',
      lastBackupError: '磁盘空间不足，写不进「D:/bak」',
      lastBackupFailedAt: '2026-10-01T02:00:00.000Z'
    })
    await autoBackupFlow(store)

    expect(store.settings.lastBackupError).toBeUndefined()
    expect(store.settings.lastBackupFailedAt).toBeUndefined()
    expect(store.settings.lastBackupAt).toBeTruthy()
    expect(backupStateOf(store.settings).failing).toBe(false)
  })

  it('成功时同样记 lastBackupAt（首页「备份状态」读的就是它）', async () => {
    autoExportBackupArchiveNative.mockResolvedValue({ ok: true, path: 'D:/bak/x.json' })
    const store = fakeStore({})
    const r = await autoBackupFlow(store)
    expect(r.ok).toBe(true)
    expect(store.settings.lastBackupAt).toBeTruthy()
    expect(store.dirty).toContain('settings')
  })

  /**
   * IPC **抛异常**（不是返回 { ok:false }）也必须落成一条可读的失败记录。
   *
   * 这就是 A9 的真实成因：payload 里带着 Vue 的响应式代理，结构化克隆过不去，
   * `ipcRenderer.invoke` 直接 reject("An object could not be cloned.")。
   * 当时这里没有 try/catch，异常冒到 App.vue 那个空的 catch 里 ——
   * 于是"自动备份从第一天起就没成功过"，而界面上一切正常。
   */
  it('IPC 抛异常（克隆失败）时：就地收口成失败记录，不冒出去', async () => {
    autoExportBackupArchiveNative.mockRejectedValue(
      new Error('An object could not be cloned.')
    )
    const store = fakeStore({ backupDir: 'D:/bak' })
    const r = await autoBackupFlow(store)

    expect(r.ok).toBe(false)
    expect(r.error).toBe('数据无法传给后台进程（内部错误）')
    expect(store.settings.lastBackupError).toBe('数据无法传给后台进程（内部错误）')
    expect(backupStateOf(store.settings).failing).toBe(true)
  })

  it('IPC 抛的是别的异常时，原样把 message 记下来（不吞成"未知原因"）', async () => {
    autoExportBackupArchiveNative.mockRejectedValue(new Error('No handler registered for x'))
    const r = await autoBackupFlow(fakeStore({}))
    expect(r.error).toBe('No handler registered for x')
  })

  /**
   * 批次六 · 8b：**空库不写自动备份**。
   *
   * 这一条挡的是一个真实的数据丢失路径，而不是洁癖：
   * 自动备份会同时写 `最新备份.json`（"永远指向最新那一份"的固定入口）。
   * 库是空的时候写出去的那一份什么也恢复不了，**却会覆盖掉里面唯一的一份真数据**。
   * 而"库里是空的"恰恰是三种情况下必然出现的状态 —— 首次启动、userData 被清理、
   * IndexedDB 损坏读不出来。后两种正是「旧数据检测」要去救人的场景，
   * 那个文件就是它唯一能救的东西：也就是说，不挡这一下，
   * **自动备份会在用户最需要它的那一刻亲手毁掉备份**。
   *
   * 与之配套的另一半在 App.vue：skipped 不当失败报，也**不算备份成功**。
   */
  it('空库不写（否则会覆盖掉「最新备份.json」里唯一的那份真数据）', async () => {
    autoExportBackupArchiveNative.mockResolvedValue({ ok: true, path: 'D:/bak/最新备份.json' })
    const store = fakeStore({}, { students: [] })
    const r = await autoBackupFlow(store)

    expect(r).toMatchObject({ ok: false, skipped: true, reason: 'empty' })
    expect(autoExportBackupArchiveNative).not.toHaveBeenCalled()   // 一个字节都没写
    expect(store.settings.lastBackupAt).toBeUndefined()      // 也不算"备份过"
    expect(store.settings.lastBackupFailedAt).toBeUndefined() // 更不是"失败"
    expect(backupStateOf(store.settings).failing).toBe(false)
  })

  it('但"只看日志、AI 对话"不算有数据 —— 它们不是用户录进去的东西', async () => {
    autoExportBackupArchiveNative.mockResolvedValue({ ok: true, path: 'D:/bak/x.json' })
    const store = fakeStore({}, { students: [] })
    store.logs = [{ id: 'l1' }]
    store.conversations = [{ id: 'c1' }]
    store.drafts = [{ id: 'd1' }]
    expect((await autoBackupFlow(store)).skipped).toBe(true)
  })

  it('只要有一条真数据就照常备份（守卫不能宽到把正常备份也挡掉）', async () => {
    autoExportBackupArchiveNative.mockResolvedValue({ ok: true, path: 'D:/bak/x.json' })
    const store = fakeStore({}, { students: [] })
    store.talks = [{ id: 't1' }]
    const r = await autoBackupFlow(store)
    expect(r.ok).toBe(true)
    expect(autoExportBackupArchiveNative).toHaveBeenCalledTimes(1)
  })
})

describe('buildImportReport —— 锁定态旧备份的导入前提醒（G-1）', () => {
  const makeData = (overrides = {}) => {
    const data = {}
    for (const key of BACKUP_COLLECTIONS) data[key] = []
    data.students = [{ id: 's1' }]
    return { ...data, ...overrides }
  }

  it('有学生但敏感栏目全为 0 时，提醒可能来自锁定态备份', () => {
    const html = buildImportReport({ students: [] }, makeData())
    expect(html).toContain('锁定态')
    expect(html).toContain('建议先取消')
  })

  it('敏感栏目有记录时不出现这条提醒', () => {
    const html = buildImportReport({ students: [] }, makeData({ talks: [{ id: 't1' }] }))
    expect(html).not.toContain('锁定态')
  })
})

describe('buildImportReport —— S2-2 整体替换差异与恢复点提示', () => {
  const makeData = (overrides = {}) => {
    const data = {}
    for (const key of BACKUP_COLLECTIONS) data[key] = []
    data.students = [{ id: 's1' }]
    data.talks = [{ id: 't1' }]
    return { ...data, ...overrides }
  }

  it('hasRecovery=true 时说明已建恢复点可撤销，不再说「无法撤销」', () => {
    const html = buildImportReport(
      { students: [{ id: 'cur1' }], talks: [] },
      makeData(),
      { hasRecovery: true }
    )
    expect(html).toContain('恢复点')
    expect(html).toContain('整体撤销')
    expect(html).not.toContain('无法撤销')
  })

  it('hasRecovery=false 时提示自行备份', () => {
    const html = buildImportReport({ students: [], talks: [] }, makeData())
    expect(html).toContain('不会自动创建恢复点')
  })

  it('会列出当前库将被替换的记录量（学生数量）', () => {
    const html = buildImportReport(
      { students: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], talks: [] },
      makeData()
    )
    expect(html).toContain('整体替换')
    expect(html).toContain('学生')
  })
})
