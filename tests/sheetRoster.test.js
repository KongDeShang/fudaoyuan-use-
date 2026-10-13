import { describe, it, expect } from 'vitest'
import { rosterRowsFor } from '../src/renderer/src/utils/sheetDownload.js'
import { csvEscape } from '../src/renderer/src/utils/exportSheets.js'
import { buildExport, getSheet } from '../src/renderer/src/utils/dataSheets.js'

/**
 * 审计 U8：CSV 的公式注入。
 *
 * Excel / WPS 会把以 `=` `+` `-` `@`（去空白之后）开头的单元格**当公式执行** ——
 * 导出的备注里出现 `=cmd|'/c calc'!A0` 之类，受害的是打开这份表的同事。
 * 本机录入的数据影响面小，但"导出给别人打开"正是导出的用途。
 */
describe('CSV 公式注入防护（审计 U8）', () => {
  it('四种危险开头都前置单引号并加引号', () => {
    for (const bad of ['=1+1', '+1', '-1', '@SUM(A1)', ' =1+1']) {
      const out = csvEscape(bad)
      expect(out.startsWith('"\''), `${bad} 没有被标成文本：${out}`).toBe(true)
      expect(out.endsWith('"')).toBe(true)
    }
  })

  it('正常内容不受影响（不无谓加引号）', () => {
    expect(csvEscape('张伟')).toBe('张伟')
    expect(csvEscape('')).toBe('')
    expect(csvEscape(null)).toBe('')
    // 含逗号/引号/换行的照旧走原来的加引号规则
    expect(csvEscape('a,b')).toBe('"a,b"')
    expect(csvEscape('他说"好"')).toBe('"他说""好"""')
  })

  it('数字不受影响', () => {
    expect(csvEscape(3.5)).toBe('3.5')
    expect(csvEscape(0)).toBe('0')
  })

  it('导出的整张表里也真的走了这一层（不是只有那个纯函数在防）', () => {
    const sheet = getSheet('psych')
    expect(sheet, '心理摸排表不存在？这个用例的锚点失效了').toBeTruthy()
    const fields = sheet.export || []
    expect(fields.length).toBeGreaterThan(0)
    const key = fields[0].key
    const csv = buildExport(sheet, [{ [key]: "=cmd|'/c calc'!A0" }])
    expect(csv).toContain('"\'=cmd')
    // 表头行不受影响
    expect(csv.split('\n')[0]).toContain(fields[0].label)
  })
})

/**
 * 名单批量导出（第 6 期 · 演示模式）。
 *
 * 名单是要**发下去、贴出去、打印**的东西 —— 演示模式下它和导出档案是同一类出口，
 * 必须走同一份打码。这里只钉纯逻辑那一半：哪些行、打没打码。
 */

const ROWS = [
  { name: '张伟', studentNo: '20230101', class: '计算机1班', phone: '13800000000' },
  { name: '李四', studentNo: '20230102', class: '计算机1班', phone: '13900000000' }
]

describe('rosterRowsFor', () => {
  it('没开演示模式：一行都不动（默认路径不能有副作用）', () => {
    expect(rosterRowsFor(ROWS, {})).toEqual(ROWS)
    expect(rosterRowsFor(ROWS, { demoMode: false })).toEqual(ROWS)
  })

  it('开了演示模式：姓名与学号打码，**班级留着**（演示要看得出是哪个班）', () => {
    const out = rosterRowsFor(ROWS, { demoMode: true })
    expect(out[0].name).toBe('张*')
    expect(out[0].studentNo).toBe('20****01')
    expect(out[0].class).toBe('计算机1班')
    expect(out[0].phone).toBe('138****0000')
  })

  it('不改原数组（界面上那份名单不能被改）', () => {
    const before = JSON.stringify(ROWS)
    rosterRowsFor(ROWS, { demoMode: true })
    expect(JSON.stringify(ROWS)).toBe(before)
  })

  it('空值 / 非数组输入都不抛', () => {
    expect(rosterRowsFor(null, { demoMode: true })).toEqual([])
    expect(rosterRowsFor(undefined, {})).toEqual([])
  })
})
