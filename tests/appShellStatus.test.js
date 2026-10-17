import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const app = readFileSync(new URL('../src/renderer/src/App.vue', import.meta.url), 'utf8')

/**
 * Phase 3 · 3.3：启动骨架的读屏状态。
 *
 * 数据从 IndexedDB 读出之前，装饰骨架对读屏用户是"什么都没有"；
 * 给一个视觉隐藏但可播报的状态文本，让读屏用户知道应用正在装载本地数据。
 */

describe('启动骨架的读屏状态', () => {
  it('有可播报的加载状态，而不是整块对读屏隐藏', () => {
    expect(app).toContain('role="status"')
    expect(app).toContain('正在加载本地数据')
  })
})
