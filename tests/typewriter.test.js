import { describe, it, expect, vi, afterEach } from 'vitest'
import { tokenizeHTML, typewriterHTML } from '../src/renderer/src/utils/typewriter.js'

/**
 * 打字机。
 *
 * 重点不是"打得好看"，而是**打完的内容必须与原文逐字相等** ——
 * 它是权威结论上屏的唯一通道，这里多一个字少一个字，屏幕上就是另一句话。
 *
 * 钉住的这个漏法：长文快进（flushRest）早先把**整个**当前 token 拼进 buffer，
 * 而不是它剩下的那截。无标签的长结论是**一个**大 text token，字符数一到上限
 * 就会拼成"前 160 字 + 全文"，用户看到内容重复了一倍。
 * 真实触发场景就是内置的那段 help 文案（226 字 > Ai.vue 的 maxTypedChars 160）。
 *
 * 2.3.1 时序：先思考、后结论 —— `startDelay` 让打字机等思考过程展开完再开打；
 * 换行 / 句末标点后的 `paragraphPause` 让结论一段一段长出来。这两处都用假时钟钉住。
 */

const flush = async (html, opts) => {
  const msg = { content: '' }
  await typewriterHTML(msg, html, { charDelay: 1, ...opts })
  return msg.content
}

describe('tokenizeHTML：标签整体、文本逐字', () => {
  it('无标签时就是一个 text token', () => {
    expect(tokenizeHTML('成绩共 3 条')).toEqual([{ type: 'text', content: '成绩共 3 条' }])
  })

  it('标签单独成 token，前后文本各自成段', () => {
    const t = tokenizeHTML('A<span class="x">B</span>C')
    // 开标签、闭标签各是一个 token，夹在中间的文本各成一段
    expect(t.map(x => x.type)).toEqual(['text', 'tag', 'text', 'tag', 'text'])
    expect(t.map(x => x.content)).toEqual(['A', '<span class="x">', 'B', '</span>', 'C'])
    // 拆开只为逐字注入，拼回去必须与原文逐字相同
    expect(t.map(x => x.content).join('')).toBe('A<span class="x">B</span>C')
  })

  it('空串得到空序列', () => {
    expect(tokenizeHTML('')).toEqual([])
  })
})

describe('typewriterHTML：打完的内容与原文逐字相等', () => {
  it('短文本正常打完（走进度上不触发快进）', async () => {
    const text = '本月完成谈话 3 人次'
    expect(await flush(text, { maxTypedChars: 200 })).toBe(text)
  })

  it('**超过上限后快进：不会把前半段重复一遍**', async () => {
    // 无标签的单个大 token —— 这正是 help 文案的形状（226 字、一个 token）
    const text = '这是一句足够长的结论用来触发快进'.repeat(3) // 48 字
    const out = await flush(text, { maxTypedChars: 10 })
    expect(out).toBe(text)
    expect(out.length).toBe(text.length)
    // 逐字相等，而不是"原文出现在其中"
    expect(out.slice(0, 10)).toBe(text.slice(0, 10))
    expect(out.slice(10)).toBe(text.slice(10))
  })

  it('上限正好落在标签上时也不出错', async () => {
    const text = '结论<b>加粗</b>结尾还很长很长很长'
    expect(await flush(text, { maxTypedChars: 2 })).toBe(text)
  })

  it('上限落在标签之后的文本中间时同样逐字相等', async () => {
    const text = '前缀<b>中间</b>后面这一截很长很长很长很长很长'
    expect(await flush(text, { maxTypedChars: 8 })).toBe(text)
  })

  it('被取消时把剩下的补完，也不重复', async () => {
    const ctrl = new AbortController()
    const text = '一段会被中途取消的长结论'.repeat(4) // 44 字
    const msg = { content: '' }
    const p = typewriterHTML(msg, text, { charDelay: 1, maxTypedChars: 200, signal: ctrl.signal })
    setTimeout(() => ctrl.abort(), 5)
    await p
    expect(msg.content).toBe(text)
  })

  it('charDelay 为 0 时直接填入（无障碍路径）', async () => {
    const text = '直接填入'.repeat(50)
    const msg = { content: '' }
    await typewriterHTML(msg, text, { charDelay: 0 })
    expect(msg.content).toBe(text)
  })
})

describe('2.3.1 时序：先思考、后结论（startDelay / paragraphPause）', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('startDelay 期间一个字都不出，到点后才开始逐字', async () => {
    vi.useFakeTimers()
    const msg = { content: '' }
    typewriterHTML(msg, '结论如下', { charDelay: 1, startDelay: 1200 })
    expect(msg.content).toBe('')           // 思考过程还在展开，结论按兵不动
    vi.advanceTimersByTime(1199)           // 还差 1ms
    expect(msg.content).toBe('')           // 依然不动
    vi.advanceTimersByTime(1)              // 到点：startDelay 回调触发，第一字打出
    expect(msg.content).toBe('结')
    vi.advanceTimersByTime(30)             // 打完剩余字符
    expect(msg.content).toBe('结论如下')    // 打完仍是逐字相等
  })

  it('startDelay 等待期间被取消 → 立即补完全文，不干等', async () => {
    vi.useFakeTimers()
    const ctrl = new AbortController()
    const msg = { content: '' }
    const p = typewriterHTML(msg, '完整结论', { charDelay: 1, startDelay: 5000, signal: ctrl.signal })
    ctrl.abort()
    await p
    expect(msg.content).toBe('完整结论')
  })

  it('段落停顿：句末标点后停得更久，结论一段一段长出来', async () => {
    vi.useFakeTimers()
    const msg = { content: '' }
    typewriterHTML(msg, '第一句。第二句。', { charDelay: 1, paragraphPause: 500 })
    vi.advanceTimersByTime(2)              // t=0,1,2：打「第一句」
    expect(msg.content).toBe('第一句')
    vi.advanceTimersByTime(1)              // t=3：句号，之后进入 500ms 停顿
    expect(msg.content).toBe('第一句。')
    vi.advanceTimersByTime(400)            // 还差 100ms 才够停顿 500
    expect(msg.content).toBe('第一句。')    // 段落在这里停住
    vi.advanceTimersByTime(200)            // 停顿结束，第二句开始（t=503 起逐字）
    expect(msg.content).toBe('第一句。第二句。')  // 4 个字 1ms/字，全在 704 前打出
    vi.advanceTimersByTime(600)            // 句号后再停 500ms，收尾
    expect(msg.content).toBe('第一句。第二句。')
  })
})
