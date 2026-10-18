import { describe, it, expect } from 'vitest'
import {
  ROUTINE_SEED,
  SEMESTER_WEEKS,
  addRoutine,
  generateRoutineNodes,
  isDefaultRoutine,
  removeRoutine,
  routinesCustomized,
  routinesInTerm,
  routinesOf,
  routineDate,
  routineDateText,
  routineGenerated,
  termWindow,
  updateRoutine
} from '../src/renderer/src/utils/taskRoutines.js'
import { TERM_RULES, addDays } from '../src/renderer/src/utils/dates.js'

/**
 * 例行清单：每学期都要做的那几件事。
 *
 * 这一页"没多大用"的根解就在这儿 —— 原先日历里只有"自己想起来才建"的日程，
 * 于是常年空着。下面钉两件事：**学期区间是怎么算出来的**（四层退路，不许编），
 * 以及**一键生成时什么该生成、什么该跳过**（重复点不能变成两条一样的日程）。
 */

const AUTUMN = termWindow({}, '2026-10-08')      // 2026-08-31 ~ 2027-02-14
const SPRING = termWindow({}, '2027-03-01')      // 2027-02-15 ~ 2027-08-29

describe('termWindow —— 本学期是哪一段', () => {
  it('今天落在校历表的某一学期里 → 就用那个学期', () => {
    expect(AUTUMN).toEqual({
      ok: true, term: '2026-2027学年第一学期',
      start: '2026-08-31', end: '2027-02-14', source: 'today'
    })
  })

  it('区间来自 utils/dates.js 的校历表，不是这里另算的一份', () => {
    const rule = TERM_RULES.find(r => r.term === AUTUMN.term)
    expect([AUTUMN.start, AUTUMN.end]).toEqual([rule.start, rule.end])
  })

  it('今天在校历表之外（比如两年后）→ 如实说取不到，不硬编一个学期', () => {
    // 给一个错的区间，用户按它生成一整轮日程，比什么都不生成坏得多
    expect(termWindow({}, '2030-05-05')).toEqual({ ok: false, term: '', start: '', end: '', source: '' })
  })

  it('退路②：今天放假了，但设置里选的学期能对上校历表', () => {
    const w = termWindow({ semesterLabel: '2025-2026学年第二学期' }, '2030-05-05')
    expect(w.source).toBe('label')
    expect(w.term).toBe('2025-2026学年第二学期')
  })

  it('退路③：设置里填了开学日 → 那一天起 20 周', () => {
    const w = termWindow({ semesterStart: '2026-09-01' }, '2030-05-05')
    expect(w.source).toBe('start')
    expect(w.start).toBe('2026-09-01')
    expect(w.end).toBe(addDays('2026-09-01', SEMESTER_WEEKS * 7 - 1))
    expect(w.end).toBe('2027-01-18')
  })

  it('退路③不认看着像日期的坏值（2026-02-30 不是一天）', () => {
    expect(termWindow({ semesterStart: '2026-02-30' }, '2030-05-05').ok).toBe(false)
    expect(termWindow({ semesterStart: '下周' }, '2030-05-05').ok).toBe(false)
  })

  it('优先顺序：今天 > 设置里的学期名 > 设置里的开学日', () => {
    // 三条都说得出一个区间时，按今天的日期算最贴近现实
    const w = termWindow({ semesterLabel: '2025-2026学年第二学期', semesterStart: '2020-01-01' }, '2026-10-08')
    expect(w.source).toBe('today')
    expect(w.term).toBe('2026-2027学年第一学期')
  })

  it('settings 缺失（首次启动）也不抛', () => {
    expect(() => termWindow(undefined, '2026-10-08')).not.toThrow()
    expect(termWindow(null, '2026-10-08').ok).toBe(true)
  })
})

describe('routineDate —— 这条例行事项落在本学期哪天', () => {
  it('秋季学期跨年：1 月 10 日算到**次年**', () => {
    // 清单里不写"哪个学期"，靠区间现算（少一个字段就少一处能填错）
    expect(routineDate({ month: 9, day: 1 }, AUTUMN)).toBe('2026-09-01')
    expect(routineDate({ month: 1, day: 10 }, AUTUMN)).toBe('2027-01-10')
  })

  it('落在学期之外 → 空串（学期末的 5 月的事不属于秋季学期）', () => {
    expect(routineDate({ month: 5, day: 10 }, AUTUMN)).toBe('')
    expect(routineDate({ month: 9, day: 1 }, SPRING)).toBe('')
  })

  it('同一个"月/日"在两个学期里各算各的', () => {
    expect(routineDate({ month: 2, day: 26 }, AUTUMN)).toBe('')          // 2/26 在秋季学期之后
    expect(routineDate({ month: 2, day: 26 }, SPRING)).toBe('2027-02-26')
  })

  it('不存在的日期不生成（2 月 30 日）', () => {
    expect(routineDate({ month: 2, day: 30 }, AUTUMN)).toBe('')
    expect(routineDate({ month: 2, day: 29 }, SPRING)).toBe('')          // 2027 不是闰年
  })

  it('月份/日期越界 → 空串', () => {
    expect(routineDate({ month: 0, day: 1 }, AUTUMN)).toBe('')
    expect(routineDate({ month: 13, day: 1 }, AUTUMN)).toBe('')
    expect(routineDate({ month: 9, day: 0 }, AUTUMN)).toBe('')
    expect(routineDate({ month: 9, day: 32 }, AUTUMN)).toBe('')
  })

  it('学期取不到时一律空串（不猜）', () => {
    expect(routineDate({ month: 9, day: 1 }, { ok: false })).toBe('')
    expect(routineDate(null, AUTUMN)).toBe('')
    expect(routineDate({ month: 9, day: 1 }, null)).toBe('')
  })
})

describe('routinesInTerm', () => {
  it('秋季学期 8 条、春季学期 5 条，各带自己的日期', () => {
    expect(routinesInTerm(ROUTINE_SEED, AUTUMN)).toHaveLength(8)
    expect(routinesInTerm(ROUTINE_SEED, SPRING)).toHaveLength(5)
  })

  it('每一条都是 {routine, date}，date 落在学期区间里', () => {
    for (const x of routinesInTerm(ROUTINE_SEED, AUTUMN)) {
      expect(x.routine.title).toBeTruthy()
      expect(x.date >= AUTUMN.start && x.date <= AUTUMN.end).toBe(true)
    }
  })

  it('非数组入参 → 空数组，不抛', () => {
    expect(routinesInTerm(null, AUTUMN)).toEqual([])
    expect(routinesInTerm(undefined, AUTUMN)).toEqual([])
  })
})

describe('generateRoutineNodes —— 一键生成本学期日程', () => {
  it('生成的都是**一天**的日程，分类与备注跟着清单走', () => {
    const { nodes, skipped } = generateRoutineNodes(ROUTINE_SEED, AUTUMN, [])
    expect(skipped).toBe(0)
    expect(nodes).toHaveLength(8)
    for (const n of nodes) {
      expect(n.id).toMatch(/^node_/)
      expect(n.title).toBeTruthy()
      expect(n.startDate).toBe(n.endDate)
      expect(n.category).toBeTruthy()
    }
    const open = nodes.find(n => n.title === '开学报到与第一次班会')
    expect(open).toMatchObject({ startDate: '2026-09-01', category: '班会' })
    expect(open.notes).toContain('清点返校人数')
  })

  it('已经在日历里的（同名同一天）跳过 —— 点两次不会变成两条一样的日程', () => {
    const first = generateRoutineNodes(ROUTINE_SEED, AUTUMN, []).nodes
    const second = generateRoutineNodes(ROUTINE_SEED, AUTUMN, first)
    expect(second.nodes).toEqual([])
    expect(second.skipped).toBe(8)
  })

  it('用户手工建过同名同一天的那一条也算已存在', () => {
    const existing = [{ id: 'node_mine', title: '开学报到与第一次班会', startDate: '2026-09-01' }]
    const { nodes, skipped } = generateRoutineNodes(ROUTINE_SEED, AUTUMN, existing)
    expect(skipped).toBe(1)
    expect(nodes.map(n => n.title)).not.toContain('开学报到与第一次班会')
    expect(nodes).toHaveLength(7)
  })

  it('老记录（只有 date）也认得出重复，不会生成第二份', () => {
    const existing = [{ id: 'node_old', title: '开学报到与第一次班会', date: '2026-09-01' }]
    expect(generateRoutineNodes(ROUTINE_SEED, AUTUMN, existing).skipped).toBe(1)
  })

  it('标题空白的清单项直接跳过，也不算进"跳过数"（跳过数是跟已有日程重了）', () => {
    const list = [{ id: 'x', title: '   ', category: '班会', month: 9, day: 1 }]
    expect(generateRoutineNodes(list, AUTUMN, [])).toEqual({ nodes: [], skipped: 0 })
  })

  it('学期取不到 → 什么都不生成（也不提示"跳过"）', () => {
    expect(generateRoutineNodes(ROUTINE_SEED, { ok: false }, [])).toEqual({ nodes: [], skipped: 0 })
  })

  it('生成的日程 id 互不相同', () => {
    const { nodes } = generateRoutineNodes(ROUTINE_SEED, AUTUMN, [])
    expect(new Set(nodes.map(n => n.id)).size).toBe(nodes.length)
  })

  it('生成的日程能被 nodeWithinRange 认出来（与日历用的是同一套读法）', () => {
    const { nodes } = generateRoutineNodes(ROUTINE_SEED, AUTUMN, [])
    // 这里只钉住"它是一条正常的日程记录"：字段名与 store.node 里的一致
    for (const n of nodes) {
      expect(Object.keys(n).sort()).toEqual(['category', 'endDate', 'id', 'notes', 'startDate', 'title'])
    }
  })
})

describe('清单的增 / 改 / 删：返回新数组', () => {
  const list = [
    { id: 'a', title: '甲', month: 9, day: 1 },
    { id: 'b', title: '乙', month: 10, day: 1 }
  ]

  it('新增接在末尾，并补一个 id', () => {
    const next = addRoutine(list, { title: '丙', month: 11, day: 1 })
    expect(next).toHaveLength(3)
    expect(next[2].title).toBe('丙')
    expect(next[2].id).toMatch(/^rtn_/)
  })

  it('改动只落在目标那一条上', () => {
    const next = updateRoutine(list, 'b', { title: '乙改', day: 15 })
    expect(next[1]).toMatchObject({ id: 'b', title: '乙改', day: 15, month: 10 })
    expect(next[0]).toBe(list[0])   // 没动的那条还是同一个对象
  })

  it('移除按 id 走', () => {
    expect(removeRoutine(list, 'a').map(r => r.id)).toEqual(['b'])
    expect(removeRoutine(list, '不存在的').map(r => r.id)).toEqual(['a', 'b'])
  })

  it('三个函数都**不改**传进来的那份（改了就地改，页面很容易漏标脏）', () => {
    const snapshot = JSON.stringify(list)
    addRoutine(list, { title: '丙', month: 11, day: 1 })
    updateRoutine(list, 'a', { title: '甲改' })
    removeRoutine(list, 'a')
    expect(JSON.stringify(list)).toBe(snapshot)
  })

  it('非数组入参不抛', () => {
    expect(addRoutine(null, { title: 'x' })).toHaveLength(1)
    expect(updateRoutine(null, 'a', {})).toEqual([])
    expect(removeRoutine(null, 'a')).toEqual([])
  })
})

describe('routinesOf / routinesCustomized —— 清单从哪来', () => {
  it('没改过 → 用默认清单', () => {
    expect(routinesOf({})).toBe(ROUTINE_SEED)
    expect(routinesOf(undefined)).toBe(ROUTINE_SEED)
    expect(routinesCustomized({})).toBe(false)
  })

  it('改过（哪怕删空了）→ 就用用户那份', () => {
    // 判据是"是不是一个数组"：删空也是一份有效的选择，回落到默认等于删不掉
    expect(routinesOf({ taskRoutines: [] })).toEqual([])
    expect(routinesCustomized({ taskRoutines: [] })).toBe(true)
    const mine = [{ id: 'a', title: '只留这一条', month: 9, day: 1 }]
    expect(routinesOf({ taskRoutines: mine })).toBe(mine)
  })

  it('存了个不是数组的东西 → 当作没改过（不崩）', () => {
    expect(routinesOf({ taskRoutines: 'x' })).toBe(ROUTINE_SEED)
    expect(routinesOf({ taskRoutines: null })).toBe(ROUTINE_SEED)
  })
})

describe('默认清单本身', () => {
  it('13 条，id 不重复', () => {
    expect(ROUTINE_SEED).toHaveLength(13)
    expect(new Set(ROUTINE_SEED.map(r => r.id)).size).toBe(13)
  })

  it('每条都有标题、分类、真实的月/日', () => {
    for (const r of ROUTINE_SEED) {
      expect(r.title, r.id).toBeTruthy()
      expect(r.category, r.id).toBeTruthy()
      // 用闰年参考年，2/29 也能算通过
      const days = new Date(2024, Number(r.month), 0).getDate()
      expect(Number(r.month), r.id).toBeGreaterThanOrEqual(1)
      expect(Number(r.month), r.id).toBeLessThanOrEqual(12)
      expect(Number(r.day), r.id).toBeGreaterThanOrEqual(1)
      expect(Number(r.day), r.id).toBeLessThanOrEqual(days)
    }
  })

  it('覆盖了辅导员一学年里那几件必做的事', () => {
    // 标题与分类一起看：'缴费' 这类词在分类里（标题写的是「学费住宿费缴纳情况清点」）
    const blob = ROUTINE_SEED.map(r => `${r.title}|${r.category}`).join('|')
    for (const kw of ['开学', '心理摸排', '评优', '毕业生', '离校', '缴费']) {
      expect(blob, kw).toContain(kw)
    }
  })

  it('秋季学期与春季学期都排得上（不是只写了半年）', () => {
    expect(routinesInTerm(ROUTINE_SEED, AUTUMN).length).toBeGreaterThan(3)
    expect(routinesInTerm(ROUTINE_SEED, SPRING).length).toBeGreaterThan(3)
  })

  it('日期文字：9月1日（不补零）', () => {
    expect(routineDateText({ month: 9, day: 1 })).toBe('9月1日')
    expect(routineDateText({ month: 12, day: 20 })).toBe('12月20日')
    expect(routineDateText(null)).toBe('0月0日')
  })
})

describe('routineGenerated / isDefaultRoutine —— 模板项的状态标记', () => {
  const open = ROUTINE_SEED.find(r => r.id === 'rtn_open')

  it('同名同一天的日程已经在日历里 → 已排期', () => {
    expect(routineGenerated(open, AUTUMN, [{ id: 'x', title: open.title, startDate: '2026-09-01' }])).toBe(true)
    expect(routineGenerated(open, AUTUMN, [{ id: 'x', title: open.title, date: '2026-09-01' }])).toBe(true)
  })

  it('还没生成 → 待排期', () => {
    expect(routineGenerated(open, AUTUMN, [])).toBe(false)
    expect(routineGenerated(open, AUTUMN, [{ id: 'x', title: '别的事', startDate: '2026-09-01' }])).toBe(false)
  })

  it('不在本学期 → 不算已排期（与 generateRoutineNodes 同一把尺）', () => {
    expect(routineGenerated(open, SPRING, [])).toBe(false)
  })

  it('默认模板与自定义靠 id 区分，与默认清单同源', () => {
    expect(isDefaultRoutine(ROUTINE_SEED[0])).toBe(true)
    expect(isDefaultRoutine({ id: 'rtn_custom', title: '自定义' })).toBe(false)
    expect(isDefaultRoutine(null)).toBe(false)
  })
})
