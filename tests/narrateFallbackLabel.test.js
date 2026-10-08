import { describe, it, expect, vi } from 'vitest'

/**
 * 润色回退文案表（narrateFallbackLabel）。
 *
 * 这一层的规矩写在这个文件自己的说明里：**"本该有改写却没有"必须说** ——
 * 沉默才是真正会消耗信任的那种失败；只有"确实没什么可说的"才允许不吭声。
 *
 * 两处真实缺陷促成了这一组用例：
 *   ① `narrateConclusion` 曾把主进程写的一整句错误原文当 `reason` 传下来。
 *      表里不认识那个键，于是落到最后一行的 `return ''` —— 这一条**既没润色、
 *      也没解释**，用户只看到"有的条目有润色、有的没有"。
 *      （那段代码的注释早就说明白了这件事，但代码一直没照做。）
 *   ② 最后那行兜底本身就是 `return ''`，于是任何"加了新 reason 却忘了补文案"的
 *      改动都会静默生效。
 */

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => false,
  llmStatus: async () => null,
  llmGenerate: async () => ({ ok: false }),
  llmLoad: async () => ({ ok: false }),
  llmCancel: async () => false,
  llmListModels: async () => ({ ok: false })
}))

import { narrateFallbackLabel } from '../src/renderer/src/utils/ai/narrate'

describe('narrateFallbackLabel：该说的都要说', () => {
  it('"本该有改写却没有"的几种原因都有话说', () => {
    for (const r of ['failed', 'load-failed', 'idle', 'number-mismatch', 'aborted', 'busy']) {
      expect(narrateFallbackLabel(r), r).not.toBe('')
    }
  })

  it('形状校验类（shape-*）是一整类，不是一个具体值', () => {
    expect(narrateFallbackLabel('shape-prompt-echo')).not.toBe('')
    expect(narrateFallbackLabel('shape-反问')).not.toBe('')
  })

  it('不同原因给不同文案（否则用户看不出区别）', () => {
    const labels = ['aborted', 'busy', 'failed', 'contains-names'].map(narrateFallbackLabel)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('**认不出的原因也必须给一句话** —— 不许静默', () => {
    // 回归：原来最后一行的 `return ''` 让任何没归档的失败都悄悄消失。
    // 最常见的触发方式就是主进程抛出一句没归档的错误原文（如上下文溢出）。
    expect(narrateFallbackLabel('llama_decode: context overflow')).not.toBe('')
    expect(narrateFallbackLabel(undefined)).not.toBe('')
    expect(narrateFallbackLabel('')).not.toBe('')
  })

  it('只有"确实没什么可说的"两种才允许不吭声（且是刻意的）', () => {
    // browser   —— 网页预览本来就没有模型，不必每句都提醒一次
    // empty-*   —— 模型什么都没产出，没有可解释的事
    expect(narrateFallbackLabel('browser')).toBe('')
    expect(narrateFallbackLabel('empty-output')).toBe('')
    expect(narrateFallbackLabel('empty-conclusion')).toBe('')
  })

  it('文案里不出现实现层术语（老师不懂"模型""校验""token"）', () => {
    const all = ['failed', 'load-failed', 'idle', 'number-mismatch', 'aborted', 'busy',
      'contains-names', 'shape-x', '这是未知原因'].map(narrateFallbackLabel).join('')
    for (const jargon of ['token', 'prompt', 'JSON', 'API', '校验', '上下文']) {
      expect(all, jargon).not.toContain(jargon)
    }
  })
})
