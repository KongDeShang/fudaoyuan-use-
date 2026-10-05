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

  /* ── 点了范围就不再是制度问句（「计算机2班的困难生」）── */

  it('⚠️ 点名了班 → 问的是"这个班谁符合"，不是制度条文', () => {
    // 旧逻辑里「困难生」没有统计词（哪些/多少/几个…），于是被判成制度问句，
    // 把全校通用的《家庭经济困难学生认定》念一遍。用户点了一个班、收到一份政策文件 ——
    // 数字栏位一个不少、语气也很笃定，屏幕上没有任何一处看得出答的是另一个问题。
    const cls = [{ kind: 'class', value: '计算机2班', raw: '计算机2班', label: '计算机2班' }]
    expect(detectPolicyQuestion('计算机2班的困难生', { classTokens: cls })).toBeNull()
    expect(detectPolicyQuestion('计算机2班的贫困生有哪些', { classTokens: cls })).toBeNull()
  })

  it('但带"制度/流程/条件"这类词的仍是制度问句 —— 一个班名挡不住它', () => {
    const cls = [{ kind: 'class', value: '计算机2班', raw: '计算机2班', label: '计算机2班' }]
    expect(detectPolicyQuestion('计算机2班的学业预警制度是什么', { classTokens: cls }))
      .toMatchObject({ topic: { id: 'policy-study-warn' } })
    expect(detectPolicyQuestion('计算机2班的贫困认定流程是什么', { classTokens: cls }))
      .toMatchObject({ topic: { id: 'policy-poverty' } })
  })

  it('没传班级表时的兜底：泛指"班里/我班"同样是范围', () => {
    // 这两句都**没有**统计词，全靠范围兜底才拦得住
    expect(detectPolicyQuestion('班里的贫困生')).toBeNull()
    expect(detectPolicyQuestion('我班的困难生')).toBeNull()
  })

  it('不点范围的「困难生」仍按制度答（不猜，宁可给条文也不编一份名单）', () => {
    expect(detectPolicyQuestion('困难生')).toMatchObject({ topic: { id: 'policy-poverty' } })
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

  it('问贫困认定 → 给出等级与直接认定情形（**政策库没讲到时**的人工录入兜底）', () => {
    // 7D 起政策库排在最前：用户自己传进来的原件优先，那才是这所学校的原文。
    // 这一条测的是**它没讲到**时的那条备用路径，所以把政策库清空来看 ——
    // 空政策库必须照旧给出这份权威答案，而不是"没找到文件"。
    // （库里有内容时走政策库，见 tests/aiPolicyLibrary.test.js）
    const store = makeStore({ policy: [] })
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

  it('⚠️「计算机2班的困难生」走到数据意图上，班级筛选真的执行出来', () => {
    // 端到端这一条最要紧：单测里把路由判对了，不代表答案里真的带着班级条件。
    // 旧行为是一份《家庭经济困难学生认定》的全文 —— 里面**一个字都没有计算机2班**。
    const store = makeStore()
    const ans = answerQuestion('计算机2班的困难生', store)
    expect(ans.id).toBe('finance')
    expect(ans.plain).toContain('计算机2班')          // 筛选条件回显出来了
    expect(ans.plain).not.toContain('建档立卡')        // 不是那份政策文件
  })
})
