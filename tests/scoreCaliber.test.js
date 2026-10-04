import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { computeScoreStats, avgOfStudents } from '../src/renderer/src/utils/scoreStats.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 成绩口径收敛（模块 C）
 *
 * 验收标准：AI 问成绩时给出的「学分加权平均分」必须与成绩管理 / 档案抽屉
 * 读的是**同一个口径** —— 两者一旦各写一份"每科最新 / 加权"，
 * 就会复现历史上"平均分 78 却排在全班倒数"那类自相矛盾。
 *
 * ── 这份用例的第一版钉错了东西 ──────────────────────────────────
 * 它原来断言 `AI 的数 == computeScoreStats(全部成绩记录).avg`。那一版测试是**绿的**，
 * 而它保护的正是一个错口径：computeScoreStats 是**给一个学生**用的函数
 * （只按科目分组取最新），把整个班的记录丢进去，跨学生的同一科目会被并成一条，
 * 于是"全班加权平均分"实际只统计了每科最新那一条记录 —— 等于某个学生的成绩。
 *
 * 现在钉的是**正确的两步口径**：先按学生各算各的学分加权均分，再对人均分取简单平均
 * （成绩页 academicAvg 就是这么算的）。谁把它改回"整组丢进 computeScoreStats"，
 * 这份用例立刻红。
 *
 * 假数据里那四个人正好是活证据（每个学生一条记录，李四与王芳都考「数据结构」）：
 *   张伟 高等数学（一）78.5 / 丁一 大学英语（二）52 / 李四 数据结构 91 / 王芳 数据结构 66
 *   正确（按人分组）：(78.5 + 52 + 91 + 66) / 4 = 71.875 → 71.9
 *   旧写法（整组按科目取最新）：李四和王芳的「数据结构」被并成一条（只剩 66），
 *                               (78.5 + 52 + 66) / 3 = 65.5
 * 差的 6.4 分不是取整误差 —— 是**李四的 91 分整条从班级均分里消失了**，
 * 一个四人的班按三个人算。这正是旧用例断言 65.5 时保护下来的东西。
 */
describe('成绩口径收敛（模块 C）', () => {
  it('AI 的学分加权平均分 = 先按人分组再取平均（不是整组丢进 computeScoreStats）', () => {
    const store = makeStore()
    const r = answerQuestion('班里的成绩情况怎么样', store, {})
    const expected = avgOfStudents(store.scores)

    expect(r.text).toContain('学分加权平均分')
    const got = parseFloat(r.text.match(/学分加权平均分 ([\d.]+)/)[1])
    expect(got).toBeCloseTo(expected, 1)
  })

  it('多学生记录下，群体均分 ≠ 整组丢进 computeScoreStats（旧口径会互相覆盖）', () => {
    // 两人两科，数据在 fixtures/aiStore.js 里。这条断言的意义不是"两个数不同"，
    // 而是"整组丢进去"这个写法**证明性地**算错：它只留下来自两个不同学生的两条记录。
    const store = makeStore()
    const all = store.scores
    const perStudent = avgOfStudents(all)
    const wrongWay = computeScoreStats(all).avg

    expect(perStudent).not.toBeNull()
    expect(wrongWay).not.toBeNull()
    expect(perStudent).not.toBeCloseTo(wrongWay, 1)

    // 单看某一个学生时两边必须相等：口径分歧只在"跨学生"这一步上
    const one = all.filter(s => s.studentName === all[0].studentName)
    expect(avgOfStudents(one)).toBeCloseTo(computeScoreStats(one).avg, 1)
  })

  it('未筛条件下成绩概览仍含加权平均分（不因没筛选而缺行）', () => {
    const store = makeStore()
    const r = answerQuestion('成绩', store, {})
    expect(r.text).toContain('学分加权平均分')
  })
})
