import { describe, it, expect } from 'vitest'
import {
  DATA_SHEETS, sheetAliases, buildTemplate, buildExport
} from '../src/renderer/src/utils/dataSheets.js'
import { parseCsvTable, mapTable } from '../src/renderer/src/utils/importer.js'
import { mergeRows } from '../src/renderer/src/utils/importRows.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 批次 C · 考勤 / 谈话 / 处分 三条批量导入。
 *
 * 这三张表与成绩一样挂在学生身上，所以守的是同一批规矩：
 *   ① 谁（学号或姓名）必须先在学生名单里对上人；
 *   ② 一条记录的身份（keyAll）缺一个字段就不是完整一条；
 *   ③ 只覆盖表里真正提供的列，不把没提供的列清空；
 *   ④ 认不出、归档不了的行报出来，不静默吞掉。
 *
 * 三张表各自的坑也在这里钉住：
 *   · 考勤的「节次」是数字，教务表常不写 —— 缺省按第 1 节，不能因为
 *     空节次就让一行「归档不了」；反过来，结束节次早于开始节次、节次写
 *     成「上午」这种认不出的，都要拦下来。
 *   · 谈话的「需回访」在表里是「是/否」，落库必须是布尔 —— 不归一，「否」
 *     会存成真值字符串，被 talkStats 数成「待回访」。
 *   · 处分的类型 / 状态 / 改过报告有默认值；日期是身份，没有日期就不落。
 */

const STUDENTS = [
  { id: 'stu_1', studentNo: '2024001', name: '张三', class: '计科1班' },
  { id: 'stu_2', studentNo: '2024002', name: '李四', class: '计科1班' },
  { id: 'stu_3', studentNo: '2024003', name: '王五', class: '计科2班' }
]

const rowsOf = (sheet, ...lines) =>
  mapTable(sheetAliases(sheet), parseCsvTable(lines.join('\n')))

describe('三张新表都能下模板、且自己认得回来', () => {
  for (const key of ['talks', 'attendance', 'discipline']) {
    it(`${key} 的模板表头齐全、示例行各列落对字段`, () => {
      const sheet = DATA_SHEETS[key]
      const table = parseCsvTable(buildTemplate(sheet))
      const { rows, unmatched } = mapTable(sheetAliases(sheet), table)
      expect(unmatched).toEqual([])
      expect(rows).toHaveLength(1)
      expect(table.headers.length).toBe((sheet.template || []).length)
      for (const f of sheet.template || []) {
        if (f.example == null) continue
        expect(rows[0][f.key], `${key} 的「${f.label}」没落到 ${f.key}`).toBe(f.example)
      }
    })
  }
})

describe('考勤导入', () => {
  const SHEET = DATA_SHEETS.attendance
  const HEAD = '学号,姓名,类型,开始日期,结束日期,开始节次,结束节次,课程,理由'

  it('完整一行按学号认人，节次落库是数字', () => {
    const att = []
    const stat = mergeRows(att, rowsOf(SHEET, HEAD,
      '2024001,张 三,请假,2026-10-08,2026-10-09,1,4,高等数学,感冒').rows,
      { sheet: SHEET, students: STUDENTS })

    expect(stat).toMatchObject({ added: 1, updated: 0, skipped: 0 })
    expect(att[0]).toMatchObject({
      studentName: '张三', studentId: 'stu_1', type: '请假',
      startDate: '2026-10-08', endDate: '2026-10-09',
      startPeriod: 1, endPeriod: 4
    })
    expect(typeof att[0].startPeriod).toBe('number')
    expect('studentNo' in att[0]).toBe(false)
  })

  it('节次缺省按第 1 节（教务表常不写节次，不能因此归档不了）', () => {
    const att = []
    const stat = mergeRows(att, rowsOf(SHEET, '学号,姓名,开始日期',
      '2024001,张三,2026-10-08').rows, { sheet: SHEET, students: STUDENTS })

    expect(stat).toMatchObject({ added: 1, skipped: 0 })
    expect(att[0].startPeriod).toBe(1)
    expect(att[0].endPeriod).toBe(1)
    expect(att[0].endDate).toBe('2026-10-08')
    expect(att[0].type).toBe('请假')
  })

  it('结束节次早于开始节次 → 整行跳过，不给一张看不见的矩形', () => {
    const att = []
    const stat = mergeRows(att, rowsOf(SHEET, HEAD,
      '2024001,张三,请假,2026-10-08,2026-10-08,4,1,,感冒').rows,
      { sheet: SHEET, students: STUDENTS, detail: true })

    expect(stat.skipped).toBe(1)
    expect(att).toHaveLength(0)
    expect(stat.skippedRows[0].reason).toContain('结束节次')
  })

  it('节次写成「上午」这种认不出的 → 整行跳过，不静默落成第 1 节', () => {
    const att = []
    const stat = mergeRows(att, rowsOf(SHEET, HEAD,
      '2024001,张三,请假,2026-10-08,,上午,4,,感冒').rows,
      { sheet: SHEET, students: STUDENTS, detail: true })

    expect(stat.skipped).toBe(1)
    expect(stat.skippedRows[0].reason).toContain('上午')
  })

  it('同一份导两遍是更新，不堆两倍', () => {
    const att = []
    const r = rowsOf(SHEET, HEAD, '2024001,张三,请假,2026-10-08,2026-10-08,1,2,,感冒').rows
    mergeRows(att, r, { sheet: SHEET, students: STUDENTS })
    const idBefore = att[0].id
    const second = mergeRows(att, r, { sheet: SHEET, students: STUDENTS })
    expect(second).toMatchObject({ added: 0, updated: 1 })
    expect(att).toHaveLength(1)
    expect(att[0].id).toBe(idBefore)
  })
})

describe('谈话导入', () => {
  const SHEET = DATA_SHEETS.talks
  const HEAD = '学号,姓名,日期,方式,主题,内容,研判,措施,需回访,回访日期'

  it('学号列认人（normalize 包一层把它接进来，认完不落库）', () => {
    const talks = []
    const stat = mergeRows(talks, rowsOf(SHEET, HEAD,
      '2024001,张 三,2026-10-08,面谈,开学适应,,,,否,').rows,
      { sheet: SHEET, students: STUDENTS })

    expect(stat).toMatchObject({ added: 1, skipped: 0 })
    expect(talks[0]).toMatchObject({ studentName: '张三', studentId: 'stu_1', topic: '开学适应' })
    expect('studentNo' in talks[0]).toBe(false)
  })

  it('「需回访 = 否」落库是布尔 false，不是真值字符串', () => {
    const talks = []
    mergeRows(talks, rowsOf(SHEET, HEAD,
      '2024001,张三,2026-10-08,面谈,开学适应,,,,否,').rows,
      { sheet: SHEET, students: STUDENTS })
    expect(talks[0].followUp).toBe(false)
  })

  it('「需回访 = 是」落库是布尔 true', () => {
    const talks = []
    mergeRows(talks, rowsOf(SHEET, HEAD,
      '2024001,张三,2026-10-08,面谈,开学适应,,,,是,2026-10-15').rows,
      { sheet: SHEET, students: STUDENTS })
    expect(talks[0].followUp).toBe(true)
    expect(talks[0].followUpDate).toBe('2026-10-15')
  })

  it('主题是身份：空主题 → 跳过并点出「没有主题」', () => {
    const talks = []
    const stat = mergeRows(talks, rowsOf(SHEET, HEAD,
      '2024001,张三,2026-10-08,面谈,,聊了聊,,,否,').rows,
      { sheet: SHEET, students: STUDENTS, detail: true })

    expect(stat.skipped).toBe(1)
    expect(talks).toHaveLength(0)
    expect(stat.skippedRows[0].reason).toContain('主题')
  })

  it('同一天两个主题是两条谈话，不互相覆盖（身份里含主题）', () => {
    const talks = []
    mergeRows(talks, rowsOf(SHEET, HEAD,
      '2024001,张三,2026-10-08,面谈,开学适应',
      '2024001,张三,2026-10-08,面谈,学业压力').rows,
      { sheet: SHEET, students: STUDENTS })
    expect(talks).toHaveLength(2)
  })
})

describe('处分导入', () => {
  const SHEET = DATA_SHEETS.discipline
  const HEAD = '学号,姓名,日期,处分类型,原因,描述,教育措施,改过报告,状态,备注'

  it('完整一行认人并落库', () => {
    const disc = []
    const stat = mergeRows(disc, rowsOf(SHEET, HEAD,
      '2024001,张三,2026-10-08,警告,迟到三次,,,,生效中,').rows,
      { sheet: SHEET, students: STUDENTS })

    expect(stat).toMatchObject({ added: 1, skipped: 0 })
    expect(disc[0]).toMatchObject({ studentName: '张三', studentId: 'stu_1', type: '警告' })
  })

  it('类型 / 状态 / 改过报告缺省有默认值', () => {
    const disc = []
    mergeRows(disc, rowsOf(SHEET, '学号,姓名,日期',
      '2024001,张三,2026-10-08').rows, { sheet: SHEET, students: STUDENTS })
    expect(disc[0].type).toBe('警告')
    expect(disc[0].status).toBe('生效中')
    expect(disc[0].reportStatus).toBe('不要求')
  })

  it('没有日期 → 跳过（日期是身份）', () => {
    const disc = []
    const stat = mergeRows(disc, rowsOf(SHEET, '学号,姓名,处分类型',
      '2024001,张三,警告').rows, { sheet: SHEET, students: STUDENTS, detail: true })
    expect(stat.skipped).toBe(1)
    expect(stat.skippedRows[0].reason).toContain('日期')
  })
})

describe('三张表的导出自己能导回来', () => {
  it('导出的表头经解析后各列落到自己的字段上', () => {
    const cases = [
      {
        sheet: DATA_SHEETS.talks,
        rec: { studentName: '张三', studentNo: '2024001', date: '2026-10-08', way: '面谈', topic: '开学适应', followUp: true }
      },
      {
        sheet: DATA_SHEETS.attendance,
        rec: { studentName: '张三', studentNo: '2024001', type: '请假', startDate: '2026-10-08', endDate: '2026-10-08', startPeriod: 1, endPeriod: 2 }
      },
      {
        sheet: DATA_SHEETS.discipline,
        rec: { studentName: '张三', studentNo: '2024001', date: '2026-10-08', type: '警告', status: '生效中' }
      }
    ]
    for (const { sheet, rec } of cases) {
      const csv = buildExport(sheet, [rec])
      const { rows, unmatched } = mapTable(sheetAliases(sheet), parseCsvTable(csv))
      expect(unmatched, `${sheet.label} 的导出有认不出的列`).toEqual([])
      expect(rows[0].studentName).toBe('张三')
      // 导出写出来的学号，解析后仍落在 studentNo（供认人），不会跑到别的字段
      expect(rows[0].studentNo).toBe('2024001')
    }
  })
})

describe('三条入口接到同一套对话框（源码级）', () => {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

  it('考勤 / 谈话 / 处分页都挂 ImportDialog，且 collection 各指各的', () => {
    const views = {
      'src/renderer/src/views/Attendance.vue': 'attendance',
      'src/renderer/src/views/Talks.vue': 'talks',
      'src/renderer/src/views/Discipline.vue': 'discipline'
    }
    for (const [file, collection] of Object.entries(views)) {
      const src = read(file)
      expect(src, `${file} 少了 ImportDialog`).toContain('ImportDialog')
      expect(src, `${file} 的 collection 没指向 ${collection}`)
        .toMatch(new RegExp(`collection="${collection}"`))
      expect(src, `${file} 少了下载模板入口`).toMatch(/downloadSheetTemplate\(DATA_SHEETS\./)
    }
  })
})
