import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * 更新前备份的**接线**（批次六 · 8a）。
 *
 * 落盘、命名、轮转、7 天清理都在 tests/preUpdateBackup.test.js 里单测过了；
 * 这里盯的是三件接错了不会报错、只会让承诺落空的事：
 *
 *   ① **顺序**：备份必须在安装**之前**完成（quitAndInstall 一调用进程就没了，
 *      之后再想补一份备份是没有机会的）；
 *   ② **失败就不装**：备份没成功时绝不能继续安装 —— 弹窗上写着"更新前会留一份备份"，
 *      在没有备份的情况下把程序换掉，那句话就是假的；
 *   ③ **回滚先自救**：回滚是整库替换，动手前要先把当前数据存一份出去；
 *      那一步没成功时要再问一次，而不是默默把当前数据换成旧的。
 *
 * ebridge / store / 导入链都被 mock 成受控的替身：真机上的文件与 IPC 行为由
 * .tmp-probe 的探针跑真的（真实 preload + 真实主进程 handler）。
 */

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  ElMessageBox: { confirm: vi.fn() }
}))

vi.mock('../src/renderer/src/utils/ebridge.js', () => ({
  isElectron: vi.fn(() => true),
  preUpdateWriteNative: vi.fn(),
  listPreUpdateNative: vi.fn(),
  readPreUpdateNative: vi.fn()
}))

vi.mock('../src/renderer/src/utils/backupFlow.js', () => ({
  buildImportReport: vi.fn(() => '<p>这份备份共 0 条记录</p>'),
  autoBackupFlow: vi.fn()
}))

vi.mock('../src/renderer/src/utils/updaterClient.js', () => ({
  installUpdate: vi.fn()
}))

vi.mock('../src/renderer/src/utils/backup.js', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    buildBackupPayload: vi.fn(() => ({ students: [{ id: 's1' }], settings: {} })),
    applyBackup: vi.fn()
  }
})

const { ElMessage, ElMessageBox } = await import('element-plus')
const {
  isElectron, preUpdateWriteNative, listPreUpdateNative, readPreUpdateNative
} = await import('../src/renderer/src/utils/ebridge.js')
const { autoBackupFlow } = await import('../src/renderer/src/utils/backupFlow.js')
const { installUpdate } = await import('../src/renderer/src/utils/updaterClient.js')
const { applyBackup } = await import('../src/renderer/src/utils/backup.js')
const {
  makePreUpdateBackup, installUpdateWithBackup, listPreUpdateBackups, rollbackFromPreUpdate
} = await import('../src/renderer/src/utils/preUpdateBackup.js')

/** 够用的假 store：只需要 saveNow（顺序断言要盯着它） */
function fakeStore() {
  return { settings: {}, students: [{ id: 's1' }], saveNow: vi.fn(async () => {}) }
}

beforeEach(() => {
  vi.clearAllMocks()
  isElectron.mockReturnValue(true)
  // 「落盘失败不拦着备份」那条用例会**故意**制造一次失败，它要走 console.warn 留痕；
  // 这里只是不让那句警告混进测试输出，断言照旧。
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('makePreUpdateBackup：先落盘，再写备份', () => {
  it('顺序是 saveNow → 写文件，payload 取自 store', async () => {
    const order = []
    const store = fakeStore()
    store.saveNow = vi.fn(async () => { order.push('save') })
    preUpdateWriteNative.mockImplementation(async () => { order.push('ipc'); return { ok: true, path: 'C:/ud/backups/x.bak' } })

    const r = await makePreUpdateBackup(store)

    expect(order).toEqual(['save', 'ipc'])
    expect(preUpdateWriteNative).toHaveBeenCalledWith({ students: [{ id: 's1' }], settings: {} })
    expect(r).toEqual({ ok: true, path: 'C:/ud/backups/x.bak', dir: undefined, name: undefined })
  })

  it('落盘失败不拦着备份（内存里那份比磁盘上的还新）', async () => {
    const store = fakeStore()
    store.saveNow = vi.fn(async () => { throw new Error('写不进去') })
    preUpdateWriteNative.mockResolvedValue({ ok: true, path: 'p' })

    const r = await makePreUpdateBackup(store)
    expect(r.ok).toBe(true)
    expect(preUpdateWriteNative).toHaveBeenCalled()
  })

  it('主进程写失败 → 原样带回原因（它决定这次更新装不装）', async () => {
    preUpdateWriteNative.mockResolvedValue({ ok: false, dir: 'C:/ud/backups', error: '磁盘空间不足，写不进「C:/ud/backups」' })
    const r = await makePreUpdateBackup(fakeStore())
    expect(r.ok).toBe(false)
    expect(r.error).toContain('磁盘空间不足')
  })

  it('浏览器模式如实说"没有这条通道"，而不是假装备份成功', async () => {
    isElectron.mockReturnValue(false)
    const r = await makePreUpdateBackup(fakeStore())
    expect(r.ok).toBe(false)
    expect(r.error).toContain('浏览器模式')
    expect(preUpdateWriteNative).not.toHaveBeenCalled()
  })
})

describe('installUpdateWithBackup：备份成功才安装', () => {
  it('备份成功 → 去安装，并把备份信息一起带回来', async () => {
    preUpdateWriteNative.mockResolvedValue({ ok: true, path: 'p', name: 'pre-update-1.0.0-20261005.bak' })
    installUpdate.mockResolvedValue({ ok: true })

    const r = await installUpdateWithBackup(fakeStore())
    expect(installUpdate).toHaveBeenCalledTimes(1)
    expect(r.ok).toBe(true)
    expect(r.backup.name).toBe('pre-update-1.0.0-20261005.bak')
  })

  it('备份失败 → **一次都不去安装**，并把原因说清楚', async () => {
    preUpdateWriteNative.mockResolvedValue({ ok: false, error: '没有权限写入「C:/ud/backups」' })

    const r = await installUpdateWithBackup(fakeStore())

    expect(installUpdate).not.toHaveBeenCalled()
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('backup-failed')
    expect(r.error).toContain('没有权限')
  })
})

describe('update:listPreUpdate 的接线', () => {
  it('成功时原样带回清单（含保留规则）', async () => {
    listPreUpdateNative.mockResolvedValue({ ok: true, dir: 'C:/ud/backups', items: [{ name: 'a' }], keepMax: 5, pruneAfterDays: 7 })
    const r = await listPreUpdateBackups()
    expect(r.ok).toBe(true)
    expect(r.items).toHaveLength(1)
    expect(r.keepMax).toBe(5)
  })

  it('IPC 抛异常 → 收敛成 ok:false，不让它变成一个未处理的拒绝', async () => {
    listPreUpdateNative.mockRejectedValue(new Error('通道没注册'))
    const r = await listPreUpdateBackups()
    expect(r.ok).toBe(false)
    expect(r.items).toEqual([])
    expect(r.error).toContain('通道没注册')
  })

  it('浏览器模式 → ok:false（列表为空是"还没更新过"，两件事不能混）', async () => {
    isElectron.mockReturnValue(false)
    const r = await listPreUpdateBackups()
    expect(r.ok).toBe(false)
    expect(r.error).toContain('浏览器模式')
  })
})

describe('rollbackFromPreUpdate：确认之后才动数据，动手之前先自救', () => {
  const NAME = 'pre-update-1.0.0-20261005.bak'
  const DATA = { students: [{ id: 's1' }], settings: {} }

  it('读不出来 → 什么都不做，也不弹确认框', async () => {
    readPreUpdateNative.mockResolvedValue({ ok: false, error: '文件已损坏' })
    const r = await rollbackFromPreUpdate(fakeStore(), NAME)
    expect(r.ok).toBe(false)
    expect(ElMessageBox.confirm).not.toHaveBeenCalled()
    expect(applyBackup).not.toHaveBeenCalled()
  })

  it('用户在预览那一屏点了取消 → 一个副作用都没有（安全备份也不做）', async () => {
    readPreUpdateNative.mockResolvedValue({ ok: true, data: DATA })
    ElMessageBox.confirm.mockRejectedValue(new Error('cancel'))

    const r = await rollbackFromPreUpdate(fakeStore(), NAME)

    expect(r).toEqual({ ok: false, canceled: true })
    expect(autoBackupFlow).not.toHaveBeenCalled()
    expect(applyBackup).not.toHaveBeenCalled()
  })

  it('安全备份失败 + 用户看到原因后仍要继续 → 才回滚', async () => {
    readPreUpdateNative.mockResolvedValue({ ok: true, data: DATA })
    autoBackupFlow.mockResolvedValue({ ok: false, error: '「E:\\」是只读的（比如只读的 U 盘或光盘）' })
    applyBackup.mockResolvedValue({ ok: true, stats: { students: 1 } })
    ElMessageBox.confirm.mockResolvedValue('confirm')

    const r = await rollbackFromPreUpdate(fakeStore(), NAME)

    expect(ElMessageBox.confirm).toHaveBeenCalledTimes(2)
    // 第二次那个框必须把"找不回来"说出来，并且带上真正的原因
    const [html, , opts] = ElMessageBox.confirm.mock.calls[1]
    expect(html).toContain('只读的 U 盘')
    expect(html).toContain('找不回来')
    expect(opts.confirmButtonText).toBe('仍要回滚')
    expect(applyBackup).toHaveBeenCalledWith(expect.anything(), DATA)
    expect(r.ok).toBe(true)
  })

  it('安全备份失败 + 用户在第二个框点了取消 → 不回滚', async () => {
    readPreUpdateNative.mockResolvedValue({ ok: true, data: DATA })
    autoBackupFlow.mockResolvedValue({ ok: false, error: '磁盘空间不足' })
    ElMessageBox.confirm
      .mockResolvedValueOnce('confirm')      // 预览这一屏
      .mockRejectedValueOnce(new Error('cancel')) // 安全备份失败那一屏

    const r = await rollbackFromPreUpdate(fakeStore(), NAME)
    expect(r.canceled).toBe(true)
    expect(applyBackup).not.toHaveBeenCalled()
  })

  it('一切正常 → 用文件里那份数据整体替换，并报出恢复的条数', async () => {
    readPreUpdateNative.mockResolvedValue({ ok: true, data: DATA })
    autoBackupFlow.mockResolvedValue({ ok: true, path: 'D:/bak/最新备份.json' })
    applyBackup.mockResolvedValue({ ok: true, stats: { students: 3 } })
    ElMessageBox.confirm.mockResolvedValue('confirm')

    const r = await rollbackFromPreUpdate(fakeStore(), NAME)

    expect(applyBackup).toHaveBeenCalledWith(expect.anything(), DATA)
    expect(r.ok).toBe(true)
    expect(r.safety).toBe('D:/bak/最新备份.json')
    expect(ElMessage.success).toHaveBeenCalledWith(expect.stringContaining('3 名学生'))
  })

  it('回滚本身失败（结构不合格）→ 如实报错，不报成功', async () => {
    readPreUpdateNative.mockResolvedValue({ ok: true, data: DATA })
    autoBackupFlow.mockResolvedValue({ ok: true })
    applyBackup.mockResolvedValue({ ok: false, error: '这份备份缺少必要的字段' })
    ElMessageBox.confirm.mockResolvedValue('confirm')

    const r = await rollbackFromPreUpdate(fakeStore(), NAME)

    expect(r.ok).toBe(false)
    expect(ElMessage.error).toHaveBeenCalledWith(expect.stringContaining('缺少必要的字段'))
  })
})
