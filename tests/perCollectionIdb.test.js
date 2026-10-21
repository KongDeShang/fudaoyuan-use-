import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

/**
 * T3-C4：按集合 IDB。
 * - 旧 blob 仍可读（双读/回滚）；
 * - 第一次从旧库升级写全量；之后只写脏集合；
 * - v2 缺块时回落到旧 blob。
 */
function fakeIdb(legacy, { failPut = false } = {}) {
  const state = { legacy, keys: new Map(), meta: null, puts: [], failPut }
  const req = (fn) => {
    const r = {}
    setTimeout(() => { try { r.result = fn(); r.onsuccess?.() } catch (e) { r.error = e; r.onerror?.() } }, 0)
    return r
  }
  const db = {
    onclose: null,
    close() { if (this.onclose) this.onclose() },
    createObjectStore() {},
    transaction() {
      return {
        objectStore() {
          return {
            get(key) {
              return req(() => {
                if (key === '_meta') return state.meta
                if (String(key).startsWith('col:')) return state.keys.get(String(key).slice(4))
                return state.legacy
              })
            },
            put(value, key) {
              return req(() => {
                if (state.failPut) throw new Error('quota exceeded')
                if (key === '_meta') state.meta = structuredClone(value)
                else if (String(key).startsWith('col:')) state.keys.set(String(key).slice(4), structuredClone(value))
                else state.legacy = structuredClone(value)
                state.puts.push({ key, value: structuredClone(value) })
                return undefined
              })
            },
            delete(key) {
              return req(() => {
                if (key === '_meta') state.meta = null
                else if (String(key).startsWith('col:')) state.keys.delete(String(key).slice(4))
                return undefined
              })
            }
          }
        }
      }
    }
  }
  return {
    state,
    api: {
      open() {
        const r = { result: db }
        setTimeout(() => { r.onupgradeneeded?.(); r.onsuccess?.() }, 0)
        return r
      },
      deleteDatabase() {
        const r = {}
        setTimeout(() => { state.legacy = undefined; state.keys.clear(); state.meta = null; r.onsuccess?.() }, 0)
        return r
      }
    }
  }
}

async function freshIdb() {
  vi.resetModules()
  return import('../src/renderer/src/stores/persistence/idb.js')
}

beforeEach(() => { vi.restoreAllMocks() })
afterEach(() => { delete globalThis.indexedDB })

describe('T3-C4 按集合 IndexedDB', () => {
  it('旧 blob 仍可读：没有 v2 meta 时走 blob', async () => {
    const legacy = { students: [{ id: 's1', name: '张三' }], _savedAt: 11 }
    globalThis.indexedDB = fakeIdb(legacy).api
    const idb = await freshIdb()
    await expect(idb.idbLoad()).resolves.toEqual(legacy)
    idb.idbClose()
  })

  it('第一次升级写全量，之后只写脏集合，旧 blob 不覆盖', async () => {
    const fake = fakeIdb({ students: [{ id: 's1', name: '张三' }], _savedAt: 1 })
    globalThis.indexedDB = fake.api
    const idb = await freshIdb()
    const data = {
      students: [{ id: 's1', name: '张三' }],
      settings: { userName: '王老师' },
      talks: [],
      _savedAt: 100
    }
    await idb.idbSave(data, ['settings'])
    expect(fake.state.meta.version).toBe(2)
    expect([...fake.state.keys.keys()].sort()).toEqual(['settings', 'students', 'talks'])
    expect(fake.state.legacy.students).toHaveLength(1) // 回滚版还在

    const putsAfterFirst = fake.state.puts.length
    const data2 = { ...data, settings: { userName: '李老师' }, talks: [{ id: 't1' }], _savedAt: 200 }
    await idb.idbSave(data2, ['talks'])
    expect(fake.state.puts.length - putsAfterFirst).toBe(2) // talks + meta；没重写 students/settings
    expect(fake.state.keys.get('talks')).toHaveLength(1)
    expect(fake.state.keys.get('settings').userName).toBe('王老师')
    expect(fake.state.legacy.students).toHaveLength(1)

    const loaded = await idb.idbLoad()
    expect(loaded.students).toHaveLength(1)
    expect(loaded.talks).toHaveLength(1)
    expect(loaded.settings.userName).toBe('王老师')
    expect(loaded._savedAt).toBe(200)
    idb.idbClose()
  })

  it('v2 缺块时回落到旧 blob（可回滚）', async () => {
    const legacy = { students: [{ id: 's1', name: '旧库' }], _savedAt: 1 }
    const fake = fakeIdb(legacy)
    globalThis.indexedDB = fake.api
    const idb = await freshIdb()
    await idb.idbSave({ students: [{ id: 's1', name: '新库' }], settings: {}, _savedAt: 2 }, ['students', 'settings'])
    fake.state.keys.delete('settings')
    await expect(idb.idbLoad()).resolves.toEqual(legacy)
    idb.idbClose()
  })

  it('T3-C4 回滚：删掉 v2 key 后回到旧 blob', async () => {
    const legacy = { students: [{ id: 's1', name: '旧库' }], _savedAt: 1 }
    const fake = fakeIdb(legacy)
    globalThis.indexedDB = fake.api
    const idb = await freshIdb()
    await idb.idbSave({ students: [{ id: 's1', name: '新库' }], settings: {}, _savedAt: 2 }, ['students', 'settings'])
    await expect(idb.idbStorageInfo()).resolves.toMatchObject({ version: 2, hasLegacy: true })
    await expect(idb.idbRollbackToBlob()).resolves.toBe(true)
    expect(fake.state.meta).toBeNull()
    expect(fake.state.keys.size).toBe(0)
    await expect(idb.idbLoad()).resolves.toEqual(legacy)
    idb.idbClose()
  })

  it('T3-C5 大样本：第二次只写脏集合（10000 条）', async () => {
    const fake = fakeIdb(undefined)
    globalThis.indexedDB = fake.api
    const idb = await freshIdb()
    const scores = Array.from({ length: 10000 }, (_, i) => ({ id: 'sc' + i, score: i }))
    const data = { students: [{ id: 's1', name: '张三' }], scores, _savedAt: 1 }
    await idb.idbSave(data, ['students', 'scores'])
    const before = fake.state.puts.length
    const data2 = { ...data, scores: scores.map((s, i) => i === 0 ? { ...s, score: 999 } : s), _savedAt: 2 }
    await idb.idbSave(data2, ['scores'])
    expect(fake.state.puts.length - before).toBe(2) // scores + meta
    expect(fake.state.keys.get('scores')[0].score).toBe(999)
    expect(fake.state.keys.get('students')).toHaveLength(1)
    idb.idbClose()
  })

  it('T3-C5 故障注入：写入失败不破坏旧库，回读仍是上一版', async () => {
    const fake = fakeIdb(undefined)
    globalThis.indexedDB = fake.api
    const idb = await freshIdb()
    const base = { students: [{ id: 's1', name: '张三' }], settings: { a: 1 }, _savedAt: 1 }
    await idb.idbSave(base, ['students', 'settings'])
    const metaBefore = structuredClone(fake.state.meta)
    fake.state.failPut = true
    await expect(idb.idbSave({ ...base, settings: { a: 2 }, _savedAt: 2 }, ['settings'])).rejects.toThrow()
    expect(fake.state.meta).toEqual(metaBefore)
    const loaded = await idb.idbLoad()
    expect(loaded.settings.a).toBe(1)
    idb.idbClose()
  })
})
