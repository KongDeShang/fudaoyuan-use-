import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPersistence } from '../src/renderer/src/stores/persistence/store.js'
import { getPhoto } from '../src/renderer/src/utils/photoStore.js'

/**
 * P4-1 照片落盘防回写的接线测试：persistence.save 收到带内联照片的学生集合时，
 * 必须把照片搬进 wb:photos 桶、清空待持久化记录里的 photo 字段，base64 不再写回主库。
 */

const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='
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

/** 够用的假 IndexedDB：只实现 createPersistence 走到的那几个方法。 */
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

describe('persistence.save：学生照片落盘前剥进独立桶', () => {
  it('内联照片进桶，落盘的学生记录 photo 为空，不写回 base64', async () => {
    const persistence = createPersistence({
      getSnapshot: () => ({ students: [{ id: 's1', name: '甲', photo: PHOTO }] }),
      setStorageDegraded: () => {}
    })

    await persistence.save(['students'], { forceLs: true })

    const bucket = JSON.parse(globalThis.localStorage.getItem('wb:photos'))
    expect(bucket.s1).toBe(PHOTO)
    const stored = JSON.parse(globalThis.localStorage.getItem(DATA_KEY))
    expect(stored.students[0].photo).toBe('')
    expect(stored.students[0].name).toBe('甲')
    expect(stored._savedAt).toBeTypeOf('number')
  })

  it('localStorage 配额满但有 IndexedDB 时，照片进缓存、主记录照常剥离', async () => {
    const mem = new Map()
    globalThis.localStorage = {
      getItem: k => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => {
        if (k === 'wb:photos') {
          const e = new Error('quota exceeded')
          e.name = 'QuotaExceededError'
          throw e
        }
        mem.set(k, String(v))
      },
      removeItem: k => mem.delete(k),
      clear: () => mem.clear()
    }

    const persistence = createPersistence({
      getSnapshot: () => ({ students: [{ id: 's1', name: '甲', photo: PHOTO }] }),
      setStorageDegraded: () => {}
    })

    await persistence.save(['students'], { forceLs: true })

    const stored = JSON.parse(globalThis.localStorage.getItem(DATA_KEY))
    expect(stored.students[0].photo).toBe('')
    expect(getPhoto('s1')).toBe(PHOTO)
  })

  it('两条存储路都不通时 photo 留在主记录里，绝不静默丢照片', async () => {
    delete globalThis.indexedDB
    const mem = new Map()
    globalThis.localStorage = {
      getItem: k => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => {
        if (k === 'wb:photos') {
          const e = new Error('quota exceeded')
          e.name = 'QuotaExceededError'
          throw e
        }
        mem.set(k, String(v))
      },
      removeItem: k => mem.delete(k),
      clear: () => mem.clear()
    }

    const persistence = createPersistence({
      getSnapshot: () => ({ students: [{ id: 's1', name: '甲', photo: PHOTO }] }),
      setStorageDegraded: () => {}
    })

    await persistence.save(['students'], { forceLs: true })

    const stored = JSON.parse(globalThis.localStorage.getItem(DATA_KEY))
    expect(stored.students[0].photo).toBe(PHOTO)
  })
})
