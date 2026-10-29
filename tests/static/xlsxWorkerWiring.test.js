import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

/**
 * G-9 · Excel 解析 Worker 的接线守卫。
 *
 * Worker 本身在单测里起不来（node/jsdom 没有真实 Worker），所以这里守源码：
 *   · readTable 对 xlsx/xls 先走 Worker、失败回退主线程 parseExcelTable；
 *   · Worker 与主线程 fallback 共用同一份 xlsxBufferToTable 纯函数。
 */
describe('Excel 解析 Worker 接线（源码守卫）', () => {
  it('readTable 对 xlsx/xls 优先走 Worker，并保留主线程 fallback', () => {
    const importer = read('src/renderer/src/utils/importer.js')
    expect(importer).toContain("parseExcelTableInWorker(buffer)")
    expect(importer).toContain('parseExcelTable(buffer)')
  })

  it('Worker 与主线程 fallback 共用 xlsxBufferToTable', () => {
    const worker = read('src/renderer/src/workers/xlsxParse.worker.js')
    expect(worker).toContain('import { xlsxBufferToTable }')
    expect(worker).toContain('xlsxBufferToTable(xlsxModule, buffer)')
    const table = read('src/renderer/src/utils/xlsxTable.js')
    expect(table).toContain('export function xlsxBufferToTable')
  })
})
