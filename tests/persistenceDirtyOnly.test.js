import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPersistence } from '../src/renderer/src/stores/persistence/store.js'

/**
 * P4-1「flush 只序列化 dirty」的回归测试。
 *
 * 主库（IndexedDB）按集合写、只写脏集合这件事在 perCollectionIdb.test.js 里已锁；
 * 这里锁的是另一头：普通 flush 不该把整库 JSON.stringify 进降级副本 —— 降级副本
 * 只在 60s 节流窗口 / forceLs / 主库写失败时才重写，否则每次编辑都是整库序列化。
 */

const DATA_KEY = 'edu-workbench:data'

function fakeLocalStorage() {
  const mem = new Map()
  return {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
    clear: () => mem.clear()
  }
}

function fakeIndexedDB() {
  const keys = new Map()
  let meta = null
  const req = fn => {
    const r = {}
    setTimeout(() => { try { r.result = fn(); r.onsuccess?.() } catch (e) { r.error = e; r.onerror?.() } }, 0)
    return r
  }
  const db = {
    onclose: null,
    close() {},
    createObjectStore() {},
    transaction() {
      return {
        objectStore() {
          return {
            get(key) {
              return req(() => (key === '_meta' ? meta : keys.get(String(key).slice(4))))
            },
            put(value, key) {
              return req(() => {
                if (key === '_meta') meta = structuredClone(value)
                else keys.set(String(key).slice(4), structuredClone(value))
                return undefined
              })
            }
          }
        }
      }
    }
  }
  return {
    api: {
      open() {
        const r = { result: db }
        setTimeout(() => { r.onupgradeneeded?.(); r.onsuccess?.() }, 0)
        return r
      },
      deleteDatabase() {
        const r = {}
        setTimeout(() => { keys.clear(); meta = null; r.onsuccess?.() }, 0)
        return r
      }
    }
  }
}

beforeEach(() => {
  globalThis.localStorage = fakeLocalStorage()
  globalThis.indexedDB = fakeIndexedDB().api
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  delete globalThis.localStorage
  delete globalThis.indexedDB
})

describe('persistence.save：普通 flush 不整库序列化降级副本', () => {
  it('先 forceLs 落一份副本，随后普通 flush 不再重写它', async () => {
    const persistence = createPersistence({
      getSnapshot: () => ({
        students: [{ id: 's1', name: '甲' }],
        settings: { userName: '王老师' }
      }),
      setStorageDegraded: () => {}
    })

    await persistence.save(['students'], { forceLs: true })

    let lsWrites = 0
    const realSet = globalThis.localStorage.setItem
    globalThis.localStorage.setItem = (k, v) => {
      if (k === DATA_KEY) lsWrites++
      realSet(k, v)
    }

    await persistence.save(['settings'])
    expect(lsWrites).toBe(0)
  })

  it('forceLs 时一定要重写副本（关窗前 saveNow 用）', async () => {
    const persistence = createPersistence({
      getSnapshot: () => ({ settings: { userName: '王老师' } }),
      setStorageDegraded: () => {}
    })

    await persistence.save(['settings'], { forceLs: true })
    expect(globalThis.localStorage.getItem(DATA_KEY)).not.toBeNull()
  })
})
