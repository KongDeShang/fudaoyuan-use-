import { describe, it, expect } from 'vitest'
import { taskAgenda, AGENDA_LATER_LIMIT } from '../src/renderer/src/utils/taskAgenda.js'

/**
 * 任务页右侧议程的分桶（批次 F）。
 *
 * 与日历同一批 store.node / store.tasks，所以这里的判据直接复用 scheduleNode /
 * taskStats 的既有口径（跨日 / 逾期 / 未排期），本文件只验"分桶对不对"。
 */

const node = (o) => ({ id: 'n1', title: '日程', category: '学校活动', startDate: '', endDate: '', notes: '', ...o })
const task = (o) => ({ id: 't1', title: '备忘', status: 'todo', priority: 'P1', dueDate: '', ...o })

const titles = (items) => items.map(i => i.title)

describe('taskAgenda：四桶', () => {
  it('空数据 → 四桶全空', () => {
    const a = taskAgenda({ selectedDate: '2026-10-15' })
    expect(a.selectedDay).toEqual([])
    expect(a.nextSevenDays).toEqual([])
    expect(a.later).toEqual([])
    expect(a.unscheduled).toEqual([])
  })

  it('选中日：单天日程、跨日日程、当天/逾期备忘都进来，且跨日日程不重复进"未来 7 天"', () => {
    const a = taskAgenda({
      nodes: [
        node({ id: 'a', title: '单天', startDate: '2026-10-15', endDate: '2026-10-15' }),
        node({ id: 'b', title: '跨日', startDate: '2026-10-14', endDate: '2026-10-18' })
      ],
      tasks: [
        task({ id: 'm1', title: '当天备忘', dueDate: '2026-10-15' }),
        task({ id: 'm2', title: '逾期备忘', dueDate: '2026-10-10' })
      ],
      selectedDate: '2026-10-15',
      todayStr: '2026-10-15'
    })
    expect(titles(a.selectedDay).sort()).toEqual(['单天', '当天备忘', '跨日', '逾期备忘'].sort())
    expect(a.nextSevenDays.flatMap(g => g.items).map(i => i.title)).not.toContain('跨日')
  })

  it('无开始日的日程进 unscheduled，不进未来 7 天', () => {
    const a = taskAgenda({
      nodes: [node({ id: 'u', title: '待排期', startDate: '', endDate: '' })],
      selectedDate: '2026-10-15'
    })
    expect(titles(a.unscheduled)).toEqual(['待排期'])
    expect(a.nextSevenDays).toEqual([])
  })

  it('未来 7 天按日期分组升序，之后 7 天的进 later', () => {
    const a = taskAgenda({
      nodes: [
        node({ id: 'd1', title: '第3天', startDate: '2026-10-18', endDate: '2026-10-18' }),
        node({ id: 'd2', title: '第1天', startDate: '2026-10-16', endDate: '2026-10-16' }),
        node({ id: 'd3', title: '更远', startDate: '2026-11-01', endDate: '2026-11-01' })
      ],
      selectedDate: '2026-10-15'
    })
    expect(a.nextSevenDays.map(g => g.date)).toEqual(['2026-10-16', '2026-10-18'])
    expect(titles(a.nextSevenDays[0].items)).toEqual(['第1天'])
    expect(titles(a.later)).toEqual(['更远'])
  })

  it('未来 7 天的窗口是从次日开始数的 AGENDA_NEAR_DAYS 天', () => {
    const inside = taskAgenda({
      nodes: [node({ id: 'x', title: '边界', startDate: '2026-10-22', endDate: '2026-10-22' })],
      selectedDate: '2026-10-15'
    })
    expect(titles(inside.nextSevenDays.flatMap(g => g.items))).toContain('边界')

    const outside = taskAgenda({
      nodes: [node({ id: 'y', title: '出界', startDate: '2026-10-23', endDate: '2026-10-23' })],
      selectedDate: '2026-10-15'
    })
    expect(titles(outside.later)).toContain('出界')
  })

  it('分类筛选同时作用于 agenda（与日历同一份筛选）', () => {
    const a = taskAgenda({
      nodes: [
        node({ id: 'a', title: '班会', category: '班会', startDate: '2026-10-15', endDate: '2026-10-15' }),
        node({ id: 'b', title: '考试', category: '考试', startDate: '2026-10-15', endDate: '2026-10-15' })
      ],
      selectedDate: '2026-10-15',
      category: '班会'
    })
    expect(titles(a.selectedDay)).toEqual(['班会'])
  })

  it('later 默认限量 AGENDA_LATER_LIMIT，可显式覆盖', () => {
    const many = Array.from({ length: AGENDA_LATER_LIMIT + 3 }, (_, i) =>
      node({ id: `f${i}`, title: `远${i}`, startDate: '2026-12-01', endDate: '2026-12-01' })
    )
    const a = taskAgenda({ nodes: many, selectedDate: '2026-10-15' })
    expect(a.later).toHaveLength(AGENDA_LATER_LIMIT)

    const limited = taskAgenda({ nodes: many, selectedDate: '2026-10-15', laterLimit: 2 })
    expect(limited.later).toHaveLength(2)
  })

  it('已过去的日程不进议程（不误当未来事项）', () => {
    const a = taskAgenda({
      nodes: [node({ id: 'p', title: '过去', startDate: '2026-10-01', endDate: '2026-10-02' })],
      selectedDate: '2026-10-15'
    })
    expect(a.selectedDay).toEqual([])
    expect(a.nextSevenDays).toEqual([])
    expect(a.later).toEqual([])
    expect(a.unscheduled).toEqual([])
  })
})
