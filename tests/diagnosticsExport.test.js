import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { DATA_STAT_ITEMS, dataStatsOf, storageStatusOf, buildDiagnosticsPayload } from '../src/renderer/src/utils/diagnosticsExport.js'

// appStore 的保存路径会碰 element-plus（node 环境没有 DOM）
vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  ElMessageBox: { confirm: vi.fn() }
}))

const { useAppStore } = await import('../src/renderer/src/stores/appStore.js')

/**
 * 诊断包 payload 的打包口径（批次四 · 4C）。
 *
 * 这里最要紧的一条：**payload 里不能出现授权码**。主进程那侧还有一道
 * 按 key 名的拦截，但那道网是为"有人手滑"准备的 —— 这个断言是前一道。
 */

const store = () => ({
  students: [{}, {}], tasks: [{}], talks: [], attendance: [], dorm: [], leave: [], pcontact: [],
  stay: [], discipline: [], warnhelp: [], scores: [], finance: [], honor: [], comp: [], party: [],
  org: [], meeting: [], focus: [], psych: [], safety: [], graduate: [], node: [],
  logs: [{ id: 'l1', action: '添加' }],
  settings: { userName: '王老师', logsRetentionDays: 180 },
  dbReady: true, dbError: '', saveError: '', storageDegraded: ''
})

describe('数据统计清单', () => {
  it('清单里每个集合名在 store 上都是真有的（写错一个键就是恒为 0 的一个假数字）', () => {
    const s = store()
    for (const [, key] of DATA_STAT_ITEMS) {
      expect(s, `store 上没有 ${key}`).toHaveProperty(key)
      expect(Array.isArray(s[key])).toBe(true)
    }
  })

  it('数得出来的就是真条数', () => {
    const stats = dataStatsOf(store())
    expect(stats['学生档案']).toBe(2)
    expect(stats['谈话记录']).toBe(0)
    expect(Object.keys(stats)).toHaveLength(DATA_STAT_ITEMS.length)
  })

  it('store 缺字段时给 0，不抛（导出不该因为一个栏目没加载而失败）', () => {
    expect(dataStatsOf({})['学生档案']).toBe(0)
    expect(dataStatsOf(undefined)['学生档案']).toBe(0)
  })
})

describe('存储状态摘要', () => {
  it('三种情况分别说清楚：没就绪 / 写入失败 / 降级', () => {
    expect(storageStatusOf(store())).toContain('已就绪')
    expect(storageStatusOf({ ...store(), dbReady: false, dbError: '打不开' })).toContain('失败（打不开）')
    expect(storageStatusOf({ ...store(), saveError: '磁盘满' })).toContain('磁盘满')
    expect(storageStatusOf({ ...store(), storageDegraded: '配额超限' })).toContain('配额超限')
  })
})

describe('payload', () => {
  it('把只有渲染层知道的那几样凑齐：版本 / 当前页 / 条数 / 报错 / 日志 / 设置', () => {
    const p = buildDiagnosticsPayload({ store: store(), routePath: '/settings', tierLabel: '标准版' })
    expect(p.version).toBeTruthy()
    expect(p.tierLabel).toBe('标准版')
    expect(p.rendererInfo.route).toBe('/settings')
    expect(p.rendererInfo.counts['学生档案']).toBe(2)
    expect(Array.isArray(p.rendererInfo.errors)).toBe(true)
    expect(p.logs).toHaveLength(1)
    expect(p.settings.userName).toBe('王老师')
  })

  it('日志送**原件**过去（脱敏在主进程做，渲染层不预先洗一遍）', () => {
    const p = buildDiagnosticsPayload({ store: store(), routePath: '/' })
    expect(p.logs[0]).toEqual({ id: 'l1', action: '添加' })
  })

  it('绝不带授权码 —— 允许进来的只有一个档位名和一个布尔值', () => {
    const p = buildDiagnosticsPayload({
      store: { ...store(), settings: { ...store().settings, licenseKey: 'SECRET-CODE' } },
      routePath: '/', tierLabel: '标准版', activated: true
    })
    expect(p.activated).toBe(true)
    expect(p).not.toHaveProperty('licenseInfo')
    // 设置是**整体**传过去的（主进程按 key 名拦），所以这里只能断言结构上没有多塞东西
    expect(Object.keys(p).sort()).toEqual(['activated', 'feedback', 'logs', 'modelInfo', 'rendererInfo', 'settings', 'tierLabel', 'version'])
  })

  it('store 什么都没加载出来时也能拼出一个 payload', () => {
    const p = buildDiagnosticsPayload({})
    expect(p.rendererInfo.counts['学生档案']).toBe(0)
    expect(p.logs).toEqual([])
    expect(p.feedback).toBe(null)
  })

  it('带 feedback 时原样带过去（主进程据此改名成「反馈包」）', () => {
    const p = buildDiagnosticsPayload({ store: store(), feedback: { text: '点保存没反应', screenshots: [] } })
    expect(p.feedback.text).toBe('点保存没反应')
  })
})

/**
 * 这一段盯的是**真 store**（reactive 代理），上面那几段用的都是普通对象。
 *
 * 差别的分量：上面那几段全绿的时候，界面上点一次导出失败一次 ——
 * 「导出失败：An object could not be cloned.」。IPC 用结构化克隆搬数据，
 * 而 Vue 的响应式代理不是可克隆类型，报错发生在 contextBridge 那一层，
 * 业务代码根本走不到。单测里没有 IPC，所以只有"用真 store 拼 payload，
 * 再拿 structuredClone 过一遍"才能把它挡住 —— 这一步与 IPC 的序列化要求
 * 是同一条规则。
 */
describe('payload 要过得了 IPC 的结构化克隆（真 store）', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} }
  })
  afterEach(() => { vi.restoreAllMocks() })

  const seedStore = () => {
    const s = useAppStore()
    s.logs = [{
      id: 'l1', module: '成绩管理', action: '编辑', target: '张伟', person: true,
      diff: [{ field: 'score', label: '成绩', old: 88, new: 92 }],
      undo: { full: { studentName: '张伟', idCard: '130102200001010011' } }
    }]
    // 嵌套数组也要一起验：设置里真有 customHolidays 这类嵌套结构
    s.settings = { userName: '王老师', logsRetentionDays: 180, customHolidays: [{ name: '国庆', date: '2026-10-01' }] }
    s.students = [{ id: 's1', name: '张伟' }]
    return s
  }

  it('拿真 store 拼出来的 payload 能被 structuredClone 搬走', () => {
    const s = seedStore()
    const p = buildDiagnosticsPayload({ store: s, routePath: '/settings', tierLabel: '标准版' })
    expect(() => structuredClone(p)).not.toThrow()
  })

  it('代理真的被剥掉了：克隆出来的是普通数组 / 普通对象，值一个不少', () => {
    const p = buildDiagnosticsPayload({ store: seedStore(), routePath: '/settings' })
    const back = structuredClone(p)
    expect(Array.isArray(back.logs)).toBe(true)
    expect(back.logs[0].target).toBe('张伟')
    expect(back.logs[0].diff[0]).toEqual({ field: 'score', label: '成绩', old: 88, new: 92 })
    expect(back.settings.customHolidays).toEqual([{ name: '国庆', date: '2026-10-01' }])
    // 嵌套的 `undo` 也一起送过去 —— 它是**主进程**脱敏时要丢掉的那份快照，
    // 渲染层不做取舍（谁是敏感字段只有一处说了算）
    expect(back.logs[0].undo.full.idCard).toBe('130102200001010011')
  })

  it('日志送的是原件，不是预先洗过的（洗的活儿归主进程）', () => {
    const p = buildDiagnosticsPayload({ store: seedStore(), routePath: '/' })
    expect(p.logs[0].target).toBe('张伟')       // 没被提前打码
    expect(p.logs[0].person).toBe(true)
  })
})
