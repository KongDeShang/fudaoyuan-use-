import { describe, it, expect } from 'vitest'
import { rosterRowsFor } from '../src/renderer/src/utils/sheetDownload.js'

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
