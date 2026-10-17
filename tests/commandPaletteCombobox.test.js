import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const palette = readFileSync(new URL('../src/renderer/src/components/CommandPalette.vue', import.meta.url), 'utf8')

/**
 * Phase 4 · 4.1：命令面板的 combobox 语义。
 *
 * 输入框应保持焦点、用 aria-activedescendant 表达当前高亮结果；结果列表与
 * 结果项分别用 listbox / option 角色，让读屏能读出"第几项、共几项、当前哪项"。
 */

describe('命令面板的 combobox 语义', () => {
  it('输入框是 combobox，并维护 activedescendant', () => {
    expect(palette).toContain('role="combobox"')
    expect(palette).toContain('aria-activedescendant')
    expect(palette).toContain('aria-autocomplete="list"')
  })

  it('结果列表与结果项有 listbox / option 角色', () => {
    expect(palette).toContain('role="listbox"')
    expect(palette).toContain('role="option"')
    expect(palette).toContain('aria-selected')
  })
})
