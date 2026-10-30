import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')

describe('考勤周热力图', () => {
  const view = read('src/renderer/src/views/Attendance.vue')

  it('首屏提供按星期与节次聚合的热力图和文字结论', () => {
    expect(view).toContain('const heatGrid = computed')
    expect(view).toContain('class="attend-heat-grid"')
    expect(view).toContain('const heatInsight = computed')
    expect(view).toContain('异常最集中')
  })

  it('热力格同时显示数字并可打开异常名单', () => {
    expect(view).toContain('attend-heat-cell__count')
    expect(view).toContain('@click="openHeatCell(row, day)"')
    expect(view).toContain('function openHeatCell')
    expect(view).toContain('lessonDialogRecords.value')
  })

  it('B-25：热力图与班级考勤课表合并为同一张网格', () => {
    expect(view).toContain('attendance-board')
    expect(view).toContain('schedule-cell__heat')
    expect(view).toMatch(/is-heat-\$\{heatLevel/)
    expect(view).not.toContain('class="attend-heat-card"')
  })
})
