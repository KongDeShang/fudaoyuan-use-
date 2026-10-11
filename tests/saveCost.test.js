import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore } from '../src/renderer/src/stores/appStore.js'

/**
 * 单条编辑的落盘代价（评审 2.4）。
 *
 * 原先每次保存做两件"整库量级"的事：
 *   ① 把所有集合都 JSON 往返一遍（净化），而普通一次编辑只脏一个集合；
 *   ② 操作日志走"立即写入"，一次导入的十几条日志 = 十几次完整落盘。
 * 这一组用两个**可观测**的判据把它们钉住：取值陷阱（证明没被序列化）与落盘次数。
 *
 * node 环境没有 indexedDB，正好落在"主库不可用、降级副本可写"这一支 ——
 * 于是 localStorage 的 setItem 次数就是落盘次数，数得清。
 */

const KEY = 'edu-workbench:data'

function fakeLocalStorage() {
  const mem = new Map()
  const api = {
    writes: 0,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { if (k === KEY) api.writes += 1; mem.set(k, String(v)) },
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear()
  }
  return api
}

const settle = () => new Promise(r => setTimeout(r, 30))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks(); delete globalThis.localStorage })

describe('净化只作用于这次要写的集合', () => {
  it('写 settings 时，不脏的 students 根本不会被序列化', async () => {
    globalThis.localStorage = fakeLocalStorage()
    const store = useAppStore()

    // 取值陷阱：只要这条记录被 JSON.stringify 过，getter 就会 +1。
    let touched = 0
    const student = { id: 's1', name: '张伟' }
    Object.defineProperty(student, 'className', {
      enumerable: true,
      get () { touched += 1; return '计算机1班' }
    })
    store.students.push(student)
    store.settings = { userName: '王老师' }

    store.markDirty('settings')
    await settle()

    expect(touched).toBe(0)
    // 而这次该写的那一份确实落盘了（别把"没写"当成"没净化"）
    expect(JSON.parse(globalThis.localStorage.getItem(KEY)).settings.userName).toBe('王老师')
  })
})

describe('操作日志：同一次批量里只落盘一次', () => {
  it('连记 5 条日志 → 只写一次盘，且 5 条都在', async () => {
    const ls = fakeLocalStorage()
    globalThis.localStorage = ls
    const store = useAppStore()

    for (let i = 0; i < 5; i++) {
      store.addLog({ action: '导入学生', detail: '第 ' + (i + 1) + ' 条' })
    }
    await settle()

    // logs 移出 SAVE_SYNC_PARTS 之前，这里会是 5（每条日志各自完整落盘一次）
    expect(ls.writes).toBe(1)
    const saved = JSON.parse(globalThis.localStorage.getItem(KEY))
    expect(saved.logs).toHaveLength(5)
  })
})
