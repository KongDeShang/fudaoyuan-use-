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
})
