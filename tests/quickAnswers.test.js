import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { makeStore, emptyStore } from './fixtures/aiStore.js'

/**
 * 批次 1 · 基础问题秒答。
 *
 * 钉两件事：
 *   ① 「你好 / 你能干什么 / 我带了几个班 / 我是谁 / 现在几点」秒回，且**不进 help 兜底**；
 *   ② 判据收窄 —— 带数据语境或真实问题的句子照旧走数据意图，不误伤：
 *      「你好，这个月考勤怎么样」是考勤、「哪些班有党员」是学生筛选。
 */

describe('基础问题秒答', () => {
  it('寒暄：你好 / 你好呀 秒回问候，且带可点的下一步', () => {
    for (const q of ['你好', '你好呀', '在吗']) {
      const a = answerQuestion(q, makeStore(), { now: new Date('2026-10-18T08:30:00') })
      expect(a.id, `「${q}」不该落 help`).toBe('greeting')
      expect(a.text).toContain('早上好')
      expect(Array.isArray(a.suggest)).toBe(true)
      expect(a.suggest.length).toBeGreaterThan(0)
    }
  })

  it('寒暄按时段：晚上说晚上好', () => {
    const a = answerQuestion('你好', makeStore(), { now: new Date('2026-10-18T21:00:00') })
    expect(a.text).toContain('晚上好')
  })

  it('寒暄带称呼：设置里填了姓名就叫出来', () => {
    const a = answerQuestion('你好', makeStore({ settings: { userName: '孔德尚' } }),
      { now: new Date('2026-10-18T08:30:00') })
    expect(a.text).toContain('孔德尚')
  })

  it('能力介绍：你能干什么 / 你可以干什么 简短列能力，不落 help', () => {
    for (const q of ['你能干什么', '你可以干什么']) {
      const a = answerQuestion(q, makeStore())
      expect(a.id, q).toBe('capability')
      expect(a.text, q).toContain('学生档案')
      expect(a.text, q).toContain('统计')
      expect(a.text, q).not.toContain('本机数据')
    }
  })

  it('班级数：我带了几个班 报出班数并列出班名', () => {
    const a = answerQuestion('我带了几个班', makeStore())
    expect(a.id).toBe('classCount')
    expect(a.text).toContain('2 个班')
    expect(a.text).toContain('计算机1班')
    expect(a.text).toContain('计算机2班')
  })

  it('班级数：空库时给出“去设置添加”的下一步', () => {
    const a = answerQuestion('我带了几个班', emptyStore())
    expect(a.id).toBe('classCount')
    expect(a.text).toContain('还没有班级')
  })

  it('身份：我是谁 报出设置里的姓名与学校', () => {
    const a = answerQuestion('我是谁', makeStore({ settings: { userName: '孔德尚', school: '石家庄铁道大学' } }))
    expect(a.id).toBe('identity')
    expect(a.text).toContain('孔德尚')
    expect(a.text).toContain('石家庄铁道大学')
  })

  it('身份：没填姓名时如实说“还不认识你”', () => {
    const a = answerQuestion('我是谁', makeStore())
    expect(a.id).toBe('identity')
    expect(a.text).toContain('还不认识你')
  })

  it('身份：你是谁 说清自己是本地工作助手', () => {
    const a = answerQuestion('你是谁', makeStore())
    expect(a.id).toBe('identity')
    expect(a.text).toContain('本地助手')
    expect(a.text).toContain('不联网')
  })

  it('时间：现在几点 / 今天几号 秒回', () => {
    const t = answerQuestion('现在几点', makeStore(), { now: new Date('2026-10-18T14:30:00') })
    expect(t.id).toBe('nowTime')
    expect(t.text).toContain('14:30')

    const d = answerQuestion('今天星期几', makeStore(), { now: new Date('2026-10-18T14:30:00') })
    expect(d.id).toBe('nowTime')
    expect(d.text).toContain('星期')
    expect(d.text).toContain('2026年10月18日')
  })
})

describe('判据收窄：不抢数据查询', () => {
  it('「你好，这个月考勤怎么样」是考勤，不是寒暄', () => {
    const a = answerQuestion('你好，这个月考勤怎么样', makeStore())
    expect(a.id).not.toBe('greeting')
    expect(a.ids || [a.id]).toContain('attendance')
  })

  it('「哪些班有党员」是学生筛选，不是班级数', () => {
    const a = answerQuestion('哪些班有党员', makeStore())
    expect(a.id).not.toBe('classCount')
  })

  it('「这个月考勤怎么样」照旧是考勤（快速意图不抢普通数据问答）', () => {
    const a = answerQuestion('这个月考勤怎么样', makeStore())
    expect(a.ids || [a.id]).toContain('attendance')
  })
})
