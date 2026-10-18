import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../src/renderer/src/${path}`, import.meta.url), 'utf8')

describe('动作层级：页头一个主操作，危险操作收进更多', () => {
  it('学生页：页头保留添加/导入，对比与导出收进更多；删除进行内更多', () => {
    const src = read('views/Students.vue')
    expect(src).toContain('student-bulk-bar')
    expect(src).toContain('onHeaderMore')
    expect(src).toContain('<RowMore')
    expect(src).toContain('<el-dropdown-item command="delete">删除学生</el-dropdown-item>')
    expect(src).not.toContain('>对比所选（{{ compareSel.length }}）</el-button>')
  })

  it('谈话页：筛选收进弹层，导出/导入/模板收进更多，删除进行内更多', () => {
    const src = read('views/Talks.vue')
    expect(src).toContain('talk-filter-pop')
    expect(src).toContain('onHeaderMore')
    expect(src).toContain('<RowMore')
    expect(src).toContain('<el-dropdown-item command="delete">删除记录</el-dropdown-item>')
  })

  it('任务页：备忘录筛选收进弹层，日程/模板删除进行内更多', () => {
    const src = read('views/Tasks.vue')
    expect(src).toContain('task-filter-pop')
    expect(src).toContain('taskFilterCount')
    expect(src).toContain('<RowMore')
    expect(src).toContain('onAgendaMore')
    expect(src).toContain('onScheduleMore')
    expect(src).toContain('onRoutineMore')
  })

  it('共享的更多按钮只有一个实现，避免三页各写一套', () => {
    const rowMore = read('components/common/RowMore.vue')
    expect(rowMore).toContain("defineProps")
    expect(rowMore).toContain("defineEmits(['command'])")
  })
})
