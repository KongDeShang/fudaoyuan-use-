import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

/**
 * Phase 2 · 2.1：AI 抽屉首次加载 chatSession 时的等待 / 失败 / 重试。
 *
 * v2.5.1 把 chatSession、聊天面板、会话菜单都改成了按需加载，首屏确实变小了；
 * 但"按需"也意味着用户第一次打开时可能遇到一段空白 —— 磁盘慢、chunk 加载失败，
 * 界面都应当给一个看得见的状态，而不是让用户对着空抽屉猜。
 */

describe('AI 抽屉的异步加载状态', () => {
  it('首次加载时有可见的加载态，并标记 aria-busy', () => {
    const dock = read('src/renderer/src/components/ai/AiDock.vue')
    expect(dock).toContain('aria-busy')
    expect(dock).toContain('正在打开 AI 助手')
  })

  it('加载失败时有可读错误态和重试入口', () => {
    const dock = read('src/renderer/src/components/ai/AiDock.vue')
    expect(dock).toContain('AI 助手打开失败')
    expect(dock).toContain('重新打开')
  })

  it('仍保持按需加载：chatSession 不被静态引入首屏', () => {
    const dock = read('src/renderer/src/components/ai/AiDock.vue')
    expect(dock).not.toMatch(/from ['"]\.\.\/\.\.\/utils\/ai\/chatSession['"]/)
    expect(dock).toMatch(/await import\(['"]\.\.\/\.\.\/utils\/ai\/chatSession['"]\)/)
  })

  /** 「最后一厘米」批次 3.1：首页「记谈话」直达 AI 并预填话术模板的接线。 */
  it('预填接线：dockBus 文本在会话就绪后写进输入框并聚焦', () => {
    const dock = read('src/renderer/src/components/ai/AiDock.vue')
    expect(dock).toContain('aiDockPrefill')
    expect(dock).toContain('applyPendingPrefill')
    expect(dock).toContain('mod.inputText.value = pendingPrefill')
  })
})
