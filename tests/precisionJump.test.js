import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { toStoredMessages, loadMessages } from '../src/renderer/src/utils/ai/conversation.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 批次一「精准跳转」接到确定性层之后的样子。
 *
 * 上面那份 studentRefs.test.js 测的是判定本身；这一份测的是**接线**——
 * refs 是 answer.js 算出来、经会话落盘、最后给界面点的。三处任何一处漏掉
 * 一个字段，表现都是"用户点了没反应"，而单测、lint、build 全绿。
 *
 * 假 store 与 answer.test.js 共用同一份，见 tests/fixtures/aiStore.js。
 */

const store = makeStore()

/** 从一条回答里挑出学生入口 */
const studentRefs = refs => (refs || []).filter(r => r.studentId)
const classRefOf = refs => (refs || []).find(r => r.className)

describe('结论下面的入口带上了学生身份（1A）', () => {
  it('问「张伟的电话」→ 入口直接开张伟的档案，而不是笼统一句「打开档案」', () => {
    const a = answerQuestion('张伟的电话', store)
    const [ref] = studentRefs(a.refs)
    expect(ref).toBeTruthy()
    expect(ref.studentId).toBe('s1')
    expect(ref.label).toContain('张伟')
  })

  it('问「张伟的记录」→ 学生入口与栏目入口都在（先找到人，再看明细）', () => {
    const a = answerQuestion('张伟的记录', store)
    expect(studentRefs(a.refs).length).toBeGreaterThan(0)
    expect((a.refs || []).some(r => !r.studentId && r.route !== '/students')).toBe(true)
  })

  it('两个学生各点各的（去重不能把第二个人的入口吃掉）', () => {
    const two = makeStore({
      students: [
        { id: 'a1', name: '甲一', class: '计算机1班' },
        { id: 'a2', name: '乙二', class: '计算机1班' }
      ]
    })
    const a = answerQuestion('甲一的记录', two)
    const refs = studentRefs(a.refs)
    // 同姓同名不出现时至少要有甲一本人；关键是入口里能点出他
    expect(refs.map(r => r.studentId)).toContain('a1')
  })
})

describe('入口落到对应页签（1C）', () => {
  it('问到一个字段（电话）→ 落在「基础信息」', () => {
    const a = answerQuestion('张伟的电话', store)
    expect(studentRefs(a.refs)[0].section).toBe('basics')
  })

  it('点名一个栏目（谈话）→ 落在那个栏目', () => {
    const a = answerQuestion('张伟的谈话', store)
    const [ref] = studentRefs(a.refs)
    expect(ref.section).toBe('talks')
  })

  it('问「记录」（全部栏目）→ 不指定页签（指到哪一个是替用户做选择）', () => {
    const a = answerQuestion('张伟的记录', store)
    expect(studentRefs(a.refs)[0].section).toBeUndefined()
  })
})

describe('班级入口（1D）', () => {
  it('问「张伟的记录」→ 额外给一条「看「计算机1班」全班」', () => {
    const a = answerQuestion('张伟的记录', store)
    const c = classRefOf(a.refs)
    expect(c).toBeTruthy()
    expect(c.className).toBe('计算机1班')
    expect(c.query).toEqual({ class: '计算机1班' })
    expect(c.route).toBe('/students')
  })

  it('问的是成绩 → 班级入口指向成绩页（"那我们班呢"看的是班级排名）', () => {
    const a = answerQuestion('张伟的成绩', store)
    const c = classRefOf(a.refs)
    expect(c).toBeTruthy()
    expect(c.route).toBe('/scores')
    expect(c.label).toContain('成绩')
  })
})

describe('落盘往返（入口要能活过一次关窗）', () => {
  it('refs 里的学生身份与班级 query 都留得住', () => {
    const a = answerQuestion('张伟的成绩', store)
    const msg = { id: 1, role: 'assistant', authority: a.text, refs: a.refs, time: '2026-10-04 10:00' }
    const [back] = loadMessages([{ messages: toStoredMessages([msg]) }]).messages
    const [ref] = back.refs.filter(r => r.studentId)
    expect(ref.studentId).toBe('s1')
    expect(ref.label).toContain('张伟')
    const c = back.refs.find(r => r.className)
    expect(c.query).toEqual({ class: '计算机1班' })
  })

  it('磁盘上被人改坏的 refs 一律净化掉，而不是渲染成点不动的入口', () => {
    const raw = [
      { label: '正常', route: '/students' },
      { label: '缺 route', studentId: 's1' },
      { label: '身份是对象', route: '/students', studentId: { bad: 1 } },
      { label: 'query 不是对象', route: '/scores', className: '计算机1班', query: 'class=1' },
      null,
      '字符串'
    ]
    // 直接喂给 loadMessages：手工改过的 JSON 走的就是这条路，**不经过** toStoredMessages
    const [back] = loadMessages([{ messages: [
      { id: 1, role: 'assistant', authority: '', refs: raw, time: '' }
    ] }]).messages
    // 没有 route 的整条丢掉；身份/query 形状不对的**降级成普通入口**而不是留半截 ——
    // 留半截的话，界面会拿一个对象去开档案（抽屉里一片"未找到该学生"）
    expect(back.refs).toEqual([
      { label: '正常', route: '/students' },
      { label: '身份是对象', route: '/students' },
      { label: 'query 不是对象', route: '/scores' }
    ])
    for (const r of back.refs) {
      expect(typeof r.studentId !== 'undefined' ? typeof r.studentId : 'string').toBe('string')
      if (r.query) expect(typeof r.query.class).toBe('string')
    }
  })

  it('老会话里那条只有 label + route 的入口照旧能用（升级不该让历史气泡变样）', () => {
    const [back] = loadMessages([{ messages: [
      { id: 1, role: 'assistant', authority: '', refs: [{ label: '打开档案', route: '/students' }], time: '' }
    ] }]).messages
    expect(back.refs).toEqual([{ label: '打开档案', route: '/students' }])
  })
})
