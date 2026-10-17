import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

/**
 * Phase 2 · 2.4：选中文本问 AI 的动态加载失败兜底。
 *
 * 点选区浮层后浮层立即隐藏，随后才动态加载 chatSession；如果这一步失败，
 * 旧实现是纯静默（异常向上抛、没有任何用户提示）。这里钉住失败提示的存在，
 * 成功路径不加多余提示（"正在打开"已由 AI 抽屉的 loading 态承担）。
 */

describe('选中文本问 AI 的失败兜底', () => {
  it('会话引擎动态加载失败时有可读提示，而不是静默', () => {
    const selection = read('src/renderer/src/utils/ai/useAiSelection.js')
    expect(selection).toContain('catch')
    expect(selection).toContain('AI 助手打开失败')
  })

  it('监听选区本身仍保持轻量：不静态引入 chatSession', () => {
    const selection = read('src/renderer/src/utils/ai/useAiSelection.js')
    expect(selection).not.toContain("import { askSelected } from './chatSession'")
    expect(selection).toContain("await import('./chatSession')")
  })
})
