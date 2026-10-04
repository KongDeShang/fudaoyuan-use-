import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { computeScoreStats } from '../src/renderer/src/utils/scoreStats.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 成绩口径收敛（模块 C）
 *
 * 验收标准：AI 问成绩时给出的「学分加权平均分」必须与成绩管理 / 档案抽屉
 * 读的 computeScoreStats 完全一致 —— 两者一旦各写一份"每科最新 / 加权"，
 * 就会复现历史上"平均分 78 却排在全班倒数"那类自相矛盾。
 * 这里钉死：AI 输出里的加权平均分 == 同一份 scores 交给 computeScoreStats 的结果。
 */
describe('成绩口径收敛（模块 C）', () => {
  it('AI 的学分加权平均分与 computeScoreStats 同源', () => {
    const store = makeStore()
    const r = answerQuestion('班里的成绩情况怎么样', store, {})
    const expected = computeScoreStats(store.scores).avg

    expect(r.text).toContain('学分加权平均分')
    const got = parseFloat(r.text.match(/学分加权平均分 ([\d.]+)/)[1])
    expect(got).toBeCloseTo(expected, 1)
  })

  it('未筛条件下成绩概览仍含加权平均分（不因没筛选而缺行）', () => {
    const store = makeStore()
    const r = answerQuestion('成绩', store, {})
    expect(r.text).toContain('学分加权平均分')
  })
})
