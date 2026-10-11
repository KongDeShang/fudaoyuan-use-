import { describe, it, expect } from 'vitest'
import { earlierQuestions, buildEarlierDigest } from '../src/renderer/src/utils/ai/sessionSummary.js'

/**
 * 长会话前情摘要（第 4 期 4c）。
 *
 * 它只做一件事：把**已经掉出上下文窗口**的那些问句压成一行，好让「那个班」「他」有指代。
 * 所以这里钉的都是边界：最近三轮不重复、只留最近几条、超长先丢最早的、
 * 以及**正在回答的这个提问永远不在前情里**。
 */

const msg = (role, content) => ({ role, content })

/** 造 n 轮历史 + 末尾一个"正在回答"的提问 */
const convo = (qs, current = '现在这个问题') => {
  const out = []
  for (const q of qs) { out.push(msg('user', q), msg('assistant', '答：' + q)) }
  out.push(msg('user', current))
  return out
}

describe('earlierQuestions', () => {
  it('非数组 / 空会话 → 空', () => {
    expect(earlierQuestions(null)).toEqual([])
    expect(earlierQuestions([])).toEqual([])
    expect(earlierQuestions([msg('user', '只有一个提问')])).toEqual([])
  })
  it('最近三轮已经在上下文里了，不重复放进前情', () => {
    expect(earlierQuestions(convo(['问1', '问2', '问3']))).toEqual([])
  })
  it('更早的问句按时间序返回，最近的排在最后', () => {
    expect(earlierQuestions(convo(['问1', '问2', '问3', '问4', '问5']))).toEqual(['问1', '问2'])
  })
  it('maxItems 取**最近**的那几条（不是最早的）', () => {
    const c = convo(['问1', '问2', '问3', '问4', '问5', '问6', '问7', '问8'])
    // 8 轮历史、最近 3 轮不算 → 候选是 问1..问5；取最近 2 条就是 问4/问5
    expect(earlierQuestions(c, { maxItems: 2 })).toEqual(['问4', '问5'])
  })
  it('**正在回答的这个提问不算历史**（否则它会出现在自己的前情里）', () => {
    const c = convo(['问1', '问2', '问3', '问4'], '当前正在答的问题')
    expect(earlierQuestions(c)).not.toContain('当前正在答的问题')
  })
})

describe('buildEarlierDigest', () => {
  it('没有更早的轮次 → 空串（不返回一个空壳前缀）', () => {
    expect(buildEarlierDigest(convo(['问1']))).toBe('')
    expect(buildEarlierDigest([])).toBe('')
  })
  it('有一行前情，带上前缀、按时间序', () => {
    // keepTurns: 0 —— 这一条验的是排序，不是"最近三轮不算"那条边界
    const d = buildEarlierDigest(convo(['计算机1班考勤怎么样', '问2', '问3', '张伟的成绩呢']), { keepTurns: 0 })
    expect(d.startsWith('更早聊过：')).toBe(true)
    expect(d).toContain('计算机1班考勤怎么样')
    expect(d.indexOf('计算机1班考勤怎么样')).toBeLessThan(d.indexOf('张伟的成绩呢'))
  })
  it('很长的问句会截断并写明（截了就说）', () => {
    const long = '这是一句非常非常长的问句'.repeat(5)
    const d = buildEarlierDigest(convo([long, '问2', '问3', '问4']))
    expect(d).toContain('…')
    expect(d.length).toBeLessThan(long.length)
  })
  it('连着重复问同一件事，只说一次', () => {
    const d = buildEarlierDigest(convo(['考勤怎么样', '考勤怎么样', '问3', '问4']))
    expect(d.split('考勤怎么样')).toHaveLength(2)   // 只出现一次
  })
  it('超长时先丢**最早**的，留下离现在最近的', () => {
    const d = buildEarlierDigest(convo(['甲甲甲甲', '乙乙乙乙', '问3', '问4']), { keepTurns: 0, maxChars: 16 })
    expect(d).toContain('乙乙乙乙')
    expect(d).not.toContain('甲甲甲甲')
  })
  it('永远不超 maxChars（哪怕只剩一条）', () => {
    const d = buildEarlierDigest(convo(['很长很长很长的问题', '问2', '问3', '问4']), { maxChars: 12 })
    expect(d.length).toBeLessThanOrEqual(12)
  })
})
