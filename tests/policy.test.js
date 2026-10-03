/**
 * AI 懂制度（任务 5）：policy.js 制度知识库 + 判定函数 + answerQuestion 接入
 *
 * 三组用例：
 *   ① detectPolicyQuestion —— 制度问句路由、统计问句不抢
 *   ② judgeStudyWarning / judgePoverty —— 制度落到数据的判定
 *   ③ answerQuestion —— 端到端：制度问句拿到权威条文，统计问句仍走统计
 */

import { describe, it, expect } from 'vitest'
import {
  detectPolicyQuestion, judgeStudyWarning, judgePoverty, studyWarnRows, studyWarnLevelName
} from '../src/renderer/src/utils/ai/policy'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer'
import { makeStore } from './fixtures/aiStore'

/* ────────────────────────── ① 问句路由 ────────────────────────── */

describe('policy.detectPolicyQuestion', () => {
  it('命中学业预警制度', () => {
    const hit = detectPolicyQuestion('学业预警制度是什么')
    expect(hit).not.toBeNull()
    expect(hit.topic.id).toBe('policy-study-warn')
  })

  it('命中补考规定', () => {
    const hit = detectPolicyQuestion('正考不及格能补考吗')
    expect(hit).not.toBeNull()
    expect(hit.topic.id).toBe('policy-retest')
  })

  it('命中重修规定', () => {
    const hit = detectPolicyQuestion('什么时候可以申请重修')
    expect(hit).not.toBeNull()
    expect(hit.topic.id).toBe('policy-retake')
  })

  it('命中贫困认定（含等级）', () => {
    const hit = detectPolicyQuestion('贫困认定等级怎么分')
    expect(hit).not.toBeNull()
    expect(hit.topic.id).toBe('policy-poverty')
  })

  it('命中免修免听', () => {
    const hit = detectPolicyQuestion('免修免听需要什么条件')
    expect(hit).not.toBeNull()
    expect(hit.topic.id).toBe('policy-exempt')
  })

  it('统计问句不抢（"几个黄色预警"是查数据）', () => {
    expect(detectPolicyQuestion('班级里有几个黄色预警')).toBeNull()
  })

  it('统计问句但明确问制度时仍命中', () => {
    const hit = detectPolicyQuestion('黄色预警的标准是什么')
    expect(hit).not.toBeNull()
    expect(hit.topic.id).toBe('policy-study-warn')
  })

  it('无关问句返回 null', () => {
    expect(detectPolicyQuestion('今天天气怎么样')).toBeNull()
  })
})

/* ────────────────────────── ② 判定函数 ────────────────────────── */

describe('policy.judgeStudyWarning', () => {
  const rec = (over = {}) => ({
    subject: '高等数学', score: 55, fullScore: 100, credit: 4, examName: '', ...over
  })

  it('一学期不及格 4 学分 → 无预警', () => {
    const r = judgeStudyWarning([rec({ score: 55 })])
    expect(r.level).toBeNull()
    expect(r.failingCredits).toBe(4)
  })

  it('不及格 6 学分 → 黄色预警', () => {
    const r = judgeStudyWarning([rec({ credit: 3 }), rec({ credit: 3 })])
    expect(r.level).toBe('yellow')
  })

  it('不及格 10 学分及以上 → 红色预警', () => {
    const r = judgeStudyWarning([rec({ credit: 4 }), rec({ credit: 6 })])
    expect(r.level).toBe('red')
  })

  it('补考/重修轮次不计入（制度：不含重修）', () => {
    const r = judgeStudyWarning([
      rec({ credit: 4, examName: '补考', score: 70 }),
      rec({ credit: 4, examName: '重修', score: 65 })
    ])
    expect(r.failingCredits).toBe(0)
    expect(r.level).toBeNull()
  })

  it('正考不及格且补考仍不及格：只算正考', () => {
    const r = judgeStudyWarning([
      rec({ credit: 6, examName: '' }),
      rec({ credit: 6, examName: '' }),
      rec({ credit: 6, examName: '补考', score: 40 })
    ])
    expect(r.failingCredits).toBe(12)
    expect(r.level).toBe('red')
  })

  it('及格记录不进分母', () => {
    const r = judgeStudyWarning([rec({ score: 85, credit: 4 })])
    expect(r.failingCredits).toBe(0)
  })

  it('有 courseType 时只算必修课', () => {
    const r = judgeStudyWarning([
      rec({ credit: 4, courseType: '必修' }),
      rec({ credit: 4, courseType: '选修', score: 50 })
    ])
    expect(r.failingCredits).toBe(4)
  })

  it('按学期过滤', () => {
    const r = judgeStudyWarning([
      rec({ credit: 6, term: '2025-2026-1' }),
      rec({ credit: 6, term: '2025-2026-2' })
    ], { term: '2025-2026-1' })
    expect(r.failingCredits).toBe(6)
  })

  it('预警等级中文名', () => {
    expect(studyWarnLevelName('red')).toBe('红色预警')
    expect(studyWarnLevelName('yellow')).toBe('黄色预警')
    expect(studyWarnLevelName(null)).toBeNull()
  })
})

describe('policy.judgePoverty', () => {
  it('建档立卡 → 直接认定 A 等', () => {
    const r = judgePoverty('家庭为建档立卡户，父亲外出打工')
    expect(r.directA).toBe(true)
    expect(r.matched).toContain('建档立卡')
  })

  it('低保家庭 → 直接认定 A 等', () => {
    const r = judgePoverty('享受最低生活保障')
    expect(r.directA).toBe(true)
  })

  it('低收入家庭 → 参考评定', () => {
    const r = judgePoverty('低收入家庭，人均收入较低')
    expect(r.directA).toBe(false)
    expect(r.reference).toBe(true)
  })

  it('突发大病 → 参考评定', () => {
    const r = judgePoverty('因家庭成员重大疾病致困')
    expect(r.reference).toBe(true)
  })

  it('无关键词 → 两项皆否', () => {
    const r = judgePoverty('普通家庭')
    expect(r.directA).toBe(false)
    expect(r.reference).toBe(false)
  })
})

/* ────────────────────────── ③ 端到端接入 ────────────────────────── */

describe('policy 接入 answerQuestion', () => {
  it('问制度条文 → 规则层给权威答案（不进 help）', () => {
    const store = makeStore()
    const ans = answerQuestion('学业预警制度是什么', store)
    expect(ans.id).toBe('policy-study-warn')
    expect(ans.text).toContain('黄色预警')
    expect(ans.text).toContain('红色预警')
  })

  it('问贫困认定 → 给出等级与直接认定情形', () => {
    const store = makeStore()
    const ans = answerQuestion('贫困认定等级怎么分', store)
    expect(ans.id).toBe('policy-poverty')
    expect(ans.text).toContain('A等')
    expect(ans.text).toContain('建档立卡')
  })

  it('统计问句不误入制度（"有几人黄色预警"走统计意图）', () => {
    const store = makeStore()
    const ans = answerQuestion('班级里有几个黄色预警', store)
    expect(ans.id).not.toBe('policy-study-warn')
  })

  it('学业预警问句附带当前数据的预警核算', () => {
    const store = makeStore()
    // 给张伟造 12 学分正考不及格 → 红色预警应出现在答案里
    store.scores.push(
      { studentName: '张伟', subject: '高数', score: 40, credit: 6, examName: '' },
      { studentName: '张伟', subject: '线代', score: 45, credit: 6, examName: '' }
    )
    const rows = studyWarnRows(store)
    const zhang = rows.find(r => r.name === '张伟')
    expect(zhang).toBeDefined()
    expect(zhang.level).toBe('red')
    const ans = answerQuestion('学业预警制度是什么', store)
    expect(ans.text).toContain('红色预警')
    expect(ans.text).toContain('张伟')
  })
})
