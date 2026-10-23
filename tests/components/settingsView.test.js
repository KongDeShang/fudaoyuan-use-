// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub, installElectronApi, makeStoreState } from './helpers/mountView.js'

/**
 * T2-A2：Settings 组件行为（≥8 个断言）。
 * 只测页面壳：顶部 Tab、搜索命中、切换定位与清空恢复。
 * 具体每个 pane 的字段行为由 settingsPanes / DataCheckPanel 等测试覆盖。
 */
const state = makeStoreState({ students: [], settings: { userName: '王老师' } })
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

const Settings = (await import('../../src/renderer/src/views/Settings.vue')).default
const { default: SettingsRow } = await import('../../src/renderer/src/components/settings/SettingsRow.vue')

describe('Settings 页面壳', () => {
  it('顶部横向 Tab、搜索与清空', async () => {
    state.logs = [{
      id: 'settings-log-1',
      timestamp: new Date().toISOString(),
      module: '设置',
      action: '配置',
      detail: '修改个人资料与工作范围',
      source: 'settings'
    }]
    const w = mount(Settings, { global: appGlobal() })
    await w.vm.$nextTick()

    expect(w.find('.settings-view').exists()).toBe(true)
    expect(w.find('.settings-tabs').exists()).toBe(true)
    expect(w.findAll('.settings-tab').length).toBe(6)
    expect(w.findAll('.settings-pane').length).toBe(6)
    expect(w.findAll('.settings-section-heading').length).toBe(0)
    expect(w.find('.settings-tabs__indicator').exists()).toBe(true)
    expect(w.find('.settings-recent').text()).toContain('修改个人资料与工作范围')
    for (const row of w.findAllComponents(SettingsRow)) {
      expect(typeof row.props('description')).toBe('string')
      expect(typeof row.props('value')).toBe('string')
    }
    expect(w.find('#settings-tab-profile').isVisible()).toBe(true)
    expect(w.find('#settings-tab-data').isVisible()).toBe(false)

    const search = w.find('.settings-search__input input')
    expect(search.exists()).toBe(true)
    expect(search.attributes('placeholder')).toContain('搜索设置项')

    await search.setValue('备份')
    await w.vm.$nextTick()
    const items = w.findAll('.settings-search__item')
    expect(items.length).toBeGreaterThan(0)
    expect(w.text()).toContain('备份与恢复')

    const hit = items.find(i => i.text().includes('备份与恢复'))
    expect(hit).toBeTruthy()
    await hit.trigger('click')
    await w.vm.$nextTick()
    await w.vm.$nextTick()
    expect(w.find('#settings-tab-data').exists()).toBe(true)
    expect(w.find('.settings-tab.is-active').text()).toContain('数据')
    expect(w.find('#settings-tab-data').attributes('style') || '').not.toContain('display: none')
    expect(w.find('#settings-tab-data').element.style.display).not.toBe('none')
    expect(w.find('#sec-backup').exists()).toBe(true)

    const securityTab = w.findAll('.settings-tab').find(tab => tab.text().includes('安全'))
    await securityTab.trigger('click')
    await w.vm.$nextTick()
    expect(w.find('.settings-tab.is-active').text()).toContain('安全')
    expect(w.find('.settings-tabs__indicator').attributes('style')).toContain('translateX(100%)')

    const securityTabButton = w.findAll('.settings-tab').find(tab => tab.text().includes('安全'))
    await securityTabButton.trigger('keydown', { key: 'End' })
    await w.vm.$nextTick()
    expect(w.find('.settings-tab.is-active').text()).toContain('重置')
    await w.find('.settings-tab.is-active').trigger('keydown', { key: 'Home' })
    await w.vm.$nextTick()
    expect(w.find('.settings-tab.is-active').text()).toContain('资料')

    await search.setValue('')
    await w.vm.$nextTick()
    expect(w.find('.settings-search__results').exists()).toBe(false)
    expect(w.find('.settings-stack').exists()).toBe(true)
  })
})
