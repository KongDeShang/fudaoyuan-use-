import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  buildMaterialRecord,
  buildMaterialSheet,
  detectHeaderRow,
  materialContentMatches,
  materialFingerprint,
  readMaterialFile
} from '../src/renderer/src/utils/materialImport.js'

const fileOf = (name, text) => ({ name, text: async () => text })
const bytesOf = (name, bytes) => ({
  name,
  arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
})

describe('上传材料原样导入', () => {
  it('CSV 保持原字段名、列顺序、重复列和原值，不做业务字段映射', async () => {
    const csv = '学号,形象成绩,备注,自定义列,,形象成绩\n2024001,95,优秀,abc,,良好\n'
    const parsed = await readMaterialFile(fileOf('材料.csv', csv))
    const view = buildMaterialSheet(parsed.sheets[0])

    expect(view.columns).toEqual(['学号', '形象成绩', '备注', '自定义列', '', '形象成绩'])
    expect(view.rows).toHaveLength(1)
    expect(view.rows[0].values).toEqual(['2024001', '95', '优秀', 'abc', '', '良好'])
    // 没有任何系统默认字段被补进来
    expect(JSON.stringify(view)).not.toContain('studentNo')
  })

  it('CSV 不 trim 表头与单元格中的原始空格', async () => {
    const parsed = await readMaterialFile(fileOf('空格.csv', '姓名 , 备注\n 张三 , 保持空格 \n'))
    const view = buildMaterialSheet(parsed.sheets[0])
    expect(view.columns).toEqual(['姓名 ', ' 备注'])
    expect(view.rows[0].values).toEqual([' 张三 ', ' 保持空格 '])
  })

  it('表头行可选；上方内容作为前言保留，不改写也不丢弃', () => {
    const matrix = [['某学院材料'], ['学号', '形象成绩'], ['2024001', 95]]
    const view = buildMaterialSheet({ matrix, lines: [1, 2, 3], headerRow: 1 })
    expect(view.columns).toEqual(['学号', '形象成绩'])
    expect(view.rows).toEqual([{ line: 3, values: ['2024001', 95] }])
    expect(view.preambleRows).toEqual([{ line: 1, values: ['某学院材料', ''] }])
  })

  it('表头自动检测不拿单格标题行当表头', () => {
    expect(detectHeaderRow([['材料名称'], ['学号', '成绩'], ['2024001', 90]])).toBe(1)
  })

  it('JSON 对象数组按首次出现的键并集保留，字段名不改', async () => {
    const parsed = await readMaterialFile(fileOf('材料.json', JSON.stringify([
      { 学号: '2024001', 形象成绩: 95 },
      { 学号: '2024002', 额外项目: '只在这行出现' }
    ])))
    const view = buildMaterialSheet(parsed.sheets[0])
    expect(view.columns).toEqual(['学号', '形象成绩', '额外项目'])
    expect(view.rows.map(r => r.values)).toEqual([
      ['2024001', 95, ''],
      ['2024002', '', '只在这行出现']
    ])
  })

  it('JSON 根对象不被拆成系统结构，按一行原样保存', async () => {
    const parsed = await readMaterialFile(fileOf('材料.json', JSON.stringify({ 名单: [{ 学号: '1' }], 说明: '原样' })))
    const view = buildMaterialSheet(parsed.sheets[0])
    expect(view.columns).toEqual(['名单', '说明'])
    expect(view.rows[0].values[1]).toBe('原样')
    expect(view.rows[0].values[0]).toEqual([{ 学号: '1' }])
  })

  it('Excel 读取全部非空工作表，而不是只取第一张', async () => {
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['学号', '形象成绩'], ['2024001', 95]]), '名单')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['项目', '分值'], ['志愿服务', 5]]), '加分项')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[]]), '空白')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const parsed = await readMaterialFile(bytesOf('材料.xlsx', new Uint8Array(buf)))

    expect(parsed.sheets.map(s => s.sheetName)).toEqual(['名单', '加分项'])
    expect(buildMaterialSheet(parsed.sheets[0]).columns).toEqual(['学号', '形象成绩'])
    expect(buildMaterialSheet(parsed.sheets[1]).columns).toEqual(['项目', '分值'])
  })

  it('只有表头的模板也保留字段，不被判成空文件', async () => {
    const parsed = await readMaterialFile(fileOf('模板.csv', '学号,形象成绩,备注\n'))
    const view = buildMaterialSheet(parsed.sheets[0])
    expect(view.columns).toEqual(['学号', '形象成绩', '备注'])
    expect(view.rows).toEqual([])
  })

  it('同一文件同一工作表同一内容判重；改表头或内容后不再判重', async () => {
    const parsed = await readMaterialFile(fileOf('材料.csv', '学号,形象成绩\n2024001,95\n'))
    const view = buildMaterialSheet(parsed.sheets[0])
    const a = buildMaterialRecord({ fileName: '材料.csv', fileType: 'csv', sheetName: '材料.csv', view })
    const b = buildMaterialRecord({ fileName: '材料.csv', fileType: 'csv', sheetName: '材料.csv', view })
    const c = buildMaterialRecord({ fileName: '材料.csv', fileType: 'csv', sheetName: '材料.csv', view: { ...view, columns: ['学号', '综测成绩'] } })

    expect(a.fingerprint).toBe(materialFingerprint(b))
    expect(materialContentMatches(a, b)).toBe(true)
    expect(materialContentMatches(a, c)).toBe(false)
    expect(materialFingerprint(a)).not.toBe(materialFingerprint(c))
  })
})
