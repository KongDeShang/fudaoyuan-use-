import { describe, it, expect, beforeEach, vi } from 'vitest'

describe('AI 抽屉打开信号', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('每次请求都递增计数器，连续请求不会互相覆盖', async () => {
    const { aiDockOpenRequest, requestAiDock } = await import('../src/renderer/src/utils/ai/dockBus.js')
    expect(aiDockOpenRequest.value).toBe(0)
    requestAiDock()
    requestAiDock()
    expect(aiDockOpenRequest.value).toBe(2)
  })

  /** 「最后一厘米」3.1：首页「记谈话」把预填模板交给抽屉。 */
  it('可以带预填文本；下一次不带就清空（不把上次的模板留给下一次）', async () => {
    const { aiDockPrefill, requestAiDock } = await import('../src/renderer/src/utils/ai/dockBus.js')
    expect(aiDockPrefill.value).toBe('')
    requestAiDock('记一次谈话：')
    expect(aiDockPrefill.value).toBe('记一次谈话：')
    requestAiDock()
    expect(aiDockPrefill.value).toBe('')
  })
})
