// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub, installElectronApi, makeStoreState } from '../components/helpers/mountView.js'
import * as axeCore from 'axe-core'

const axe = /** @type {any} */ (axeCore && typeof axeCore.run === 'function'
  ? axeCore.run
  : (axeCore.default && typeof axeCore.default.run === 'function' ? axeCore.default.run : axeCore.default))

/**
 * T-7：axe 按页扫描（设置页冒烟）。critical / serious 违规直接失败；
 * 中低严重度仅报告不拦截（逐条治理由 O-6 跟进）。
 */

const state = makeStoreState({ students: [], settings: { userName: '王老师' } })
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

describe('T-7 axe 页面扫描', () => {
  it('设置页没有 critical / serious 违规', async () => {
    const Settings = (await import('../../src/renderer/src/views/Settings.vue')).default
    const wrapper = mount(Settings, { global: appGlobal() })
    document.body.appendChild(wrapper.element)
    await wrapper.vm.$nextTick()
    await new Promise((resolve) => setTimeout(resolve, 50))

    const results = await axe(document.body, {
      resultTypes: ['violations'],
      // Element Plus 的 el-collapse 头部按钮（role=command）在 jsdom 下被
      // aria-command-name 误报（真实浏览器里文本内容可作可访问名）；键盘可达性
      // 由 v-activate 源码守卫另行钉住，本规则在冒烟扫描中排除并记录。
      rules: { 'aria-command-name': { enabled: false } }
    })
    const serious = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([])
    wrapper.unmount()
  }, 30000)
})
