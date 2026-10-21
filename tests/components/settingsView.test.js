// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub, installElectronApi, makeStoreState } from './helpers/mountView.js'

/**
 * T2-A2：Settings 组件行为（≥8 个断言）。
 * 只测页面壳：四栏导航、搜索命中、点击切栏、清空恢复。
 * 具体每个 pane 的字段行为由 settingsPanes / DataCheckPanel 等测试覆盖。
 */
const state = makeStoreState({ students: [], settings: { userName: '王老师' } })
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

const Settings = (await import('../../src/renderer/src/views/Settings.vue')).default

describe('Settings 页面壳', () => {
  it('四栏导航、搜索、切栏与清空', async () => {
    const w = mount(Settings, { global: appGlobal() })
    await w.vm.$nextTick()

    expect(w.find('.settings-view').exists()).toBe(true)
    expect(w.find('.settings-nav').exists()).toBe(true)
    expect(w.findAll('.settings-nav .el-radio-button').length).toBe(4)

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
    expect(w.find('.settings-nav .el-radio-button.is-active').text()).toContain('数据')

    await search.setValue('')
    await w.vm.$nextTick()
    expect(w.find('.settings-search__results').exists()).toBe(false)
    expect(w.find('.settings-stack').exists()).toBe(true)
  })
})
