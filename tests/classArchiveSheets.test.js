import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import {
  ARCHIVE_RECORD_OPTIONS,
  DEFAULT_ARCHIVE_RECORD_KEYS,
  buildArchiveRecordSheets
} from '../src/renderer/src/utils/classArchiveSheets.js'

function fixture(overrides = {}) {
  return {
    settings: { semesterLabel: '2025-2026学年第一学期', demoMode: false },
    students: [
      { id: 's1', studentNo: '2024002', name: '李四', class: '机械1班' },
      { id: 's2', studentNo: '2024001', name: '张三', class: '机械1班' },
      { id: 's3', studentNo: '2024099', name: '王五', class: '机械2班' }
    ],
    scores: [
      { id: 'sc1', studentId: 's1', studentName: '李四', subject: '高等数学', score: '88', fullScore: '100', credit: 4, term: '2025-2026学年第一学期' },
      { id: 'sc2', studentId: 's3', studentName: '王五', subject: '高等数学', score: '99' }
    ],
    talks: [
      { id: 't1', studentId: 's2', studentName: '张三', date: '2026-10-01', way: '面谈', content: '课程压力' }
    ],
    attendance: [
      { id: 'a1', studentId: 's1', studentName: '李四', type: '缺勤', startDate: '2026-10-02', endDate: '2026-10-02', reason: '病假' },
      { id: 'a2', studentName: '校外同学', className: '机械1班', type: '迟到', date: '2026-10-03', reason: '待核实' },
      { id: 'a3', studentName: '无归属', type: '缺勤', date: '2026-10-03' }
    ],
    leave: [
      { id: 'l1', studentId: 's2', studentName: '张三', leaveDate: '2026-10-04', returnDate: '2026-10-05', status: '已返校', destination: '石家庄' }
    ],
    honor: [
      { id: 'h1', studentId: 's1', studentName: '李四', date: '2026-09-01', type: '奖学金', title: '一等奖学金', level: '校级' }
    ],
    discipline: [
      { id: 'd1', studentId: 's2', studentName: '张三', date: '2026-09-02', type: '警告', reason: '考试违纪' }
    ],
    finance: [
      { id: 'f1', studentId: 's1', studentName: '李四', date: '2026-09-03', type: '助学金', amount: 2000 }
    ],
    psych: [
      { id: 'p1', studentId: 's2', studentName: '张三', date: '2026-09-04', riskLevel: '高危', assessment: '需持续关注' }
    ],
    ...overrides
  }
}

function parseEntry(entry) {
  const wb = XLSX.read(Buffer.from(entry.data), { type: 'buffer' })
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false })
  return { wb, rows }
}

describe('班级档案记录表', () => {
  it('七类记录默认全部包含，取消勾选才排除', async () => {
    const all = await buildArchiveRecordSheets({
      store: fixture(),
      className: '机械1班',
      XLSX
    })
    expect(DEFAULT_ARCHIVE_RECORD_KEYS).toEqual(ARCHIVE_RECORD_OPTIONS.map(option => option.key))
    expect(all.entries.map(e => e.name)).toEqual([
      '记录/成绩记录.xlsx',
      '记录/考勤与离校.xlsx',
      '记录/荣誉奖励.xlsx',
      '记录/谈话记录.xlsx',
      '记录/处分记录.xlsx',
      '记录/资助记录.xlsx',
      '记录/心理关怀.xlsx'
    ])

    const subset = await buildArchiveRecordSheets({
      store: fixture(),
      className: '机械1班',
      recordKeys: ['scores', 'attendance'],
      XLSX
    })
    expect(subset.entries.map(e => e.name)).toEqual([
      '记录/成绩记录.xlsx',
      '记录/考勤与离校.xlsx'
    ])
  })

  it('按 id/姓名关联本班学生，不把其他班和无归属记录混进包', async () => {
    const result = await buildArchiveRecordSheets({
      store: fixture(),
      className: '机械1班',
      recordKeys: DEFAULT_ARCHIVE_RECORD_KEYS,
      XLSX
    })
    const scores = parseEntry(result.entries.find(e => e.name === '记录/成绩记录.xlsx')).rows
    expect(scores.slice(1).map(r => r[2])).toEqual(['李四'])
    expect(result.stats.excludedOtherClass).toBe(1)

    const attendance = parseEntry(result.entries.find(e => e.name === '记录/考勤与离校.xlsx')).rows
    expect(attendance.slice(1).map(r => r.slice(1, 3))).toEqual([
      ['2024001', '张三'],
      ['2024002', '李四'],
      ['', '校外同学']
    ])
    expect(attendance.at(-1)[0]).toBe('未匹配学生')
    expect(result.stats.unmatched).toBe(1)
    expect(result.stats.excludedUnattributed).toBe(1)
  })

  it('超过行数上限时截断，并在统计中留下记录', async () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      id: `sc${i}`, studentId: 's1', studentName: '李四', subject: `课程${i}`, score: 80
    }))
    const result = await buildArchiveRecordSheets({
      store: fixture({ scores: many }),
      className: '机械1班',
      recordKeys: ['scores'],
      maxRows: 3,
      XLSX
    })
    expect(result.stats.records.scores).toMatchObject({ rows: 3, total: 8, truncated: 5 })
  })

  it('演示模式打码姓名与自由文本，不泄漏原始内容', async () => {
    const result = await buildArchiveRecordSheets({
      store: fixture({ settings: { demoMode: true } }),
      className: '机械1班',
      recordKeys: ['talks', 'psych'],
      XLSX
    })
    const talk = parseEntry(result.entries.find(e => e.name === '记录/谈话记录.xlsx')).rows
    expect(JSON.stringify(talk)).not.toContain('张三')
    expect(JSON.stringify(talk)).not.toContain('课程压力')
  })

  it('所有单元格按文本写入，并清除公式字段，避免表格公式注入', async () => {
    const result = await buildArchiveRecordSheets({
      store: fixture({
        scores: [{ id: 'x', studentId: 's1', studentName: '李四', subject: '=HYPERLINK("http://bad")', score: 80 }]
      }),
      className: '机械1班',
      recordKeys: ['scores'],
      XLSX
    })
    const { wb } = parseEntry(result.entries[0])
    const ws = wb.Sheets[wb.SheetNames[0]]
    const cells = Object.entries(ws).filter(([k]) => k[0] !== '!').map(([, v]) => v)
    expect(cells.some(c => c.f)).toBe(false)
    expect(cells.every(c => c.t === 's')).toBe(true)
  })
})
