import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')

describe('谈心谈话首屏跟进视图', () => {
  const view = read('src/renderer/src/views/Talks.vue')

  it('按学生聚合最近谈话与回访状态，班级卡降为后续浏览入口', () => {
    expect(view).toContain('const followupRows = computed')
    expect(view).toContain('class="talk-followup-board"')
    expect(view).toContain('最近谈话')
    expect(view).toContain('按班级浏览')
  })

  it('点击学生直接打开其谈话时间线', () => {
    expect(view).toContain('@open="openStudent(row.studentName)"')
  })
})
