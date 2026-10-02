import { describe, it, expect } from 'vitest'
import { safeFilename } from '../src/renderer/src/utils/studentExport.js'

/**
 * 文件名清洗。
 *
 * 学生姓名是从花名册里来的自由文本，「导出档案」本该是个不会有意外的按钮。
 * 姓名里出现 / \ : * ? " < > | 或换行时，浏览器会拒绝下载或静默改成一个
 * 用户看不懂的名字 —— 这两种失败都不会报错，用户只会觉得"点了没反应"。
 */
describe('safeFilename', () => {
  it('普通中文姓名原样保留', () => {
    expect(safeFilename('张伟')).toBe('张伟')
    expect(safeFilename('欧阳娜娜')).toBe('欧阳娜娜')
  })

  it('替换掉 Windows 禁止的文件名字符', () => {
    expect(safeFilename('张/伟')).toBe('张_伟')
    expect(safeFilename('a\\b:c*d?e"f<g>h|i')).toBe('a_b_c_d_e_f_g_h_i')
  })

  it('换行与制表符不留在文件名里', () => {
    expect(safeFilename('张\n伟')).toBe('张_伟')
    expect(safeFilename('张\t伟')).toBe('张_伟')
  })

  it('空白折叠、首尾去干净', () => {
    expect(safeFilename('  张  伟  ')).toBe('张 伟')
  })

  it('去掉 Windows 不允许的结尾点和空格', () => {
    // "张三." 在 Windows 上会被系统悄悄改名，导出的人下次就找不到文件了
    expect(safeFilename('张三.')).toBe('张三')
    expect(safeFilename('张三 ')).toBe('张三')
  })

  it('空值兜底成 student，不返回空串', () => {
    expect(safeFilename('')).toBe('student')
    expect(safeFilename(null)).toBe('student')
    expect(safeFilename(undefined)).toBe('student')
    expect(safeFilename('   ')).toBe('student')
  })

  it('可以指定兜底名', () => {
    expect(safeFilename('', '2023001')).toBe('2023001')
  })
})
