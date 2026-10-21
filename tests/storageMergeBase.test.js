import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
// 这些用例里的库都是"当前版本"，跟着 SCHEMA_VERSION 走 —— 写死数字的话，
// 每次升版本它们都会悄悄变成"旧库"，于是多跑一次迁移，测的就不是合并底稿了。
import { SCHEMA_VERSION } from '../src/renderer/src/utils/backup.js'

/**
 * 落盘时的**合并底稿**怎么挑（批次五 · 7c 的探针把它揪出来的）。
 *
 * `saveToStorage` 是按字段合并的：它读一份既有数据当底稿，只把这次标脏的集合
 * 盖上去。所以"底稿挑错"的后果不是这次改动没存住，而是**其它集合被底稿里的旧值
 * 替换掉** —— 而且不报错、不提示，用户下次开机才发现少了一半。
 *
 * 挑错有两条路，这里各锁一条：
 *
 *   ① 主库为空（被清空 / 被浏览器逐出），而 localStorage 副本里还躺着数据。
 *      loadFromStorage 明确支持这种库（`!fromIdb` 时就用副本），保存这一侧却
 *      拿 `{}` 当底稿 —— 于是启动后**第一次部分写入**就把副本换成"只剩这次
 *      标脏的那几个集合"。探针里就是这么复现的：迁移失败提示恰好在场、
 *      自动备份完成时只标脏了 `settings`，一次写入把整库写成 `{settings}`，
 *      学生档案清零，全程没有任何报错。
 *
 *   ② 主库不是空、但比副本旧（上一次写入只落进了副本）。底稿用主库，
 *      这次没标脏的集合就被写回旧值 —— 也就是"数据回退到某个更早的时间点"
 *      这个 loadFromStorage 已经修过一次的病，在保存这一侧还留着。
 *
 * node 环境没有 indexedDB，所以这里自己搭一个够用的假件：只实现 appStore
 * 真正调到的那几个方法（open / transaction / get / put），并且**延迟一拍**再回调
 * —— appStore 是 `open()` 返回之后才挂 onsuccess 的，同步回调会一个都收不到。
 */

const KEY = 'edu-workbench:data'

/** 等两次防抖 flush 彻底跑完（markDirty 对非同步集合用 setTimeout(flushNow, 0)） */
const settle = () => new Promise(r => setTimeout(r, 150))

function fakeLocalStorage(initial = null) {
  const mem = new Map()
  if (initial != null) mem.set(KEY, JSON.stringify(initial))
  return {
    getCalls: 0,
    getItem(k) { this.getCalls++; return mem.has(k) ? mem.get(k) : null },
    setItem(k, v) { mem.set(k, String(v)) },
    removeItem(k) { mem.delete(k) },
    clear() { mem.clear() },
    /** 现在躺在副本里的那份数据 */
    get blob() { const raw = mem.get(KEY); return raw ? JSON.parse(raw) : null }
  }
}

/**
 * 够用的假 IndexedDB。
 * @param {object} [opts]
 * @param {*}      [opts.blob]     库里已有的那条记录（undefined = 库里没有数据）
 * @param {boolean}[opts.failPut]  让写入失败（模拟主库配额满 / 连接失效）
 * @param {number} [opts.getDelay] 读取回调延迟多少毫秒。用来把"读取"这一拍拉长，
 *   好让用例在**写入途中**插进别的动作（恢复出厂就是这类动作：它的危险窗口
 *   正是"已经进了 saveToStorage、还卡在 await idbLoad 里"那一段）。真机上
 *   这一段是几十到几百毫秒。
 */
function fakeIndexedDB({ blob, failPut = false, getDelay = 0 } = {}) {
  // 进出都**深拷贝**：真的 IndexedDB 走结构化克隆，取出来的和存进去的不是同一个
  // 对象。图省事直接返回同一个引用，appStore 对它的原地改动就会"看起来写成功了"，
  // 连 `put` 失败都验不出来 —— 这个假件的第一版就是这么把一条用例放过的。
  const copy = (v) => (v === undefined ? undefined : structuredClone(v))
  const state = { legacy: copy(blob), keys: new Map(), meta: null, puts: [], failPut }
  // 测试读 state.blob 时，v2 的按集合 key 也要能拼回整库
  Object.defineProperty(state, 'blob', {
    get() {
      if (state.meta) {
        const out = {}
        for (const [part, value] of state.keys) out[part] = copy(value)
        out._savedAt = state.meta.savedAt
        return out
      }
      return state.legacy
    },
    set(v) {
      state.legacy = copy(v)
      state.meta = null
      state.keys.clear()
    }
  })
  const db = {
    onclose: null,
    close() { if (this.onclose) this.onclose() },
    createObjectStore() {},
    transaction() {
      const tx = { oncomplete: null, onerror: null, objectStore() {
        return {
          get(key) {
            const req = {}
            setTimeout(() => {
              let v
              if (key === '_meta') v = state.meta
              else if (String(key).startsWith('col:')) v = state.keys.get(String(key).slice(4))
              else v = state.legacy
              req.result = copy(v)
              req.onsuccess?.()
            }, getDelay)
            return req
          },
          put(value, key) {
            const req = {}
            setTimeout(() => {
              if (state.failPut) { req.error = new Error('主库写不进去'); req.onerror?.(); return }
              if (key === '_meta') state.meta = copy(value)
              else if (String(key).startsWith('col:')) state.keys.set(String(key).slice(4), copy(value))
              else state.legacy = copy(value)
              state.puts.push(copy(value))
              req.onsuccess?.()
              setTimeout(() => tx.oncomplete?.(), 0)
            }, 0)
            return req
          }
        }
      } }
      return tx
    }
  }
  let upgradeFired = false
  return {
    state,
    api: {
      open() {
        const req = { result: db, error: null }
        setTimeout(() => {
          if (!upgradeFired) { upgradeFired = true; req.onupgradeneeded?.() }
          req.onsuccess?.()
        }, 0)
        return req
      },
      deleteDatabase() {
        const req = {}
        setTimeout(() => { state.blob = undefined; req.onsuccess?.() }, 0)
        return req
      }
    }
  }
}

/**
 * 每个用例都要一份**全新的模块状态**：idbOpen 会把连接缓存在模块作用域里，
 * `_newestKnownAt` / `pendingParts` / `_saveLock` 也在那儿。不重置模块就等于
 * 让上一个用例的库和锁漏进下一个。
 */
async function freshStore() {
  vi.resetModules()
  const mod = await import('../src/renderer/src/stores/appStore.js')
  setActivePinia(createPinia())
  return mod.useAppStore()
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  delete globalThis.localStorage
  delete globalThis.indexedDB
})

describe('合并底稿：主库为空时不能拿空对象当底稿', () => {
  it('只标脏 settings 的一次写入，不会把副本里的其它集合抹掉', async () => {
    const ls = fakeLocalStorage({
      students: [{ id: 's1', name: '张三' }],
      compAwards: [{ id: 'a1', title: '挑战杯' }],
      settings: { userName: '王老师' },
      _savedAt: 111
    })
    globalThis.localStorage = ls
    const idb = fakeIndexedDB({ blob: undefined })   // 主库被清空 / 被逐出
    globalThis.indexedDB = idb.api

    const store = await freshStore()
    store.settings = { userName: '王老师', lastBackupAt: '2026-10-05T00:00:00.000Z' }
    store.markDirty('settings')
    await settle()

    expect(store.saveError).toBe('')
    // 副本没有被"只剩 settings"
    expect(ls.blob.students).toHaveLength(1)
    expect(ls.blob.compAwards).toHaveLength(1)
    expect(ls.blob.settings.lastBackupAt).toBe('2026-10-05T00:00:00.000Z')
    // 主库这一趟也把整份写进去了，两条路一致
    expect(idb.state.blob.students).toHaveLength(1)
    expect(idb.state.blob.settings.lastBackupAt).toBe('2026-10-05T00:00:00.000Z')
  })

  it('副本里的键名原样留着（迁移还没跑，不代表这里可以顺手改名）', async () => {
    const ls = fakeLocalStorage({
      compAwards: [{ id: 'a1' }],
      settings: { schemaVersion: 99 },
      _savedAt: 111
    })
    globalThis.localStorage = ls
    globalThis.indexedDB = fakeIndexedDB({ blob: undefined }).api

    const store = await freshStore()
    store.settings = { schemaVersion: 99, userName: '王老师' }
    store.markDirty('settings')
    await settle()

    // 迁移失败（v99 太新）时用的就是这条路：结构不能被动，一个字都不能改
    expect(Array.isArray(ls.blob.compAwards)).toBe(true)
    expect(ls.blob.comp_awards).toBeUndefined()
  })
})

describe('迁移回写：库内容以迁移结果为准', () => {
  it('升级函数删掉的旧键不会作为残影留在库里', async () => {
    // v1 的库：根上是驼峰键。迁移把它改名成 comp_awards —— **改名意味着旧的
    // 那个键要消失**。可是"把 parts 合并进旧 blob"这条写路径只做加法：
    // compAwards 不属于任何一个 part，合并永远删不掉它，库里于是同时躺着
    // 一份新键和一份没迁完的残影。所以迁移回写必须拿迁移结果当底稿。
    const legacy = {
      students: [{ id: 's1', name: '张三' }],
      compAwards: [{ id: 'a1', title: '挑战杯' }],
      settings: { userName: '王老师' },
      _savedAt: 111
    }
    const idb = fakeIndexedDB({ blob: legacy })
    globalThis.indexedDB = idb.api
    const ls = fakeLocalStorage(legacy)
    globalThis.localStorage = ls

    const store = await freshStore()
    await store.initStore()

    expect(store.compAwards).toHaveLength(1)         // 数据搬过去了
    expect(store.settings.schemaVersion).toBe(SCHEMA_VERSION)  // 版本号盖上了（v1 → 当前）
    expect(store.migrationError).toBe('')

    // 两份副本都要是"迁移结果"，而不是"旧库 + 新键"
    expect(idb.state.blob.comp_awards).toHaveLength(1)
    expect(idb.state.blob.compAwards).toBeUndefined()
    expect(idb.state.blob.students).toHaveLength(1)
    expect(ls.blob.comp_awards).toHaveLength(1)
    expect(ls.blob.compAwards).toBeUndefined()
  })
})

describe('合并底稿：主库落后于副本时以副本为准', () => {
  it('装载时用了副本，之后没标脏的集合不会被主库的旧值写回去', async () => {
    // 主库那份更旧：上一次写入只落进了副本（主库写失败过），两边的 talks 不一样
    const idb = fakeIndexedDB({
      blob: { students: [], talks: [], settings: { userName: '王老师', schemaVersion: SCHEMA_VERSION }, _savedAt: 111 }
    })
    globalThis.indexedDB = idb.api
    const ls = fakeLocalStorage({
      students: [{ id: 's1', name: '张三' }],
      talks: [{ id: 't1' }],
      settings: { userName: '王老师', schemaVersion: SCHEMA_VERSION },
      _savedAt: 222
    })
    globalThis.localStorage = ls

    const store = await freshStore()
    await store.initStore()
    // 前提：装载确实用了副本（新版本在 loadFromStorage 里已经挑对了）
    expect(store.talks).toHaveLength(1)
    expect(store.students).toHaveLength(1)

    store.markDirty('tasks')
    await settle()
    // 这次只标脏了 tasks，但 talks / students 是副本里才有的，不能被主库的旧值顶掉
    expect(ls.blob.talks).toHaveLength(1)
    expect(ls.blob.students).toHaveLength(1)
  })

  it('主库是最新的那份时不去读副本（每次落盘都 parse 4MB 是白付的代价）', async () => {
    globalThis.indexedDB = fakeIndexedDB({
      blob: { students: [{ id: 's1' }], settings: { userName: '王老师', schemaVersion: SCHEMA_VERSION }, _savedAt: 222 }
    }).api
    const ls = fakeLocalStorage({ students: [], settings: { userName: '王老师', schemaVersion: SCHEMA_VERSION }, _savedAt: 111 })
    globalThis.localStorage = ls

    const store = await freshStore()
    await store.initStore()
    const before = ls.getCalls

    store.markDirty('tasks')
    await settle()

    expect(ls.blob.students).toHaveLength(1)   // 主库那份最新，仍然是它当底稿
    expect(ls.getCalls).toBe(before)
  })

  it('只有副本写成功的那一次改动，会在下一次保存时补进主库（不静默回退）', async () => {
    const idb = fakeIndexedDB({
      blob: { talks: [], settings: { userName: '王老师', schemaVersion: SCHEMA_VERSION }, _savedAt: 111 }
    })
    globalThis.indexedDB = idb.api
    const ls = fakeLocalStorage({ talks: [], settings: { userName: '王老师', schemaVersion: SCHEMA_VERSION }, _savedAt: 111 })
    globalThis.localStorage = ls

    const store = await freshStore()
    await store.initStore()

    // 第一次：主库写不进去，只有副本落到盘上
    idb.state.failPut = true
    store.settings = { userName: '王老师', schemaVersion: SCHEMA_VERSION, lastBackupAt: '刚刚' }
    store.markDirty('settings')
    await settle()
    expect(ls.blob.settings.lastBackupAt).toBe('刚刚')
    expect(idb.state.blob.settings.lastBackupAt).toBeUndefined()

    // 第二次：主库恢复了。这次只标脏 talks，但底稿必须是**副本**那份，
    // 否则刚刚才存下的 lastBackupAt 会被主库的旧值顶掉 = 数据回退。
    idb.state.failPut = false
    store.talks = [{ id: 't1' }]
    store.markDirty('talks')
    await settle()

    expect(idb.state.blob.talks).toHaveLength(1)
    expect(idb.state.blob.settings.lastBackupAt).toBe('刚刚')
    expect(store.saveError).toBe('')
  })
})

describe('恢复出厂的写入代际：卡在读取途中的保存在删除之后必须放弃', () => {
  /**
   * `destroyStorage` 第 0 步自增 `_generation`，注释里把它称作"删不掉数据的
   * 真正关键"—— 它能拦住的只有**还没进 saveToStorage** 的写入。可是一个已经
   * 进去、正卡在 `await idbLoad()` 里的写入，代际检查在函数开头就跑过了：
   * 等它拿到那份读取结果（那时库里已经空了），顺手把内存里这份数据写回去，
   * 恢复出厂就"做了但没生效"，而且**没有任何报错** —— 重启后数据全回来了。
   *
   * 这里把读取这一拍拉长到 150ms（真机上这段是几十到几百毫秒），在窗口中间
   * 调 destroyStorage，然后等那个被延迟的回调彻底跑完，看有没有人偷偷写盘。
   */
  it('在途写入不会把刚删掉的数据写回主库或副本', async () => {
    const seedData = {
      students: [{ id: 's1', name: '张三' }],
      settings: { userName: '王老师', schemaVersion: SCHEMA_VERSION },
      _savedAt: 111
    }
    const ls = fakeLocalStorage(seedData)
    globalThis.localStorage = ls
    const idb = fakeIndexedDB({ blob: seedData, getDelay: 150 })
    globalThis.indexedDB = idb.api

    const store = await freshStore()
    store.settings = { userName: '王老师', schemaVersion: SCHEMA_VERSION, lastBackupAt: '刚刚' }
    // settings 属于 SAVE_SYNC_PARTS：markDirty 会**同步**冲进 saveToStorage，
    // 停在 `await idbLoad()` 上 —— 这就是那条"在途写入"，不需要等定时器
    store.markDirty('settings')

    // 必须放一拍再恢复出厂 —— 否则这个用例什么都没验到：
    // `saveToStorage` 的 `run` 挂在 `_saveLock.then(...)` 上，是一次微任务，
    // 而 `destroyStorage` 的 `_generation++` 是**同步**的。紧接着调用的话，
    // `run` 开跑时代际早就变了，撞的是函数开头那次检查（那一次本来就在）。
    // 要探的是"已经进了 saveToStorage、卡在 await idbLoad 里"那条路。
    await new Promise(r => setTimeout(r, 0))

    await store.destroyStorage({ clearAll: true })

    // 等那份被延迟的读取回调跑完（连同它后面本该发生的写入）
    await new Promise(r => setTimeout(r, 400))

    expect(idb.state.blob, '主库被重建了').toBeUndefined()
    expect(ls.blob, '降级副本被写回了').toBeNull()
  })
})
