import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { DATA_SHEETS, buildRoster, getSheet, sheetAliases } from '../src/renderer/src/utils/dataSheets.js'
import { mapTable, parseCsvTable } from '../src/renderer/src/utils/importer.js'
import { applyScope, scopeMatcher, scopeSummary } from '../src/renderer/src/utils/importScope.js'
import { mergeRows } from '../src/renderer/src/utils/importRows.js'
import { PSYCH_SOURCE_IMPORT, PSYCH_SOURCE_SELF, psychSourceOf } from '../src/renderer/src/utils/psych.js'

/**
 * 心理摸排的「一份名单发下去、填完再收回来」。
 *
 * 这一页与别的表不一样：**数据是班干部收上来的**。所以批次 4c 加的不是"再支持一张表
 * 导入"，而是一条闭环的两头 —— 「导出待摸排名单」（学号/姓名/班级/日期预填好，发下去）
 * 与「导入回收」（填完导回来，按学号认人）。
 *
 * 这个文件钉三件在别处测不到的事：
 *
 *   ① **隐私硬约束**。这份表会发到学生手上（经班干部）。它只许出 `roster.columns`
 *      那几列 —— 学生的电话、身份证号、家庭住址、家长联系方式一概不出现。
 *      这不能靠"写的时候小心"，要有守门：以后有人图省事把整个档案导出去，
 *      这里必须红。
 *   ② **空行不是错误**。发下去 300 行、收回 40 条是常态；剩下 260 行按"跳过"报，
 *      用户会以为文件坏了（`stat.blank` 就是为这个单独开的一个数，见 importRows）。
 *   ③ **闭环要真的闭得上**。名单拿回来必须能导回来、落到对的人头上、更新的是
 *      **这一期**的记录（别期的摸排不能被覆盖）—— 所以下面走的是真管线：
 *      buildRoster → parseCsvTable → mapTable → applyScope → mergeRows。
 */
const sheet = DATA_SHEETS.psych
const roster = sheet.roster

const students = [
  { id: 's1', name: '张三', studentNo: '2024001', class: '计算机1班' },
  { id: 's2', name: '李四', studentNo: '2024002', class: '计算机1班' },
  { id: 's3', name: '王五', studentNo: '2024003', class: '计算机2班' }
]

const store = ({ students: stu = students, psych = [], psychPeriod = 'month' } = {}) => ({
  settings: { psychPeriod, semesterLabel: '' },
  students: stu,
  psych,
  classList: ['计算机1班', '计算机2班']
})

/** 走真管线：一份 CSV 文本 → 落到 store.psych 的合并结果 */
const importCsv = (csv, s, { period = '2026-10' } = {}) => {
  const table = parseCsvTable(csv)
  const { rows, lines, unmatched } = mapTable(sheetAliases(sheet), table)
  const scoped = applyScope(rows, lines, sheet.scope, { period }, s)
  const stat = mergeRows(s.psych, scoped.rows, {
    sheet, students: s.students, lines: scoped.lines,
    inScope: scopeMatcher(sheet.scope, { period }, s)
  })
  return { stat, unmatched, scopeErrors: scoped.errors }
}

describe('① 隐私硬约束：这份表只出该出的列', () => {
  const labels = () => roster.columns.map(c => c.label)

  it('名单里的每一列，模板里都认得出来（发下去的表必须导得回来）', () => {
    const known = new Set([...sheet.template.map(f => f.key), 'class'])
    for (const c of roster.columns) {
      expect(known.has(c.key), `名单里的「${c.label}」不在一张表认得出的列里`).toBe(true)
    }
  })

  it('不带任何学生档案里的敏感列（电话、身份证号、家庭住址、家长联系方式）', () => {
    const sensitive = DATA_SHEETS.students.exportSensitive.map(f => f.label)
    expect(sensitive.length, '学生表的敏感列清单不该是空的，否则这条测试等于没测').toBeGreaterThan(0)
    for (const s of sensitive) {
      expect(labels(), `待摸排名单里出现了敏感列「${s}」`).not.toContain(s)
    }
  })

  it('也不带「干预措施」与「来源」—— 那是辅导员写的、系统记的，不是让班干部填/看的', () => {
    const keys = roster.columns.map(c => c.key)
    expect(keys).not.toContain('intervention')
    expect(keys).not.toContain('source')
  })

  it('生成出来的 CSV 表头就是声明那几列，一个不多一个不少', () => {
    const text = buildRoster(sheet, students, { dateValue: '2026-10-01' })
    // 开头那个 UTF-8 BOM 是给 Excel 认编码用的，别把它算进表头
    const first = text.split('\n')[0].replace(/^\uFEFF/, '')
    expect(first).toBe(labels().join(','))
  })
})

describe('② 预填：班干部只填"这一期谁怎么样"，不用抄学号', () => {
  it('学号/姓名/班级/日期填好，要人填的那几列留空', () => {
    const text = buildRoster(sheet, students.slice(0, 2), { dateValue: '2026-10-01' })
    const [, r1] = text.split('\n')
    expect(r1.split(',')).toEqual([
      '2024001', '张三', '计算机1班', '2026-10-01', '', '', '', '', '', ''
    ])
  })

  it('名单里只出「本期还没摸排」的人，日期预填成这一期的第一天', () => {
    const s = store({ psych: [{ studentName: '李四', date: '2026-10-05' }] })
    const p = roster.payload(s, { period: '2026-10' })
    expect(p.students.map(x => x.name)).toEqual(['张三', '王五'])
    expect(p.dateValue).toBe('2026-10-01')
    expect(p.label).toBe('2026年10月')
  })
})

describe('③ 空行不是错误（发下去 300 行、收回 40 条是常态）', () => {
  /** 名单表头（与导出的逐字相同），下面自己拼几行进去 */
  const header = () => buildRoster(sheet, [], {}).split('\n')[0]
  const row = (no, name, cls, date, mood, risk, notes) =>
    [no, name, cls, date, mood, '', '', risk, '', notes].join(',')

  it('只有预填的那几列有值 → 记进 blank，不进 skipped、也不入库', () => {
    const csv = [header(), row('2024001', '张三', '计算机1班', '2026-10-01', '', '', '')].join('\n')
    const s = store()
    const { stat } = importCsv(csv, s)
    expect(stat).toMatchObject({ added: 0, updated: 0, skipped: 0, blank: 1 })
    expect(s.psych, '一行都没填的学生不该多出一条假摸排').toHaveLength(0)
  })

  it('填了内容的行才算数：40 条填了 / 260 条空着 → 新增 40、空 260、跳过 0', () => {
    const stu = Array.from({ length: 300 }, (_, i) => ({
      id: `s${i}`, name: `学生${i}`, studentNo: `2024${String(i).padStart(3, '0')}`, class: '计算机1班'
    }))
    const lines = [header()]
    stu.forEach((x, i) => {
      // 前 40 个填了心情，其余什么都没填
      lines.push(row(x.studentNo, x.name, x.class, '2026-10-01', i < 40 ? '晴' : '', i < 40 ? '正常' : '', ''))
    })
    const s = store({ students: stu })
    const { stat } = importCsv(lines.join('\n'), s)
    expect(stat).toMatchObject({ added: 40, updated: 0, skipped: 0, blank: 260 })
    expect(s.psych).toHaveLength(40)
  })

  it('一份都没收上来时，`emptyHint` 那句话说的是"不用导入"，不是"文件坏了"', () => {
    const csv = [
      header(),
      row('2024001', '张三', '计算机1班', '2026-10-01', '', '', ''),
      row('2024002', '李四', '计算机1班', '2026-10-01', '', '', '')
    ].join('\n')
    const s = store()
    const { stat } = importCsv(csv, s)
    expect(stat).toMatchObject({ added: 0, updated: 0, blank: 2 })
    expect(sheet.emptyHint).toMatch(/一份都没收上来|不用导入/)
  })
})

describe('④ 导回来：认人、落到这一期、不碰别期', () => {
  const header = () => buildRoster(sheet, [], {}).split('\n')[0]
  const row = (no, name, cls, date, mood, risk, notes) =>
    [no, name, cls, date, mood, '', '', risk, '', notes].join(',')

  it('按学号认人：本期已有一条 → 更新它，不给它多出一条', () => {
    const s = store({ psych: [{ id: 'p1', studentName: '张三', studentId: 's1', date: '2026-10-03', mood: '晴', riskLevel: '正常' }] })
    const csv = [header(), row('2024001', '张三', '计算机1班', '', '雨', '高危', '这周情绪低落')].join('\n')
    const { stat, unmatched, scopeErrors } = importCsv(csv, s)
    expect(unmatched).toEqual([])
    expect(scopeErrors).toEqual([])
    expect(stat).toMatchObject({ added: 0, updated: 1, skipped: 0 })
    expect(s.psych).toHaveLength(1)
    expect(s.psych[0].id, '更新要保住 id（撤销台账、时间线排序都靠它）').toBe('p1')
    expect(s.psych[0]).toMatchObject({ mood: '雨', riskLevel: '高危', notes: '这周情绪低落' })
  })

  it('别期的同一个人 → **新增**一条，不覆盖上个月那条', () => {
    const s = store({ psych: [{ id: 'p9', studentName: '李四', studentId: 's2', date: '2026-09-10', riskLevel: '正常' }] })
    const csv = [header(), row('2024002', '李四', '计算机1班', '2026-10-06', '阴', '中危', '')].join('\n')
    const { stat } = importCsv(csv, s)
    expect(stat).toMatchObject({ added: 1, updated: 0 })
    expect(s.psych).toHaveLength(2)
    expect(s.psych.find(r => r.id === 'p9').date, '上个月那条原封不动').toBe('2026-09-10')
  })

  it('回收表里没填日期的行 → 落到这一期的第一天（不然它掉在期外面，下回又认成新的一条）', () => {
    const s = store()
    const csv = [header(), row('2024001', '张三', '计算机1班', '', '晴', '正常', '')].join('\n')
    importCsv(csv, s, { period: '2026-10' })
    expect(s.psych[0].date).toBe('2026-10-01')
  })

  it('「班级」只是名单里给人看的，不写进记录（记录里的班级永远从学生名单现算）', () => {
    const s = store()
    const csv = [header(), row('2024001', '张三', '计算机1班', '2026-10-02', '晴', '正常', '')].join('\n')
    importCsv(csv, s)
    expect(s.psych[0]).not.toHaveProperty('class')
  })

  it('期次也不写进记录 —— 它是算出来的，存一份副本就是存一份会过期的东西', () => {
    const s = store()
    const csv = [header(), row('2024001', '张三', '计算机1班', '2026-10-02', '晴', '正常', '')].join('\n')
    importCsv(csv, s)
    expect(s.psych[0]).not.toHaveProperty('period')
  })

  it('来源：导回来的记「导入回收」，页面上手录的仍是「本人录入」', () => {
    const s = store({ psych: [{ id: 'p1', studentName: '张三', studentId: 's1', date: '2026-10-03', source: PSYCH_SOURCE_SELF }] })
    const csv = [header(), row('2024001', '张三', '计算机1班', '2026-10-03', '晴', '正常', '')].join('\n')
    importCsv(csv, s)
    // 手录那条：回收表里没有「来源」这一列，所以它的来源不该被这次导入改掉
    expect(psychSourceOf(s.psych[0])).toBe(PSYCH_SOURCE_SELF)
  })

  it('从空库导入 → 记「导入回收」（认不出这条是怎么来的，才回落到本人录入）', () => {
    const s = store()
    const csv = [header(), row('2024003', '王五', '计算机2班', '2026-10-04', '多云', '低危', '')].join('\n')
    importCsv(csv, s)
    expect(psychSourceOf(s.psych[0])).toBe(PSYCH_SOURCE_IMPORT)
    expect(psychSourceOf({})).toBe(PSYCH_SOURCE_SELF)
  })

  it('范围那句话印的是期次的名（「2026年10月」），不是 2026-10 那个键', () => {
    expect(scopeSummary(sheet.scope, { period: '2026-10' }, store())).toBe('2026年10月')
  })
})

describe('⑤ 页面接线（源码级）', () => {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const src = fs.readFileSync(path.join(ROOT, 'src/renderer/src/views/Psych.vue'), 'utf8')

  it('期次那一栏的两个动作都在页头上', () => {
    expect(src).toMatch(/导出待摸排名单/)
    expect(src).toMatch(/导入回收/)
  })

  it('名单是同一条路发的：页面与导入对话框都调 downloadSheetRoster', () => {
    expect(src).toMatch(/downloadSheetRoster\(/)
    expect(src).toMatch(/import \{ downloadSheetRoster \} from '\.\.\/utils\/sheetDownload'/)
    const dialog = fs.readFileSync(
      path.join(ROOT, 'src/renderer/src/components/import/ImportDialog.vue'), 'utf8')
    expect(dialog).toMatch(/downloadSheetRoster\(/)
  })

  it('导入回收挂的是全站那一个对话框，范围那一步由它自己问（期次）', () => {
    expect(src).toMatch(/<ImportDialog v-model="importOpen" collection="psych"/)
    expect(src).toMatch(/import ImportDialog from '\.\.\/components\/import\/ImportDialog\.vue'/)
  })

  it('期次口径**只有一处**：页内不再自带 periodOf / periodLabel 的私有副本', () => {
    // 这条是"口径收成一处"的守门。两处各算一份的下场是页面上算作本期、
    // 导入时算作别期 —— 同一份数据两个答案，且不报错。
    expect(src).not.toMatch(/function periodOf\s*\(/)
    expect(src).not.toMatch(/function periodLabel\s*\(/)
    expect(src).toMatch(/from '\.\.\/utils\/psychPeriod'/)
  })

  it('页面上新录的写「本人录入」（编辑一条回收来的记录不会把来源悄悄改掉）', () => {
    expect(src).toMatch(/source: PSYCH_SOURCE_SELF/)
  })

  it('时间线上看得见这一条是怎么来的', () => {
    expect(src).toMatch(/psychSourceOf\(r\)/)
    expect(src).toMatch(/psych-tl-source/)
  })
})

describe('⑥ 声明本身：心理那张表接的是同一套机制', () => {
  it('getSheet(\'psych\') 拿得到声明，且它挂了名单', () => {
    expect(getSheet('psych')).toBe(sheet)
    expect(sheet.roster).toBeTruthy()
    expect(sheet.student, '记录要挂在学生身上（认人 + 学生转班之后班级跟着变）').toBe(true)
  })

  it('身份只有"谁"（不带期次）—— 带上期次，每个铺过底的学生都会多出一条', () => {
    expect(sheet.key).toEqual(['studentName'])
    expect(sheet.key).not.toContain('period')
  })
})
