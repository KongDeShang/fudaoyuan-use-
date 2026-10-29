import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { xlsxBufferToTable, xlsxCellValue } from '../src/renderer/src/utils/xlsxTable'

/** 造一份 xlsx buffer（表头 + 若干行）。 */
function makeBuffer(rows) {
  const ws = XLSX.utils.aoa_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'S1')
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
}

describe('xlsxBufferToTable（G-9 纯函数核）', () => {
  it('把第一个工作表摊平成 headers/rows/lines', () => {
    const table = xlsxBufferToTable(XLSX, makeBuffer([
      ['学号', '姓名'],
      ['2024001', '张三'],
      ['2024002', '李四']
    ]))
    expect(table.headers).toEqual(['学号', '姓名'])
    expect(table.rows).toEqual([
      ['2024001', '张三'],
      ['2024002', '李四']
    ])
    expect(table.lines).toEqual([2, 3])
  })

  it('日期单元格（序列号 + 日期格式）还原成 YYYY-MM-DD', () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['学号', '出生日期'],
      ['2024001', 38732]
    ])
    ws.B2.z = 'yyyy-mm-dd'
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'S1')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const table = xlsxBufferToTable(XLSX, buf)
    expect(table.rows[0][1]).toBe('2006-01-15')
  })

  it('少于两行（没有数据行）时给空表', () => {
    const table = xlsxBufferToTable(XLSX, makeBuffer([['学号', '姓名']]))
    expect(table).toEqual({ headers: [], rows: [], lines: [] })
  })
})

describe('xlsxCellValue', () => {
  it('Date 归一成 YYYY-MM-DD，其余原样返回', () => {
    expect(xlsxCellValue(new Date(2006, 0, 15))).toBe('2006-01-15')
    expect(xlsxCellValue(88)).toBe(88)
    expect(xlsxCellValue(null)).toBe('')
  })
})
