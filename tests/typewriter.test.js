import { describe, it, expect } from 'vitest'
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
