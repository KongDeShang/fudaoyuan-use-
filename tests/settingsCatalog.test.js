import { describe, it, expect } from 'vitest'
import { normalizeSettingsTab, SETTINGS_TAB_KEYS } from '../src/renderer/src/components/settings/settingsCatalog'

describe('normalizeSettingsTab（设置栏归一 · 批次 B 拆分）', () => {
  it('合法栏名原样通过，老别名映射到新栏', () => {
    expect(normalizeSettingsTab('profile')).toBe('profile')
    expect(normalizeSettingsTab('models')).toBe('ai')
    expect(normalizeSettingsTab('net')).toBe('ai')
    expect(normalizeSettingsTab('security')).toBe('data')
    expect(normalizeSettingsTab('sys')).toBe('support')
    expect(normalizeSettingsTab('tier')).toBe('support')
  })

  it('认不出来的值一律回第一栏，不留空白页', () => {
    expect(normalizeSettingsTab('nonsense')).toBe('profile')
    expect(normalizeSettingsTab('')).toBe('profile')
    expect(normalizeSettingsTab(undefined)).toBe('profile')
  })

  it('SETTINGS_TAB_KEYS 与 SETTINGS_TABS 对齐', () => {
    expect(SETTINGS_TAB_KEYS).toEqual(['profile', 'data', 'ai', 'support'])
  })
})
