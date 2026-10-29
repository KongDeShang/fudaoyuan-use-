import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const h = vi.hoisted(() => ({ close: vi.fn() }))
vi.mock('element-plus', async (orig) => {
  const real = await orig()
  return { ...real, ElLoading: { service: vi.fn(() => ({ close: h.close })) } }
})

import { withBusy } from '../src/renderer/src/utils/busyFeedback'
import { ElLoading } from 'element-plus'

beforeEach(() => vi.clearAllMocks())

describe('withBusy（统一进行中反馈 · 批次 A）', () => {
  it('执行期间显示 loading，结束后关闭，结果透传', async () => {
    const fn = vi.fn(async () => 42)
    const p = withBusy(fn, { text: '正在生成 PDF…' })
    expect(ElLoading.service).toHaveBeenCalledWith(expect.objectContaining({ text: '正在生成 PDF…' }))
    await expect(p).resolves.toBe(42)
    expect(h.close).toHaveBeenCalled()
  })

  it('异常时也关闭 loading 并原样抛出（失败提示留给调用方）', async () => {
    const fn = vi.fn(async () => { throw new Error('boom') })
    await expect(withBusy(fn)).rejects.toThrow('boom')
    expect(h.close).toHaveBeenCalled()
  })
})

describe('withBusy 接线（源码守卫）', () => {
  const ROOT = path.resolve(__dirname, '..')
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

  it('Excel 解析与 PDF 导出都走统一反馈', () => {
    expect(read('src/renderer/src/components/import/ImportDialog.vue')).toContain("withBusy(() => readTable(file)")
    expect(read('src/renderer/src/views/Students.vue')).toMatch(/withBusy\(\s*\n?\s*\(\) => exportPrintPDF\(/)
  })

  it('交接包导出与诊断导出也走统一反馈（A-4）', () => {
    expect(read('src/renderer/src/apps/cadre/CadreExportCenter.vue')).toContain("await withBusy(async () => {")
    expect(read('src/renderer/src/apps/cadre/CadreExportCenter.vue')).toContain(":loading=\"exporting\"")
    expect(read('src/renderer/src/views/Settings.vue')).toContain("withBusy(() => exportDiagnostics(")
  })
})
