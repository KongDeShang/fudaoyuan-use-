import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')
const has = rel => existsSync(new URL(rel, root))

describe('班级入口边界', () => {
  const CARD_PAGES = [
    'Discipline',
    'Warnhelp',
    'Psych',
    'Finance',
    'Honor',
    'Comp',
    'Org',
    'Meeting',
    'Party',
    'Alumni'
  ]

  it('只有班级/分组是主对象的页面使用 ClassCard', () => {
    for (const page of CARD_PAGES) {
      expect(read(`src/renderer/src/views/${page}.vue`), `${page} 应使用 ClassCard`).toContain('<ClassCard')
    }
    expect(read('src/renderer/src/views/Students.vue')).not.toContain('<ClassCard')
  })

  it('奖项、等级、职务、时间节点等非班级对象使用 group 变体', () => {
    for (const page of ['Psych', 'Finance', 'Honor', 'Comp', 'Org']) {
      expect(read(`src/renderer/src/views/${page}.vue`), `${page} 的通用分组必须是 group`).toContain("variant: 'group'")
    }
  })

  it('学生页复用全局班级上下文和紧凑班级导航', () => {
    const students = read('src/renderer/src/views/Students.vue')
    expect(students).toContain('useWorkspaceContext')
    expect(students).toContain('students-class-rail')
    expect(students).not.toContain('ClassScopeBar')
  })
})

describe('记录卡复用门槛', () => {
  it('当前候选场景不足以抽共享 RecordCard，不保留半成品组件', () => {
    expect(has('src/renderer/src/components/record/RecordCard.vue')).toBe(false)
  })
})
