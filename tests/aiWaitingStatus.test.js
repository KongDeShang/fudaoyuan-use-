import { describe, it, expect } from 'vitest'
import { waitingStatus, SLOW_LOAD_MS } from '../src/renderer/src/utils/ai/waitingStatus.js'

/**
 * 等待文案纯函数（批次 D）。
 *
 * 六类状态必须各说各话：普通本机查询、模型首次加载、慢加载、模型思考、
 * 模型失败回退、以及"没装模型"这一支。错任何一句，用户看到的就是
 * "明明没在加载模型，却让我等模型"这种睁眼说瞎话。
 */

const base = {
  waitPhase: 'local-data',
  llmState: 'unavailable',
  noModel: true,
  elapsedMs: 0
}

describe('waitingStatus：六类等待文案', () => {
  it('空闲时没有文案，kind 为 idle', () => {
    expect(waitingStatus({ ...base, busy: false })).toEqual({ text: '', kind: 'idle', slow: false })
  })

  it('本机查询阶段：说"正在查找本机数据"，不误报模型', () => {
    const s = waitingStatus({ ...base, busy: true })
    expect(s.text).toContain('本机数据')
    expect(s.kind).toBe('local-data')
    expect(s.text).not.toContain('模型')
  })

  it('没装模型但 waitPhase 被拨到 model：仍回本机查询文案', () => {
    const s = waitingStatus({ ...base, busy: true, waitPhase: 'model', noModel: true, llmState: 'loading' })
    expect(s.kind).toBe('local-data')
    expect(s.text).not.toContain('加载')
  })

  it('模型首次加载：明确说"首次加载，请稍等"', () => {
    const s = waitingStatus({ ...base, busy: true, waitPhase: 'model', noModel: false, llmState: 'loading' })
    expect(s.kind).toBe('model-loading')
    expect(s.text).toContain('首次加载')
  })

  it('首次加载超过阈值：换成慢响应解释', () => {
    const s = waitingStatus({
      ...base,
      busy: true,
      waitPhase: 'model',
      noModel: false,
      llmState: 'loading',
      elapsedMs: SLOW_LOAD_MS
    })
    expect(s.kind).toBe('model-loading-slow')
    expect(s.slow).toBe(true)
    expect(s.text).toContain('几十秒')
  })

  it('模型思考 / 生成：说"正在处理"', () => {
    const ready = waitingStatus({ ...base, busy: true, waitPhase: 'model', noModel: false, llmState: 'ready' })
    const generating = waitingStatus({ ...base, busy: true, waitPhase: 'model', noModel: false, llmState: 'generating' })
    expect(ready.kind).toBe('model-thinking')
    expect(ready.text).toContain('处理')
    expect(generating.text).toBe(ready.text)
  })

  it('模型开始处理：推进到"正在处理你的问题"', () => {
    const s = waitingStatus({
      ...base, busy: true, waitPhase: 'model', noModel: false, llmState: 'generating', thinkingStarted: true
    })
    expect(s.kind).toBe('model-thinking-deep')
    expect(s.text).toContain('正在处理你的问题')
    expect(s.text).not.toContain('深度思考')
  })

  it('没开始处理时不提前说"正在处理你的问题"（thinkingStarted 缺省为 false）', () => {
    const s = waitingStatus({ ...base, busy: true, waitPhase: 'model', noModel: false, llmState: 'generating' })
    expect(s.kind).toBe('model-thinking')
  })

  it('正文开始流式：推进到"正在输入回答"', () => {
    const s = waitingStatus({
      ...base, busy: true, waitPhase: 'model', noModel: false, llmState: 'generating', answerStarted: true
    })
    expect(s.kind).toBe('model-answering')
    expect(s.text).toContain('输入')
  })

  it('正文已开始优先于处理状态（处理已经结束才轮到正文）', () => {
    const s = waitingStatus({
      ...base, busy: true, waitPhase: 'model', noModel: false, llmState: 'generating',
      thinkingStarted: true, answerStarted: true
    })
    expect(s.kind).toBe('model-answering')
  })

  it('模型失败 / 不可用：说"改用本机数据回答"', () => {
    for (const state of ['failed', 'unavailable']) {
      const s = waitingStatus({ ...base, busy: true, waitPhase: 'model', noModel: false, llmState: state })
      expect(s.kind).toBe('model-fallback')
      expect(s.text).toContain('本机数据')
    }
  })

  it('真实工具进度优先于固定阶段文案', () => {
    const s = waitingStatus({
      ...base,
      busy: true,
      waitPhase: 'model',
      noModel: false,
      llmState: 'generating',
      progress: '正在核对考勤'
    })
    expect(s).toEqual({ text: '正在核对考勤', kind: 'tool-progress', slow: false })
  })
})
