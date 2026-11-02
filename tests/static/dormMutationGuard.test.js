import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * P0-3：宿舍嵌套记录（卫生检查/安全记录/校外住宿档案）必须走 mutation 层。
 * 钉住三件事：不直接改 room.xxx、不直接 markDirty('dorm')、四处写入都过 writeDormPatch。
 */
const src = readFileSync(fileURLToPath(new URL('../../src/renderer/src/views/Dorm.vue', import.meta.url)), 'utf8')

describe('宿舍写入收口（P0-3）', () => {
  it('不再对 room.cleans/safety/ext 直接 push/splice/赋值', () => {
    expect(src).not.toMatch(/room\.cleans\.push/)
    expect(src).not.toMatch(/room\.safety\.(push|splice)/)
    expect(src).not.toMatch(/room\.ext\[[^\]]+\]\s*=/)
  })

  it('不再调用 markDirty(\'dorm\') 绕过 mutation', () => {
    expect(src).not.toMatch(/store\.markDirty\('dorm'\)/)
  })

  it('四处写入都经 writeDormPatch → mutations.updateRecord', () => {
    expect(src).toContain('function writeDormPatch')
    expect(src).toContain("service.updateRecord({")
    expect(src).toContain("writeDormPatch(room, { cleans: nextCleans, date }, 'dorm:卫生检查')")
    expect(src).toContain("writeDormPatch(room, { ext: nextExt }, 'dorm:校外住宿档案')")
    expect(src).toContain("writeDormPatch(room, { safety: nextSafety }, 'dorm:安全记录')")
    expect(src).toContain("writeDormPatch(room, { safety: nextSafety }, 'dorm:删除安全记录')")
  })

  it('删除安全记录的确认文案改为「可撤销」（不再说撤不回）', () => {
    expect(src).toContain('删除后可在操作日志中撤销')
    expect(src).not.toContain('删除后无法恢复')
  })
})
