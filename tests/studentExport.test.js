import { describe, it, expect } from 'vitest'
import { safeFilename, buildStudentMarkdown, buildStudentJson } from '../src/renderer/src/utils/studentExport.js'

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

describe('演示模式：导出物必须打码（第 6 期）', () => {
  const student = { name: '张伟', studentNo: '20230101', phone: '13800000000', idCard: '130100200501011234', class: '计算机1班' }
  const profile = {
    basics: [{ label: '姓名', value: '张伟' }, { label: '学号', value: '20230101' }],
    // 形状按 studentExport 的真实契约来：basics/household/contact 是「{label,value} 对子」数组，
    // academics 有 summary/scores/zongce，records 是「域 → 数组」。写错形状会在导出里直接抛
    // （第一版把 academics 写成数组、records 写成数组，两次都被用例挡回来）。
    household: [], contact: [], counts: {},
    family: { count: '', members: [{ name: '张父', phone: '13900000000' }] },
    academics: { summary: { avg: 88, passRate: 100, gpa: 3.7, failingCount: 0 }, scores: [], zongce: [] },
    records: { talks: [{ date: '2026-01-01', topic: '谈话', content: '真实谈话内容' }] }
  }

  it('不开演示模式：一个字都不动（这是默认路径，不能有副作用）', () => {
    const md = buildStudentMarkdown(student, profile)
    expect(md).toContain('张伟')
    expect(md).not.toContain('（演示模式')
  })

  it('开了演示模式：Markdown 里姓名打码、内容类整段脱敏、末尾有说明', () => {
    const md = buildStudentMarkdown(student, profile, { demo: true })
    expect(md).not.toContain('张伟')
    expect(md).toContain('张*')
    expect(md).toContain('（演示模式')
  })

  it('开了演示模式：JSON 里每个敏感字段都打码，且**不改原对象**', () => {
    const before = JSON.stringify({ student, profile })
    const out = JSON.parse(buildStudentJson(student, profile, { demo: true }))
    expect(out.student.name).toBe('张*')
    expect(out.student.phone).not.toContain('13800000000')
    expect(out.student.idCard).not.toContain('130100200501011234')
    expect(out.student.class).toBe('计算机1班')          // 班级名演示时要看得见
    expect(out.family.members[0].name).toBe('张*')
    expect(out.records.talks[0].content).toBe('[已脱敏]')
    expect(JSON.stringify({ student, profile })).toBe(before)
  })
})