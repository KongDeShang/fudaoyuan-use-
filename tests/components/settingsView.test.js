// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub, installElectronApi, makeStoreState } from './helpers/mountView.js'

/**
 * T2-A2：Settings 组件行为（≥8 个断言）。
 * 只测页面壳：分区导航、搜索命中、切换定位与清空恢复。
 * 具体每个 pane 的字段行为由 settingsPanes / DataCheckPanel 等测试覆盖。
 */
const state = makeStoreState({ students: [], settings: { userName: '王老师' } })
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

const Settings = (await import('../../src/renderer/src/views/Settings.vue')).default

describe('Settings 页面壳', () => {
  it('左侧分区导航、搜索与清空', async () => {
    const w = mount(Settings, { global: appGlobal() })
    await w.vm.$nextTick()

    expect(w.find('.settings-view').exists()).toBe(true)
    expect(w.find('.settings-nav').exists()).toBe(true)
    expect(w.findAll('.settings-nav__item').length).toBe(5)
    expect(w.findAll('.settings-pane').length).toBe(5)
    expect(w.findAll('.settings-section-heading').length).toBe(5)
    expect(w.find('#settings-tab-profile').isVisible()).toBe(true)
    expect(w.find('#settings-tab-data').isVisible()).toBe(false)

    const search = w.find('.settings-search__input input')
    expect(search.exists()).toBe(true)
    expect(search.attributes('placeholder')).toContain('搜索设置项')

    await search.setValue('备份')
    await w.vm.$nextTick()
    const items = w.findAll('.settings-search__item')
    expect(items.length).toBeGreaterThan(0)
    expect(w.text()).toContain('换机与备份')

    const hit = items.find(i => i.text().includes('换机与备份'))
    expect(hit).toBeTruthy()
    await hit.trigger('click')
    await w.vm.$nextTick()
    await w.vm.$nextTick()
    expect(w.find('#settings-tab-data').exists()).toBe(true)
    expect(w.find('.settings-nav__item.is-active').text()).toContain('数据与备份')
    expect(w.find('#settings-tab-data').attributes('style') || '').not.toContain('display: none')
    expect(w.find('#settings-tab-data').element.style.display).not.toBe('none')
    expect(w.find('#sec-backup').exists()).toBe(true)

    await search.setValue('')
    await w.vm.$nextTick()
    expect(w.find('.settings-search__results').exists()).toBe(false)
    expect(w.find('.settings-stack').exists()).toBe(true)
  })
})
