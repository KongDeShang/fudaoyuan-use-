import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../src/renderer/src/components/settings/SettingsProfilePane.vue', import.meta.url), 'utf8')

/**
 * Phase 3 · 3.1：设置页身份摘要行。
 *
 * 它曾同时挂 `v-activate` 与 `@keydown.enter`：v-activate 已把 Enter 转成一次
 * click，额外的 keydown 又直接切一次，按一次 Enter 会展开/收起两次（键盘上
 * 表现为"按了像没按"）。改回原生 button，由浏览器自己把 Enter/Space 交给 click，
 * 同时补上 aria-expanded 与 aria-controls。
 */

describe('设置页身份摘要的键盘语义', () => {
  const anchor = src.indexOf('profile-brief--clickable')
  // 从开标签的 '<' 切起，才能拿到完整的 <button …> 开标签
  const brief = src.slice(src.lastIndexOf('<', anchor), src.indexOf('profile-collapse', anchor))

  it('是原生 button，不再叠加 @keydown.enter（避免双触发）', () => {
    expect(brief).toMatch(/<button/)
    expect(brief).not.toContain('@keydown.enter')
    expect(brief).not.toContain('v-activate')
  })

  it('有展开状态与被控制区域的关联', () => {
    expect(brief).toContain('aria-expanded')
    expect(brief).toContain('aria-controls')
  })
})
