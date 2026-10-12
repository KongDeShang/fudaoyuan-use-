// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { INTENT_IDS, INTENT_TITLES } from '../src/renderer/src/utils/ai/answer.js'

/**
 * 能力边界（2.3.1 · P3）：AI 助手欢迎块的「我能做什么」由 INTENT_TITLES 生成。
 * 这张表必须与意图表同源 —— 加新意图时清单自动多一项，
 * 不能出现"标了能答却答不出"或"能答却没展示"的静默缺口。
 */

describe('INTENT_TITLES（能力清单与意图表同源）', () => {
  it('有内容，且与 INTENT_IDS 一一对应', () => {
    expect(INTENT_TITLES.length).toBeGreaterThan(10)
    expect(INTENT_TITLES.length).toBe(INTENT_IDS.length)
  })

  it('关键域都在清单里（学生/成绩/考勤/谈话/预警/待办/总结/简报）', () => {
    const t = INTENT_TITLES.join('、')
    expect(t).toContain('学生档案筛选')
    expect(t).toContain('成绩分布')
    expect(t).toContain('考勤情况')
    expect(t).toContain('谈话与回访')
    expect(t).toContain('学业预警')
    expect(t).toContain('待办任务')
    expect(t).toContain('工作总结')
    expect(t).toContain('工作简报')
  })

  it('每条都是能直接展示的用户话术（不是 id）', () => {
    for (const title of INTENT_TITLES) {
      expect(typeof title).toBe('string')
      expect(title.length).toBeGreaterThanOrEqual(2)
      // 不该出现工程 id（students/scores/…）
      expect(title).not.toMatch(/^[a-z]+$/)
    }
  })
})
