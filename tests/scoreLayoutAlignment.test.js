import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const scores = readFileSync(new URL('../src/renderer/src/views/Scores.vue', import.meta.url), 'utf8')
const nav = readFileSync(new URL('../src/renderer/src/components/scores/ScoreClassNav.vue', import.meta.url), 'utf8')

describe('成绩管理三种视图与课程视图对齐', () => {
  it('学业、综测、绩点都使用左侧班级导航', () => {
    expect(scores).toContain("import ScoreClassNav from '../components/scores/ScoreClassNav.vue'")
    expect(scores.match(/<ScoreClassNav/g)?.length).toBe(3)
    expect(scores).toContain(':items="academicNavItems"')
    expect(scores).toContain(':items="zongceNavItems"')
    expect(scores).toContain(':items="gpaNavItems"')
  })

  it('右侧保留排名表，不再铺班级卡片墙', () => {
    expect(scores).not.toContain('<ClassCard')
    expect(scores).not.toContain('<ClassGrid')
    expect(scores).toContain('class="score-master__panel"')
    expect(scores).toMatch(/classAcademicRanks[\s\S]*?排名/)
    expect(scores).toContain('classGpaRanks')
    expect(scores).toContain('classZongceRanks')
  })

  it('左侧同时保留专业排名入口', () => {
    expect(nav).toContain('专业排名')
    expect(nav).toContain("@click=\"$emit('select-major')\"")
  })
})
