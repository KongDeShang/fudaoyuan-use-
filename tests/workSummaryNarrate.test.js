import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 批 4（2026-11-03）：工作总结「本地模型撰写版」。
 *
 * 钉住的契约：
 *   · 模板正文（结构化 blocks）是唯一权威——撰写版不进导出、不进历史；
 *   · 撰写版走叙述层既有守卫链（数字/实体），被拦下时如实给回退文案；
 *   · 模型看到的输入就是模板文本（抓包断言），数字全部来自模板；
 *   · 润色开关关闭 / 意外异常时，模板正文不受任何影响。
 */

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => true,
  llmStatus: async () => ({ state: 'ready' }),
  llmLoad: async () => ({ ok: true }),
  llmGenerate: async (prompt) => {
    globalThis.__lastPrompt = String(prompt || '')
    return { ok: true, text: globalThis.__gen }
  }
}))

import {
  collectWorkData, buildSummary, summaryToText, composeNarrativeVersion, monthRange
} from '../src/renderer/src/utils/workSummary'

/** 内存版 localStorage（node 环境没有；narrate 的开关读写都走它） */
function stubLocalStorage() {
  const mem = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (/** @type {string} */ k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => mem.set(k, String(v)),
    removeItem: (/** @type {string} */ k) => mem.delete(k)
  })
  return mem
}

beforeEach(() => {
  globalThis.__gen = ''
  globalThis.__lastPrompt = ''
  stubLocalStorage()
})
afterEach(() => { vi.unstubAllGlobals() })

const TEMPLATED_STORE = makeStore()

/** 一份带数字的模板正文（真实走 collectWorkData → buildSummary → summaryToText） */
function templateText() {
  const data = collectWorkData(TEMPLATED_STORE, monthRange(new Date()))
  const summary = buildSummary(data, 'month')
  return summaryToText(summary)
}

describe('composeNarrativeVersion', () => {
  it('成功：done 状态返回模型文本；prompt 里就是模板正文', async () => {
    const text = templateText()
    globalThis.__gen = '本月各项工作按计划推进，数据与上方一致。'
    const r = await composeNarrativeVersion(text, [])
    expect(r.state).toBe('done')
    expect(r.text).toContain('按计划推进')
    expect(globalThis.__lastPrompt).toContain(text.slice(0, 20))
  })

  it('模型改了数字 → fallback，回退文案如实给出', async () => {
    globalThis.__gen = '本月考勤异常共 999 人次，其中请假 998。'
    const r = await composeNarrativeVersion('本月考勤异常共 3 人次，其中请假 2。', [])
    expect(r.state).toBe('fallback')
    expect(r.label).toBeTruthy()
    expect(r.label).not.toBe('') // 认不出的沉默是 bug（见 narrateFallbackLabel 的兜底说明）
  })

  it('润色开关关闭 → off，不触模型', async () => {
    localStorage.setItem('edu-workbench:narration-enabled', '0')
    const r = await composeNarrativeVersion('本月总结。', [])
    expect(r.state).toBe('off')
    expect(globalThis.__lastPrompt).toBe('')
  })

  it('叙述层意外抛错 → fallback，模板不受影响', async () => {
    const err = await import('../src/renderer/src/utils/ai/narrate')
    const spy = vi.spyOn(err, 'narrateConclusion').mockRejectedValue(new Error('IPC 形状变化'))
    const r = await composeNarrativeVersion('本月总结。', [])
    expect(r.state).toBe('fallback')
    expect(r.label).toBeTruthy()
    spy.mockRestore()
  })

  it('传名册时模型幻觉出名单外学生 → fallback（实体核对在总结路径同样生效）', async () => {
    globalThis.__gen = '本月考勤异常共 3 人次，李四也已提醒。'
    const r = await composeNarrativeVersion('本月考勤异常共 3 人次。', ['李四'])
    expect(r.state).toBe('fallback')
  })
})
