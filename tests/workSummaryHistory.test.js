import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { useAppStore, _testResetPersistenceState } from '../src/renderer/src/stores/appStore.js'

/**
 * 工作总结历史的落盘（审计 S1）。
 *
 * 这一条当初的写法是 `store.markDirty?.()` **不带键名**，于是：
 *   `canonicalPart(undefined)` → `undefined` 这个"集合名" → `saveToStorage` 发现
 *   快照里没有它、`unknown.push(part); continue` 跳过 —— 而 `_savedAt` 照常刷新，
 *   **调用方看到的是"保存成功"**。表现是重启后新存的总结消失；
 *   更糟的是删除：内存里删掉、磁盘上那份还在，下次启动又被读回来。
 *
 * 这一组同时钉两头：
 *   ① **机制**：真的调 `markDirty('workSummaries')` 会落盘，而无参那个写法确实
 *      什么都不写（把当年的故障现场复现出来，免得下一个人再以为"不带键也能存"）；
 *   ② **调用点**：组件里不许再出现无参 markDirty —— 全仓扫一遍，不只扫这一个文件。
 *
 * 落在 node 环境（没有 indexedDB）正好走"主库不可用 → 降级副本可写"那一支，
 * 于是 localStorage 里那份就是"磁盘上有什么"，读回来即可断言（同 saveCost.test.js）。
 */

const KEY = 'edu-workbench:data'
const here = fileURLToPath(new URL('.', import.meta.url))
const RENDERER_SRC = join(here, '..', 'src', 'renderer', 'src')

function fakeLocalStorage() {
  const mem = new Map()
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear()
  }
}

const settle = () => new Promise(r => setTimeout(r, 30))
const readSaved = () => JSON.parse(globalThis.localStorage.getItem(KEY) || '{}')

beforeEach(() => {
  setActivePinia(createPinia())
  _testResetPersistenceState()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  globalThis.localStorage = fakeLocalStorage()
})
afterEach(() => { vi.restoreAllMocks(); delete globalThis.localStorage })

describe('S1：工作总结历史的落盘机制', () => {
  it('带键名（正确写法）→ 真的写进磁盘', async () => {
    const store = useAppStore()
    store.workSummaries = [{ id: 'ws-1', title: '本月工作总结', blocks: [{ heading: '考勤', items: ['无异常'] }] }]

    store.markDirty('workSummaries')
    await settle()

    const saved = readSaved()
    expect(Array.isArray(saved.workSummaries), 'workSummaries 没落盘').toBe(true)
    expect(saved.workSummaries).toHaveLength(1)
    expect(saved.workSummaries[0].title).toBe('本月工作总结')
  })

  it('**不带键名（当年那个写法）→ 一个字节都不写**，而内存里已经改了', async () => {
    const store = useAppStore()
    store.workSummaries = [{ id: 'ws-1', title: '第一条' }]
    store.markDirty('workSummaries')
    await settle()
    expect(readSaved().workSummaries).toHaveLength(1)

    // 用户又存了一条：内存加上了，但标脏时漏了键名
    store.workSummaries = [...store.workSummaries, { id: 'ws-2', title: '第二条' }]
    store.markDirty()          // ← 这就是 S1 的写法（本文件存在的理由）
    await settle()

    expect(store.workSummaries, '内存里应该是两条').toHaveLength(2)
    // 磁盘上还是那一条 —— 这才是"保存成功"背后真实发生的事
    expect(readSaved().workSummaries, '磁盘上不该多出第二条').toHaveLength(1)
  })

  it('workSummaries 是快照里的合法集合（键名写错了 markDirty 也会被静默跳过）', () => {
    const store = useAppStore()
    const keys = Object.keys(store.getSnapshot())
    expect(keys).toContain('workSummaries')
    // 反例：一个拼错的键名同样会被 saveToStorage 静默跳过 —— 所以上面那条
    // "机制"用例之外，还得有下面那条"调用点"用例把组件钉住
    expect(keys).not.toContain('workSummary')
  })
})

describe('S1：调用点不许退回无参写法（全仓扫描）', () => {
  /** 递归收集渲染层与主进程的源码文件（跳过 node_modules） */
  function sourceFiles(dir, out = []) {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === '.vite') continue
      const full = join(dir, name)
      if (statSync(full).isDirectory()) sourceFiles(full, out)
      else if (/\.(js|vue|mjs)$/.test(name)) out.push(full)
    }
    return out
  }

  it('组件里调的是 markDirty(\'workSummaries\')，而不是裸的 markDirty()', () => {
    const src = readFileSync(join(RENDERER_SRC, 'components', 'work', 'WorkSummaryPanel.vue'), 'utf8')
    expect(src).toContain("markDirty?.('workSummaries')")
    // 两处（保存历史 / 删除历史）都要带上键名
    expect((src.match(/markDirty\?\.\('workSummaries'\)/g) || []).length).toBe(2)
  })

  it('全仓再无无参 markDirty()（它丢的不是一次写入，是整块数据）', () => {
    const bad = []
    for (const f of sourceFiles(join(here, '..', 'src'))) {
      const text = readFileSync(f, 'utf8')
      const re = /markDirty\s*\??\.?\s*\(\s*\)/g
      let m
      while ((m = re.exec(text)) !== null) {
        // 只报**代码**：注释里解释这个坑的那几行不该把测试弄红
        const lineStart = text.lastIndexOf('\n', m.index) + 1
        const line = text.slice(lineStart, text.indexOf('\n', m.index))
        if (/^\s*(\*|\/\/|\/\*)/.test(line)) continue
        bad.push(f.replace(here, '') + ':' + line.trim())
      }
    }
    expect(bad, '出现无参 markDirty()：' + bad.join(' / ')).toEqual([])
  })
})
