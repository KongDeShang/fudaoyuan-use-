import { describe, it, expect, vi, afterEach } from 'vitest'
import { generateDemoData, DEMO_COLLECTION_PARTITION } from '../src/renderer/src/utils/demo.js'
import { BACKUP_COLLECTIONS, BACKUP_OBJECTS } from '../src/renderer/src/utils/backup.js'

/**
 * 「生成示例数据」的替换语义。
 *
 * 首页那个按钮的确认框写的是"将清空现有数据"，所以这个函数的契约是**整体替换**，
 * 不是合并：凡是它不生成的集合都必须清空。以前它只清了自己会赋值的那 26 项，
 * 剩下的原样留着 —— 其中 `alumni` 会污染 `studentByName`（先查在读再查往届），
 * 于是考勤/成绩/宿舍/档案抽屉按姓名找学生时会命中上一批的残留数据。
 */
describe('generateDemoData —— 生成前先清干净', () => {
  afterEach(() => vi.restoreAllMocks())

  const JUNK = (key) => [{ id: `junk_${key}`, studentName: '旧数据', name: '旧数据' }]

  /** 一个"每个集合都塞了旧数据"的 store —— 真实用户点这个按钮前就是这个样子 */
  function makeJunkStore() {
    const store = { markDirty: vi.fn() }
    for (const k of BACKUP_COLLECTIONS) store[k] = JUNK(k)
    for (const k of BACKUP_OBJECTS) store[k] = { junkFromPreviousRun: true }
    return store
  }

  // 生成时的自检会往控制台打警告（示例数据本来就是造出来的），别把测试输出弄脏
  const generate = (store, options) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    return generateDemoData(store, options)
  }

  it('生成过的集合里不留旧数据', () => {
    const store = makeJunkStore()
    generate(store, { studentCount: 40 })
    for (const k of DEMO_COLLECTION_PARTITION.generatedCollections) {
      expect(store[k].some(r => r.id === `junk_${k}`), `${k} 里还有旧数据`).toBe(false)
    }
    expect(store.settings.junkFromPreviousRun).toBe(true) // settings 是合并，见下
  })

  it('没生成过的集合一并清空（这是本次修的 G9）', () => {
    const store = makeJunkStore()
    generate(store, { studentCount: 40 })
    for (const k of DEMO_COLLECTION_PARTITION.clearedCollections) {
      expect(store[k], `${k} 没被清空`).toEqual([])
    }
    for (const k of DEMO_COLLECTION_PARTITION.clearedObjects) {
      expect(store[k], `${k} 没被清空`).toEqual({})
    }
  })

  it('清空过的集合也要标脏，否则那份"空"不会落盘', () => {
    const store = makeJunkStore()
    generate(store, { studentCount: 40 })
    for (const k of [
      ...DEMO_COLLECTION_PARTITION.clearedCollections,
      ...DEMO_COLLECTION_PARTITION.clearedObjects
    ]) {
      expect(store.markDirty, `${k} 没标脏`).toHaveBeenCalledWith(k)
    }
  })

  it('旧往届生不再污染 studentByName', () => {
    const store = makeJunkStore()
    store.alumni = [{ id: 'old_a1', name: '张三', class: '老班级' }]
    generate(store, { studentCount: 40 })
    // 生成的示例学生里可能有同名的人，但绝不能是那条残留的往届记录
    const hit = store.alumni.find(a => a.id === 'old_a1')
    expect(hit).toBeUndefined()
    expect(store.alumni).toEqual([])
  })

  it('settings 是合并而不是重置 —— 主题/隐私开关是用户偏好，不该被示例数据清掉', () => {
    const store = makeJunkStore()
    store.settings = { theme: 'dark', privacyMode: true }
    generate(store, { studentCount: 40 })
    expect(store.settings.theme).toBe('dark')
    expect(store.settings.privacyMode).toBe(true)
    expect(store.settings.grade).toBe('2024级') // 同时写入了演示用到的字段
  })
})

describe('生成清单的完整性（防止以后新增集合又被漏掉）', () => {
  const { generatedCollections, clearedCollections, generatedObjects, clearedObjects } =
    DEMO_COLLECTION_PARTITION

  it('数组型集合恰好被划分完：生成 + 清空 = backup.js 的全部集合', () => {
    expect([...generatedCollections, ...clearedCollections].sort())
      .toEqual([...BACKUP_COLLECTIONS].sort())
  })

  it('对象型字段同理', () => {
    expect([...generatedObjects, ...clearedObjects].sort())
      .toEqual([...BACKUP_OBJECTS].sort())
  })

  it('两张表不重叠', () => {
    const all = [...generatedCollections, ...clearedCollections]
    expect(new Set(all).size).toBe(all.length)
    const objs = [...generatedObjects, ...clearedObjects]
    expect(new Set(objs).size).toBe(objs.length)
  })
})
