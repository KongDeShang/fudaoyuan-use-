import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * 旧数据检测与恢复的**接线**（批次六 · 8b）。
 *
 * 扫描与 token 的门槛在主进程那侧单测过了（tests/recoverScan.test.js）；
 * 这里盯的是渲染层这一侧的三个判断 —— 接错了都不会报错，只会让这个功能
 * 要么在最需要它的时候不出声，要么在不该出声的时候打扰人：
 *
 *   ① **库里有数据就整个不扫**（连 IPC 都不发）：用户在用着的时候，
 *      突然弹一个"要不要用这份覆盖"的框是最糟的打扰；
 *   ② **忽略是按文件记的**，且文件内容变了要重新问 —— 只按文件名的"忽略"
 *      会把"同一份文件后来又写进了新数据"这件事永远盖掉；
 *   ③ **恢复前读到的是此刻磁盘上的那一份**，不是扫描时的快照；
 *      并且走的必须是「导入数据」那条链（applyBackup），不另写一套恢复逻辑。
 */

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  ElMessageBox: { confirm: vi.fn() }
}))

vi.mock('../src/renderer/src/utils/ebridge.js', () => ({
  isElectron: vi.fn(() => true),
  scanRecoverableNative: vi.fn(),
  readRecoverableNative: vi.fn()
}))

vi.mock('../src/renderer/src/utils/backupFlow.js', () => ({
  buildImportReport: vi.fn(() => '<p>这份备份共 12 条记录</p>')
}))

vi.mock('../src/renderer/src/utils/backup.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, applyBackup: vi.fn() }
})

const { ElMessage, ElMessageBox } = await import('element-plus')
const { isElectron, scanRecoverableNative, readRecoverableNative } =
  await import('../src/renderer/src/utils/ebridge.js')
const { buildImportReport } = await import('../src/renderer/src/utils/backupFlow.js')
const { applyBackup } = await import('../src/renderer/src/utils/backup.js')
const {
  scanForRecovery, restoreFromRecovery, candidateKey, readDismissed,
  dismissCandidate, clearDismissed, kindLabel, summarizeText
} = await import('../src/renderer/src/utils/recoveryFlow.js')

const DISMISS_KEY = 'edu-workbench:data:recovery-dismissed'

/** 极简 localStorage：测试环境是 node，没有 DOM */
function memoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    _map: map
  }
}

/** 一个"库里什么都没有"的 store 替身（getSnapshot 只返回集合） */
function emptyStore(extra = {}) {
  return {
    dbReady: true,
    dbError: '',
    getSnapshot: () => ({ students: [], talks: [], logs: [{ id: 'l1' }], settings: {} }),
    ...extra
  }
}

function candidate(over = {}) {
  return {
    token: 'r1',
    kind: 'latest',
    name: '最新备份.json',
    dir: 'C:\\ud\\backups',
    bytes: 1024,
    mtimeMs: 1_700_000_000_000,
    ok: true,
    error: '',
    summary: { arrays: 2, rows: 12, top: [{ key: 'students', n: 10 }, { key: 'talks', n: 2 }] },
    ...over
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  globalThis.localStorage = memoryStorage()
  isElectron.mockReturnValue(true)
  scanRecoverableNative.mockResolvedValue({ ok: true, dirs: ['C:\\ud\\backups'], items: [candidate()], total: 1 })
  readRecoverableNative.mockResolvedValue({ ok: true, name: '最新备份.json', data: { students: [{ id: 's1' }] } })
  ElMessageBox.confirm.mockResolvedValue('confirm')
  applyBackup.mockResolvedValue({ ok: true, stats: { students: 10 }, migration: { steps: [] } })
})

describe('什么时候出声：库里有数据就一次扫描都不发', () => {
  it('空库 + 有候选 → 报出候选', async () => {
    const r = await scanForRecovery(emptyStore())
    expect(r.ok).toBe(true)
    expect(r.items).toHaveLength(1)
    expect(r.total).toBe(1)
    expect(scanRecoverableNative).toHaveBeenCalledTimes(1)
  })

  it('库里有数据 → 不扫（连"这台机器上有哪些备份文件"都不去读）', async () => {
    const store = emptyStore({ getSnapshot: () => ({ students: [{ id: 's1' }], logs: [] }) })
    const r = await scanForRecovery(store)
    expect(r).toMatchObject({ ok: false, reason: 'has-data', items: [] })
    expect(scanRecoverableNative).not.toHaveBeenCalled()
  })

  it('只看日志与 AI 对话不算"有数据"（那是使用痕迹，不是用户录的东西）', async () => {
    const store = emptyStore({
      getSnapshot: () => ({ students: [], conversations: [{ id: 'c1' }], drafts: [{ id: 'd1' }], logs: [{ id: 'l1' }] })
    })
    expect((await scanForRecovery(store)).ok).toBe(true)
  })

  it('数据库没就绪 / 有 dbError → 不出声（那是另一个问题，界面顶上有红条在说）', async () => {
    expect(await scanForRecovery({ dbReady: false, getSnapshot: () => ({}) }))
      .toMatchObject({ ok: false, reason: 'not-ready' })
    expect(await scanForRecovery(emptyStore({ dbError: '打不开' })))
      .toMatchObject({ ok: false, reason: 'not-ready' })
    expect(scanRecoverableNative).not.toHaveBeenCalled()
  })

  it('浏览器模式 / 扫描本身失败 → 不出声也不抛', async () => {
    isElectron.mockReturnValue(false)
    expect(await scanForRecovery(emptyStore())).toMatchObject({ ok: false, reason: 'browser' })
    isElectron.mockReturnValue(true)
    scanRecoverableNative.mockResolvedValue({ ok: false, error: '没权限' })
    expect(await scanForRecovery(emptyStore())).toMatchObject({ ok: false, error: '没权限' })
  })
})

describe('忽略：按文件记，文件内容变了要重新问', () => {
  it('忽略过的那一份不再列出来，但要如实报出"被你忽略了 N 份"', async () => {
    scanRecoverableNative.mockResolvedValue({
      ok: true, dirs: [], items: [candidate({ token: 'r1' }), candidate({ token: 'r2', name: '辅导员工作平台-自动备份-2026-10-01-09-30.json' })], total: 2
    })
    dismissCandidate(candidate({ token: 'r1' }))

    const r = await scanForRecovery(emptyStore())
    expect(r.items.map(i => i.token)).toEqual(['r2'])
    expect(r.hidden).toBe(1)
  })

  it('**同一份文件后来又被写过**（大小/时间变了）→ 重新出现在列表里', async () => {
    // 第一次备份与第二次备份写的是同一个文件名，但内容不同
    const first = candidate({ bytes: 1024, mtimeMs: 1_700_000_000_000 })
    dismissCandidate(first)
    scanRecoverableNative.mockResolvedValue({
      ok: true, dirs: [], items: [candidate({ bytes: 2048, mtimeMs: 1_700_000_999_000 })], total: 1
    })
    const r = await scanForRecovery(emptyStore())
    expect(r.items).toHaveLength(1)
    expect(r.hidden).toBe(0)
  })

  it('candidateKey 认的正是"哪一份文件 + 哪一版内容"', () => {
    expect(candidateKey(candidate())).toBe(candidateKey(candidate()))
    expect(candidateKey(candidate())).not.toBe(candidateKey(candidate({ bytes: 2 })))
    expect(candidateKey(candidate())).not.toBe(candidateKey(candidate({ mtimeMs: 1 })))
    expect(candidateKey(candidate())).not.toBe(candidateKey(candidate({ dir: 'D:\\bak' })))
    expect(candidateKey(null)).toBe('||||0')   // 五个字段、四个分隔符，缺项一律空串
  })

  it('忽略清单写不进去时如实返回 false（不能默默吞掉，否则用户会觉得按钮坏了）', () => {
    globalThis.localStorage = {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError') },
      removeItem: () => {}
    }
    expect(dismissCandidate(candidate())).toBe(false)
  })

  it('清单读坏了当空的（那只是个"别再问了"的记录，不该影响启动）', () => {
    globalThis.localStorage.setItem(DISMISS_KEY, '{ 不是 JSON')
    expect(readDismissed()).toEqual({})
  })

  it('clearDismissed 之后全部重新出现', async () => {
    dismissCandidate(candidate())
    expect((await scanForRecovery(emptyStore())).hidden).toBe(1)
    clearDismissed()
    expect((await scanForRecovery(emptyStore())).hidden).toBe(0)
  })
})

describe('恢复：读此刻磁盘上的那份，走导入那条链', () => {
  it('按 token 重新读、确认、applyBackup 落盘 —— 顺序与导入完全一致', async () => {
    const store = emptyStore()
    const r = await restoreFromRecovery(store, candidate())

    expect(readRecoverableNative).toHaveBeenCalledWith('r1')
    expect(buildImportReport).toHaveBeenCalledWith(store, { students: [{ id: 's1' }] }, { action: '恢复' })
    // 确认框在 applyBackup **之前**：用户没点确定就一个字节都不能动
    expect(ElMessageBox.confirm.mock.invocationCallOrder[0])
      .toBeLessThan(applyBackup.mock.invocationCallOrder[0])
    expect(applyBackup).toHaveBeenCalledTimes(1)
    expect(r.ok).toBe(true)
    expect(ElMessage.success).toHaveBeenCalled()
  })

  it('用户取消 → 不动数据，也不报错', async () => {
    ElMessageBox.confirm.mockRejectedValue(new Error('cancel'))
    const r = await restoreFromRecovery(emptyStore(), candidate())
    expect(r).toMatchObject({ ok: false, canceled: true })
    expect(applyBackup).not.toHaveBeenCalled()
    expect(ElMessage.error).not.toHaveBeenCalled()
  })

  it('读不出来（文件被删/坏了）→ 说清是哪一份、为什么，不进入确认框', async () => {
    readRecoverableNative.mockResolvedValue({ ok: false, error: '这个文件不是有效的 JSON' })
    const r = await restoreFromRecovery(emptyStore(), candidate())
    expect(r.ok).toBe(false)
    expect(ElMessage.error).toHaveBeenCalledWith(expect.stringContaining('最新备份.json'))
    expect(ElMessage.error).toHaveBeenCalledWith(expect.stringContaining('不是有效的 JSON'))
    expect(ElMessageBox.confirm).not.toHaveBeenCalled()
    expect(applyBackup).not.toHaveBeenCalled()
  })

  it('applyBackup 失败 → 如实报错，不说"已恢复"', async () => {
    applyBackup.mockResolvedValue({ ok: false, error: '备份文件内容不是有效的对象' })
    const r = await restoreFromRecovery(emptyStore(), candidate())
    expect(r.ok).toBe(false)
    expect(ElMessage.error).toHaveBeenCalledWith(expect.stringContaining('恢复失败'))
    expect(ElMessage.success).not.toHaveBeenCalled()
  })

  it('旧备份被升级过就说一声（不然用户不知道那些空白列是怎么好的）', async () => {
    applyBackup.mockResolvedValue({
      ok: true, stats: { students: 3 }, migration: { steps: ['v1→v2'], fromVersion: 1 }
    })
    await restoreFromRecovery(emptyStore(), candidate())
    expect(ElMessage.success).toHaveBeenCalledWith(expect.stringContaining('v1'))
  })
})

describe('给界面用的两句话', () => {
  it('每一类文件都有中文名，认不出来的不显示 undefined', () => {
    expect(kindLabel('latest')).toBe('最新备份')
    expect(kindLabel('rotated')).toContain('自动备份')
    expect(kindLabel('pre-update')).toBe('更新前备份')
    expect(kindLabel('whatever')).toBe('备份文件')
  })

  it('概况里用**中文栏目名**（labelOf），并且"空的"要说得出来', () => {
    expect(summarizeText(candidate())).toBe('共 12 条记录：学生档案 10 条、谈话记录 2 条')
    expect(summarizeText(candidate({ summary: { arrays: 1, rows: 0, top: [] } })))
      .toBe('这一份里没有任何记录')
    expect(summarizeText(candidate({ ok: false }))).toBe('')
  })

  it('栏目录不全时补一句"还有 N 条在其他栏目"，不假装只有这几栏', () => {
    const text = summarizeText(candidate({ summary: { arrays: 5, rows: 20, top: [{ key: 'students', n: 5 }] } }))
    expect(text).toContain('学生档案 5 条')
    expect(text).toContain('还有 15 条')
  })
})
