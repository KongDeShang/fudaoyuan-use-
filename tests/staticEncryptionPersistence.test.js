import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPersistence } from '../src/renderer/src/stores/persistence/store.js'
import { createStaticVault, STATIC_SENSITIVE_COLLECTIONS } from '../src/renderer/src/utils/staticCrypto.js'

/**
 * 静态加密的持久化层收口（ADR-013 第二批）。
 *
 * 只验"落盘密文 / 装载锁定 / 解锁还原 / 锁定态拒写"，不碰界面。
 * 默认 cryptoVault 为空对象时，所有新路径都是 no-op，老数据行为不变。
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
            get(key) { return req(() => (key === '_meta' ? meta : keys.get(String(key).slice(4)))) },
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

const SENSITIVE = STATIC_SENSITIVE_COLLECTIONS
let snapshot = {}

function makePersistence() {
  return createPersistence({
    getSnapshot: () => ({ ...snapshot }),
    setStorageDegraded: () => {}
  })
}

function freshSnapshot() {
  const out = { students: [{ id: 's1', name: '普通学生' }], settings: { userName: '王老师' }, cryptoVault: {} }
  for (const key of SENSITIVE) out[key] = []
  return out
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

describe('静态加密 · 持久化层收口', () => {
  it('开启后敏感集合落盘为密文，重载为锁定态，解锁还原明文', async () => {
    snapshot = freshSnapshot()
    snapshot.psych = [{ id: 'psy_1', studentName: '张伟', note: '抑郁倾向，需持续关注' }]
    const { vault, key } = await createStaticVault('a-strong-passphrase')
    snapshot.cryptoVault = vault

    const p = makePersistence()
    p.setEncryptionSession(vault, key)
    await p.save([...SENSITIVE, 'cryptoVault'], { forceLs: true })

    const raw = JSON.parse(globalThis.localStorage.getItem(DATA_KEY))
    expect(raw.psych).toMatchObject({ __eduEnc: 'edu-workbench-at-rest' })
    expect(JSON.stringify(raw.psych)).not.toContain('抑郁倾向')

    // 模拟重启：新实例、未解锁 → 锁定态，敏感集合不给明文
    const p2 = makePersistence()
    const locked = await p2.load()
    expect(locked.locked).toBe(true)
    expect(locked.psych).toEqual([])
    expect(p2.isStaticLocked()).toBe(true)

    const unlocked = await p2.unlockStaticEncryption('a-strong-passphrase')
    expect(unlocked.psych).toEqual(snapshot.psych)
    expect(p2.isStaticLocked()).toBe(false)
  })

  it('锁定态拒绝写敏感集合，口令错误解锁失败', async () => {
    snapshot = freshSnapshot()
    const { vault, key } = await createStaticVault('a-strong-passphrase')
    snapshot.cryptoVault = vault
    const p = makePersistence()
    p.setEncryptionSession(vault, key)
    await p.save([...SENSITIVE, 'cryptoVault'], { forceLs: true })

    const p2 = makePersistence()
    await p2.load()
    await expect(p2.save(['psych'], { forceLs: true })).rejects.toThrow(/锁定/)
    await expect(p2.unlockStaticEncryption('wrong-pass')).rejects.toThrow(/口令错误/)
  })

  it('关闭加密（清除会话）后敏感集合重新以明文落盘', async () => {
    snapshot = freshSnapshot()
    snapshot.talks = [{ id: 't1', studentName: '李娜', content: '谈话内容' }]
    const { vault, key } = await createStaticVault('a-strong-passphrase')
    snapshot.cryptoVault = vault
    const p = makePersistence()
    p.setEncryptionSession(vault, key)
    await p.save([...SENSITIVE, 'cryptoVault'], { forceLs: true })

    // 关闭：会话清除后，明文快照再落一次盘
    snapshot.cryptoVault = {}
    p.setEncryptionSession(null)
    await p.save([...SENSITIVE, 'cryptoVault'], { forceLs: true })
    const raw = JSON.parse(globalThis.localStorage.getItem(DATA_KEY))
    expect(Array.isArray(raw.talks)).toBe(true)
    expect(raw.talks).toEqual(snapshot.talks)
  })
})
