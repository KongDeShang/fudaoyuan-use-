import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * A-2 同步诊断记录的接线守卫（从 tests/syncTrace.test.js 迁来，遵守 T1-A2：
 * 读源码的守卫统一放 tests/static）。
 */
const read = (p) => readFileSync(fileURLToPath(new URL('../../src/renderer/src/apps/cadre/' + p, import.meta.url)), 'utf8')

describe('同步记录接线（源码守卫）', () => {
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
