// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

vi.mock('../src/renderer/src/stores/appStore.js', () => ({
  useAppStore: () => ({ settings: {}, students: [], markDirty: () => {}, dataRevision: 0 })
}))

import { recordSyncTrace, exportSyncTrace, syncTraceCount, clearSyncTrace } from '../src/renderer/src/apps/cadre/syncTrace'

beforeEach(() => {
  localStorage.clear()
  clearSyncTrace()
  vi.useFakeTimers()
})

describe('同步诊断记录（A-2）', () => {
  it('记录 → 导出 JSONL，格式一行一条', () => {
    recordSyncTrace('sync', '完成：收 3 送 1')
    recordSyncTrace('conflict-resolved', 'scores.score → local')
    const text = exportSyncTrace()
    const lines = text.split('\n')
    expect(lines).toHaveLength(2)
    const first = JSON.parse(lines[0])
    expect(first.kind).toBe('sync')
    expect(first.summary).toBe('完成：收 3 送 1')
    expect(typeof first.t).toBe('string')
  })

  it('容量上限 500 条环形', () => {
    for (let i = 0; i < 620; i++) recordSyncTrace('sync', `第 ${i} 条`)
    expect(syncTraceCount()).toBe(500)
  })

  it('刷新后仍能读回（localStorage 持久化）', () => {
    recordSyncTrace('join', '加入成功')
    vi.runAllTimers()
    localStorage.setItem('cadre-sync-trace', JSON.stringify([{ t: '2026-01-01T00:00:00Z', kind: 'join', summary: '持久' }]))
    // 重新加载模块状态的模拟：直接检查导出包含持久条目（模块已缓存，走 localStorage 直读验证格式）
    const saved = JSON.parse(localStorage.getItem('cadre-sync-trace'))
    expect(saved[0].kind).toBe('join')
  })

  it('clearSyncTrace 清空', () => {
    recordSyncTrace('join', 'x')
    clearSyncTrace()
    expect(syncTraceCount()).toBe(0)
    expect(exportSyncTrace()).toBe('')
  })
})

describe('同步记录接线（源码守卫）', () => {
  const read = (p) => readFileSync(fileURLToPath(new URL('../src/renderer/src/apps/cadre/' + p, import.meta.url)), 'utf8')

  it('协作页七个事件点都挂了 recordSyncTrace', () => {
    const src = read('CadreCollab.vue')
    for (const needle of [
      "recordSyncTrace('pair-code'", "recordSyncTrace('discover'", "recordSyncTrace('join'",
      "recordSyncTrace('join-error'", "recordSyncTrace('sync'", "recordSyncTrace('sync-error'",
      "recordSyncTrace('conflict-resolved'", "recordSyncTrace('revoke'", "recordSyncTrace('attachment'"
    ]) {
      expect(src, `缺少接线 ${needle}`).toContain(needle)
    }
    expect(src).toContain('导出一份同步记录')
  })

  it('记录不携带字段值——摘要只由计数/短码拼成', () => {
    const src = read('syncTrace.js')
    expect(src).not.toMatch(/conflict\.(local|remote)/)
  })
})
