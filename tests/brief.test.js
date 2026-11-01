/**
 * AI 工作简报（任务 4）：brief 意图 —— 时段可选、多域汇总
 *
 * 三组用例：
 *   ① 意图路由 —— "工作简报/周报"进 brief，"工作总结"仍进 summary
 *   ② 时段过滤 —— 本周/上月/默认本月，记录按时段进出
 *   ③ 数字核对 —— 谈话/考勤/任务/预警数字与 fixture 一致
 */

import { describe, it, expect } from 'vitest'
import { makeStore, MONTH } from './fixtures/aiStore'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'

function brief(store, q) {
  return answerQuestion(q, store)
}

describe('brief 意图路由', () => {
  it('「工作简报」命中 brief 意图', () => {
    const ans = brief(makeStore(), '工作简报')
    expect(ans.id).toBe('brief')
    expect(ans.text).toContain('工作简报')
  })

  it('「本周工作简报」时段带"本周"', () => {
    const ans = brief(makeStore(), '本周工作简报')
    expect(ans.id).toBe('brief')
    expect(ans.text).toContain('本周')
  })

  it('「上月工作简报」时段带"上个月"', () => {
    const ans = brief(makeStore(), '上月工作简报')
    expect(ans.id).toBe('brief')
    expect(ans.text).toContain('上个月')
  })

  it('「工作总结」走 worksummary（P0-1 新增的具体意图，不再落入 broad 的 summary）', () => {
    const ans = brief(makeStore(), '工作总结')
    expect(ans.id).toBe('worksummary')
  })

  it('没有学生档案时给空态', () => {
    const ans = brief(makeStore({ students: [] }), '工作简报')
    expect(ans.id).toBe('brief')
    expect(ans.isEmpty).toBe(true)
  })
})

describe('brief 时段过滤', () => {
  it('默认本月：只算本月内的谈话（fixture 本月 2 条、上月 1 条）', () => {
    const ans = brief(makeStore(), '工作简报')
    expect(ans.text).toContain('谈话 2 人次')
    expect(ans.text).toContain('覆盖 2 名学生')
  })

  it('上月：只算上月的谈话', () => {
    const store = makeStore()
    // 显式构造上月记录（dayOffset 在月初会跨月，不能用来造"必然在上月"的日期）
    const prevMonth = new Date()
    prevMonth.setDate(1)
    prevMonth.setMonth(prevMonth.getMonth() - 1)
    const prevMonthStr = `${prevMonth.getFullYear()}-${String(prevMonth.getMonth() + 1).padStart(2, '0')}`
    store.talks.push(
      { id: 't4', studentName: '王芳', date: `${prevMonthStr}-15`, followUp: false },
      { id: 't5', studentName: '李四', date: `${prevMonthStr}-18`, followUp: false }
    )
    const ans = brief(store, '上月工作简报')
    expect(ans.text).toContain('上个月')
    // fixture 固定有 1 条上月谈话（t3）+ 本用例补的 2 条 = 3
    expect(ans.text).toContain('谈话 3 人次')
  })

  it('考勤异常按时段计数（fixture 本月缺勤 3 条）', () => {
    const ans = brief(makeStore(), '工作简报')
    expect(ans.text).toContain('考勤异常 3 人次')
    expect(ans.text).toContain('缺勤 3')
  })

  it('任务完成/逾期数字与 taskStats 口径一致', () => {
    const ans = brief(makeStore(), '工作简报')
    // fixture：3 项任务（todo/doing/done），1 项逾期（dueDate 已过）
    expect(ans.text).toContain('工作任务共 3 项')
    expect(ans.text).toContain('已完成 1 项')
    expect(ans.text).toContain('未完成 2 项')
    expect(ans.text).toContain('逾期 1 项')
  })

  it('预警与重点关注是当前在档口径', () => {
    const ans = brief(makeStore(), '工作简报')
    // fixture：预警中 1 条（丁一），一级重点关注 1 人（张伟 L1）
    expect(ans.text).toContain('学业预警中 1 条')
    expect(ans.text).toContain('一级重点关注 1 人')
  })

  it('时段内家长联系/处分/荣誉进入新记录行', () => {
    // fixture 的处分/荣誉无日期字段（页面录入确实可能不填）——这里补上本月日期，
    // 验证"有日期就按时段计、没日期不硬凑"的行为
    const store = makeStore({
      pcontact: [{ id: 'pc-month', studentName: '丁一', way: '电话', date: `${MONTH}-02` }],
      discipline: [{ id: 'di1', studentName: '李四', type: '警告', reason: '旷课', date: `${MONTH}-03` }],
      honor: [{ id: 'ho1', studentName: '王芳', title: '三好学生', date: `${MONTH}-05` }]
    })
    const ans = brief(store, '工作简报')
    expect(ans.text).toContain('家长联系 1 次')
    expect(ans.text).toContain('处分记录 1 条')
    expect(ans.text).toContain('荣誉奖励 1 项')
  })

  it('无日期字段的处分/荣誉不计入时段新记录（不硬凑）', () => {
    const ans = brief(makeStore(), '工作简报')
    expect(ans.text).not.toContain('处分记录')
    expect(ans.text).not.toContain('荣誉奖励')
  })

  it('简报是纯数字结论，可送叙述层', () => {
    const ans = brief(makeStore(), '工作简报')
    expect(ans.narratable).toBe(true)
    expect(ans.containsNames).toBe(false)
  })
})

describe('worksummary 意图（P0-1 工作总结）', () => {
  it('「本月工作总结」命中 worksummary 且时段为本月', () => {
    const ans = brief(makeStore(), '本月工作总结')
    expect(ans.id).toBe('worksummary')
    expect(ans.text).toContain('本月')
    expect(ans.text).toContain('工作总结')
  })

  it('「工作重点」命中 worksummary', () => {
    expect(brief(makeStore(), '下一步工作重点有哪些').id).toBe('worksummary')
  })

  it('聚合数字与 fixture 一致（谈话/考勤/任务/预警/班会）', () => {
    const ans = brief(makeStore(), '工作总结')
    expect(ans.text).toContain('谈心谈话 2 人次')
    expect(ans.text).toContain('考勤异常 3 人次')
    expect(ans.text).toContain('缺勤 3')
    expect(ans.text).toContain('工作任务 3 项')
    // 预警那行以前是「学业预警中 1 条」（按 status 数）—— 与首页面板的
    // 「黄色预警 I 人次、红色预警 J 人次」（按 failCredits 推）是两套口径，
    // 已统一到面板那一套（审查 D5）。数字级的一致由
    // tests/workSummarySync.test.js 对着两条产物核，这里只管这一行还在、
    // 且不再是"处理状态"那套说法。
    expect(ans.text).toContain('学业预警：')
    expect(ans.text).not.toContain('学业预警中')
  })

  it('工作总结是纯数字结论，可送叙述层', () => {
    const ans = brief(makeStore(), '工作总结')
    expect(ans.narratable).toBe(true)
    expect(ans.containsNames).toBe(false)
  })
})
