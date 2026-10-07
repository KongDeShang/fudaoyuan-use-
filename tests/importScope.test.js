import { describe, it, expect } from 'vitest'
import {
  scopeMissing, scopeSummary, scopeMatcher, countInScope, applyScope, scopeLabel, scopeOptions
} from '../src/renderer/src/utils/importScope.js'
import { mergeRows } from '../src/renderer/src/utils/importRows.js'
import { DATA_SHEETS } from '../src/renderer/src/utils/dataSheets.js'

/**
 * 「这次导入覆盖哪一块」——课表的班级 + 学期。
 *
 * 为什么单独有这么一层：课表的文件里**没有**「哪个班、哪一学期」（网格里只有
 * 星期与节次），而"这一格属于谁"是导入的人选的。三件事各写错一次的后果：
 *   · 注值漏了 → 导进来的课没有班级，页面上一条都看不见；
 *   · 圈范围漏了 → 同一格的课每个学期都有，导一次把别学期的课覆盖掉；
 *   · 数范围漏了 → 预览里说"替换 318 条"、真跑时覆盖了 320 条。
 *
 * 老课表没有 `term` 字段，所以这里每一处都靠 `effective` 回落 ——
 * 回落的写法必须与页面上显示的一致（页面上算作哪一学期，这里就按哪一学期算）。
 */
const sheet = DATA_SHEETS.timetable
const scope = sheet.scope

const store = (label = '', classes = ['计算机1班', '计算机2班']) => ({
  settings: { semesterLabel: label },
  classList: classes,
  timetable: []
})

const T1 = '2025-2026学年第一学期'
const T2 = '2025-2026学年第二学期'

describe('① 一条记录在这一栏上的值：自己写了就用自己写的，没写才回落', () => {
  it('老课表（没有 term）跟着设置里填的当前学期', () => {
    const s = store(T1)
    const hit = scopeMatcher(scope, { className: '计算机1班', term: T1 }, s)
    expect(hit({ className: '计算机1班' })).toBe(true)
  })

  it('老课表 + 设置里没填 → 跟着这次选的那个学期走', () => {
    const s = store('')
    const hit = scopeMatcher(scope, { className: '计算机1班', term: T1 }, s)
    expect(hit({ className: '计算机1班' }), '没有 term 的老记录算进本次这一学期').toBe(true)
    expect(hit({ className: '计算机1班', term: T2 }), '自己写了学期的，按自己那个算').toBe(false)
  })

  it('record 自带的 term 优先于设置里那个', () => {
    const s = store(T1)
    const hit = scopeMatcher(scope, { className: '计算机1班', term: T2 }, s)
    expect(hit({ className: '计算机1班', term: T1 }), '这一条是 T1 的，不该算进 T2 的范围').toBe(false)
    expect(hit({ className: '计算机1班', term: T2 })).toBe(true)
  })
})

describe('② 范围没选全时不认任何老记录', () => {
  it('缺必填项 → 说清缺的是哪几个', () => {
    expect(scopeMissing(scope, {})).toEqual(['班级', '学期'])
    expect(scopeMissing(scope, { className: '计算机1班' })).toEqual(['学期'])
    expect(scopeMissing(scope, { className: '计算机1班', term: T1 })).toEqual([])
  })

  it('缺项时 matcher 恒 false —— 最坏是"多出一条新记录"，不是"覆盖了别班的课"', () => {
    const hit = scopeMatcher(scope, { className: '计算机1班' }, store(T1))
    expect(hit({ className: '计算机1班' })).toBe(false)
    expect(hit({ className: '计算机1班', term: T1 })).toBe(false)
  })

  it('给人看的那句话带上选了什么', () => {
    expect(scopeSummary(scope, { className: '计算机1班', term: T1 })).toBe(`计算机1班 · ${T1}`)
    expect(scopeSummary(scope, {})).toContain('（未选班级）')
  })
})

describe('③ 数范围：预览里那句"现在有 N 条"', () => {
  it('只数本次这一块的', () => {
    const recs = [
      { className: '计算机1班', term: T1 },
      { className: '计算机1班', term: T2 },
      { className: '计算机2班', term: T1 },
      { className: '计算机1班' }              // 老记录：跟着设置里的当前学期
    ]
    expect(countInScope(recs, scope, { className: '计算机1班', term: T1 }, store(T1))).toBe(2)
    expect(countInScope(recs, scope, { className: '计算机2班', term: T1 }, store(T1))).toBe(1)
    expect(countInScope(recs, scope, { className: '计算机1班', term: T2 }, store(T1))).toBe(1)
  })

  it('没选全时是 0（与"一条都不会被覆盖"这个事实一致）', () => {
    const recs = [{ className: '计算机1班', term: T1 }]
    expect(countInScope(recs, scope, {}, store(T1))).toBe(0)
  })
})

describe('④ 注值：把选的班级与学期写进每一行', () => {
  it('按字段注，行号跟着走', () => {
    const out = applyScope(
      [{ course: '高数' }, { course: '英语' }], [3, 5],
      scope, { className: '计算机1班', term: T1 }
    )
    expect(out.errors).toEqual([])
    expect(out.rows).toEqual([
      { course: '高数', className: '计算机1班', term: T1 },
      { course: '英语', className: '计算机1班', term: T1 }
    ])
    expect(out.lines).toEqual([3, 5])
  })

  it('文件里自己写了这一栏、但与本次选的不一致 → 丢掉并说明原因', () => {
    const out = applyScope(
      [{ course: '高数', className: '计算机2班' }], [7],
      scope, { className: '计算机1班', term: T1 }
    )
    expect(out.rows).toEqual([])
    expect(out.errors).toHaveLength(1)
    expect(out.errors[0].line).toBe(7)
    expect(out.errors[0].reason).toContain('计算机2班')
    expect(out.errors[0].reason).toContain('计算机1班')
  })

  it('写的是同一个值就照常导（不算冲突）', () => {
    const out = applyScope(
      [{ course: '高数', className: '计算机1班', term: T1 }], [7],
      scope, { className: '计算机1班', term: T1 }
    )
    expect(out.errors).toEqual([])
    expect(out.rows).toHaveLength(1)
  })

  it('没选的那一栏不注（空值不写进记录）', () => {
    const out = applyScope([{ course: '高数' }], [3], scope, { className: '计算机1班' })
    expect(out.rows[0]).toEqual({ course: '高数', className: '计算机1班' })
  })
})

describe('⑤ 选项来自声明，不在这里现编', () => {
  it('班级用 store.classList、学期是现算的列表', () => {
    const s = store(T1)
    const opts = scopeOptions(scope, s)
    expect(opts.className).toEqual(['计算机1班', '计算机2班'])
    expect(opts.term).toContain(T1)
    expect(opts.term.length).toBeGreaterThan(3)
  })
})

describe('⑥ 与 mergeRows 合起来：范围管的是"能覆盖谁"', () => {
  const rows = [{ className: '计算机1班', term: T1, dayOfWeek: 1, period: 1, course: '高数' }]
  const inScope = (s, values) => scopeMatcher(scope, values, s)

  it('本学期那一格已有课 → 覆盖它（id 与 createdAt 都保住）', () => {
    const s = store(T1)
    s.timetable = [{ id: 'tt1', createdAt: '2025-09-01', className: '计算机1班', term: T1, dayOfWeek: 1, period: 1, course: '旧课', teacher: '老王' }]
    const stat = mergeRows(s.timetable, rows, {
      sheet, lines: [3], inScope: inScope(s, { className: '计算机1班', term: T1 })
    })
    expect(stat).toMatchObject({ added: 0, updated: 1, skipped: 0 })
    expect(s.timetable).toHaveLength(1)
    expect(s.timetable[0].id).toBe('tt1')
    expect(s.timetable[0].course).toBe('高数')
    expect(s.timetable[0].teacher, '没写老师的那一格不该把已有的老师抹掉').toBe('老王')
  })

  it('别学期同一格已有课 → **新加一条**，不动它（老课表最容易被误伤的地方）', () => {
    const s = store(T1)
    s.timetable = [{ id: 'tt2', className: '计算机1班', term: T2, dayOfWeek: 1, period: 1, course: '第二学期的课' }]
    const stat = mergeRows(s.timetable, rows, {
      sheet, lines: [3], inScope: inScope(s, { className: '计算机1班', term: T1 })
    })
    expect(stat).toMatchObject({ added: 1, updated: 0, skipped: 0 })
    expect(s.timetable).toHaveLength(2)
    expect(s.timetable.find(t => t.id === 'tt2').course).toBe('第二学期的课')
  })

  it('别班同一格已有课 → 也不动它', () => {
    const s = store(T1)
    s.timetable = [{ id: 'tt3', className: '计算机2班', term: T1, dayOfWeek: 1, period: 1, course: '2班的课' }]
    const stat = mergeRows(s.timetable, rows, {
      sheet, lines: [3], inScope: inScope(s, { className: '计算机1班', term: T1 })
    })
    expect(stat.added).toBe(1)
    expect(s.timetable.find(t => t.id === 'tt3').course).toBe('2班的课')
  })

  it('老课表（没有 term）落在本次这一学期里 → 覆盖它，不给它凭空多出一节', () => {
    const s = store(T1)
    s.timetable = [{ id: 'tt4', className: '计算机1班', dayOfWeek: 1, period: 1, course: '老课表里的课' }]
    const stat = mergeRows(s.timetable, rows, {
      sheet, lines: [3], inScope: inScope(s, { className: '计算机1班', term: T1 })
    })
    expect(stat).toMatchObject({ added: 0, updated: 1 })
    expect(s.timetable).toHaveLength(1)
  })

  it('预演（dryRun）不写库：跑完 store 一个字节都没变', () => {
    const s = store(T1)
    s.timetable = [{ id: 'tt1', className: '计算机1班', term: T1, dayOfWeek: 1, period: 1, course: '旧课' }]
    const before = JSON.stringify(s.timetable)
    const stat = mergeRows(s.timetable, rows, {
      sheet, dryRun: true, detail: true, lines: [3], inScope: inScope(s, { className: '计算机1班', term: T1 })
    })
    expect(stat, '预演数出来的就是真跑会发生的事').toMatchObject({ added: 0, updated: 1 })
    expect(JSON.stringify(s.timetable)).toBe(before)
  })

  it('撤销：把新增的删掉、被覆盖的还原（课表的 term 也一样撤得回去）', async () => {
    const { undoImportMerge } = await import('../src/renderer/src/utils/importRows.js')
    const s = store(T1)
    s.timetable = [{ id: 'tt1', className: '计算机1班', term: T1, dayOfWeek: 1, period: 1, course: '旧课' }]
    const stat = mergeRows(s.timetable, [...rows, { className: '计算机1班', term: T1, dayOfWeek: 2, period: 2, course: '新课' }], {
      sheet, journal: true, lines: [3, 4], inScope: inScope(s, { className: '计算机1班', term: T1 })
    })
    expect(stat).toMatchObject({ added: 1, updated: 1 })
    const back = undoImportMerge(s.timetable, stat.undo)
    expect(back).toMatchObject({ removed: 1, restored: 1, missing: 0 })
    expect(s.timetable).toHaveLength(1)
    expect(s.timetable[0].course).toBe('旧课')
  })
})

/**
 * ⑦ 心理摸排的范围：**期次**。
 *
 * 与课表的学期是同一个套路，但多一层：课表的学期是一个**字面值**（选了「2025-2026
 * 学年第一学期」，比的就是这几个字），而心理的期次是**算出来的** —— 记录上没有
 * 「期次」这一栏，它由摸排日期推（见 utils/psychPeriod.js）。
 *
 * 于是有一个只能在这里测出来的坑：期次有**两套写法**。机器用的键是 '2026-10'，
 * 印给人看的是「2026年10月」。范围里存的、比对的必须是**键**；显示时才转名
 * （`format`）。两套混用一次，`scopeMatcher` 就再也圈不中老记录 ——
 * 导一份回收表，每个铺过底的学生都凭空多出一条。下面 ③ 那条就是钉这个的。
 */
describe('⑦ 心理摸排：范围是「期次」', () => {
  const psych = DATA_SHEETS.psych
  const pscope = psych.scope

  const ps = (psychRecords = [], period = 'month') => ({
    settings: { psychPeriod: period, semesterLabel: '' },
    students: [],
    psych: psychRecords,
    classList: []
  })

  it('① 只有一栏「摸排期次」，而且必填（身份里没有期次，全靠它圈住）', () => {
    expect(pscope.map(f => f.key)).toEqual(['period'])
    expect(pscope[0].required).toBe(true)
    expect(pscope[0].label).toBe('摸排期次')
  })

  it('② 老记录没有期次这一栏 → 由**摸排日期**算出来（读时回落，不做数据迁移）', () => {
    const hit = scopeMatcher(pscope, { period: '2026-10' }, ps())
    expect(hit({ date: '2026-10-08' }), '十月的记录算在十月这一期').toBe(true)
    expect(hit({ date: '2026-09-30' }), '九月的记录不该被十月这一次动到').toBe(false)
    expect(hit({ date: '' }), '没有日期的记录不属于任何一期').toBe(false)
  })

  it('③ 比对的是**键**不是显示名（混用的话一条老记录都圈不进来）', () => {
    const recs = [{ date: '2026-10-08' }, { date: '2026-09-30' }]
    // 传键 → 圈中一条
    expect(countInScope(recs, pscope, { period: '2026-10' }, ps(recs))).toBe(1)
    // 传显示名 → 一条都圈不中（这正是实现里写错时的样子：看着像功能没生效，
    // 其实是每个学生都被当成"这一期还没摸过"，导一次多一条）
    expect(countInScope(recs, pscope, { period: '2026年10月' }, ps(recs))).toBe(0)
  })

  it('④ 按周时同样成立（换一个粒度，回落的算法跟着换）', () => {
    const hit = scopeMatcher(pscope, { period: '2026-10-05' }, ps([], 'week'))
    expect(hit({ date: '2026-10-08' })).toBe(true)
    expect(hit({ date: '2026-10-12' })).toBe(false)
  })

  it('⑤ 给人看的时候转成名，三处显示共用同一个 format', () => {
    const s = ps()
    expect(scopeSummary(pscope, { period: '2026-10' }, s)).toBe('2026年10月')
    expect(scopeLabel(pscope[0], '2026-10', s), '下拉里的选项也要印这个名').toBe('2026年10月')
  })

  it('⑥ 没写 format 的表（课表）原样返回 —— 行为与以前逐字相同', () => {
    expect(scopeLabel(scope[1], T1, store(T1))).toBe(T1)
    expect(scopeLabel(scope[1], '', store(T1))).toBe('')
  })

  it('⑦ 注值：期次键注进每一行（记录上不留这一栏，由 normalize 消费掉）', () => {
    const out = applyScope(
      [{ studentName: '张三' }, { studentName: '李四' }], [2, 3],
      pscope, { period: '2026-10' }, ps()
    )
    expect(out.errors).toEqual([])
    expect(out.rows.every(r => r.period === '2026-10')).toBe(true)
  })

  it('⑧ 选项按 store 现算：本期排最前，其余是数据里出现过的期次（从近到远）', () => {
    const opts = scopeOptions(pscope, ps([{ date: '2026-09-01' }, { date: '2026-08-20' }]))
    // 不写死"今天是哪一期"：本期永远在第 0 位，后面跟着数据里的那几期
    expect(opts.period[0]).toMatch(/^\d{4}-\d{2}$/)
    expect(opts.period).toContain('2026-09')
    expect(opts.period).toContain('2026-08')
    expect(opts.period.indexOf('2026-09')).toBeLessThan(opts.period.indexOf('2026-08'))
    expect(opts.period.every(k => k)).toBe(true)
  })
})
