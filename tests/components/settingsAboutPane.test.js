// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { appGlobal } from './helpers/mountView.js'

const exportDiagnosticPackage = vi.fn(async () => ({ ok: true, dir: 'C:/diagnostics' }))
const openPath = vi.fn(async () => undefined)

vi.mock('../../src/renderer/src/utils/ebridge.js', async () => {
  const actual = await vi.importActual('../../src/renderer/src/utils/ebridge.js')
  return { ...actual, exportDiagnosticPackage, openPath }
})

const { default: SettingsAboutPane } = await import('../../src/renderer/src/components/settings/SettingsAboutPane.vue')

function makeCtx() {
  return reactive({
    store: {
      logs: [],
      settings: { userName: '王老师' },
      students: [],
      tasks: [],
      talks: [],
      dbReady: true
    },
    appVersion: '3.1.0',
    isElectronMode: true,
    factoryReset: vi.fn(),
    licenseBadgeClass: '',
    licenseBadgeText: '标准版 · 已激活',
    tierLabel: '标准版',
    licenseActivated: true,
    licenseLineMeta: '有效期至 2027-10-23',
    licenseDialogVisible: false,
    licenseHint: '',
    goUpgrade: vi.fn(),
    licenseCode: '',
    licenseError: '',
    licenseActivating: false,
    submitLicense: vi.fn(),
    updateS: {
      currentVersion: '3.1.0',
      status: 'up-to-date',
      strategy: 'auto',
      available: null
    },
    updateStatusType: 'info',
    updateStatusLabel: '已是最新版本',
    updatePrimaryLabel: '检查更新',
    updatePrimaryLoading: false,
    updatePrimaryDisabled: false,
    runUpdatePrimary: vi.fn(),
    updateErrorText: '',
    strategyBusy: false,
    changeStrategy: vi.fn(),
    advancedUnlocked: false,
    tapVersion: vi.fn()
  })
}

describe('设置页关于栏目', () => {
  it('反馈弹窗只填正文即可导出，并尊重诊断信息开关', async () => {
    const wrapper = mount(SettingsAboutPane, {
      props: { ctx: makeCtx() },
      global: appGlobal(),
      attachTo: document.body
    })
    await wrapper.find('button[aria-label="打开反馈"]').trigger('click')
    await wrapper.vm.$nextTick()

    const textarea = document.querySelector('textarea[aria-label="反馈内容"]')
    expect(textarea).toBeTruthy()
    textarea.value = '导入学生后，返回工作台会短暂显示空列表。'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))

    const diagnosticsSwitch = document.querySelector('.feedback-carry .el-switch')
    expect(diagnosticsSwitch).toBeTruthy()
    diagnosticsSwitch.click()
    await wrapper.vm.$nextTick()

    const exportButton = [...document.querySelectorAll('button')].find(button => button.textContent.includes('导出反馈包'))
    expect(exportButton).toBeTruthy()
    exportButton.click()
    await vi.waitFor(() => expect(exportDiagnosticPackage).toHaveBeenCalled())

    const payload = exportDiagnosticPackage.mock.calls[0][0]
    expect(payload.feedback.text).toContain('导入学生后')
    expect(payload.feedback.includeDiagnostics).toBe(false)
    wrapper.unmount()
  })

  it('恢复出厂设置收在软件更新和关于本程序之间，点击直接进入重置', async () => {
    const wrapper = mount(SettingsAboutPane, {
      props: { ctx: makeCtx() },
      global: appGlobal(),
      attachTo: document.body
    })
    await wrapper.vm.$nextTick()

    const resetButton = wrapper.find('button[aria-label="恢复出厂设置"]')
    expect(resetButton.exists()).toBe(true)
    await resetButton.trigger('click')
    expect(wrapper.props('ctx').factoryReset).toHaveBeenCalledTimes(1)

    const cards = wrapper.findAll('.settings-card')
    const updateIndex = cards.findIndex(card => card.text().includes('软件更新'))
    const resetIndex = cards.findIndex(card => card.text().includes('恢复出厂设置'))
    const aboutIndex = cards.findIndex(card => card.text().includes('关于本程序'))
    expect(updateIndex).toBeGreaterThan(-1)
    expect(resetIndex).toBe(updateIndex + 1)
    expect(aboutIndex).toBe(resetIndex + 1)
    wrapper.unmount()
  })

  it('P-2：关于本程序默认折叠，展开后才看到详细信息', async () => {
    const wrapper = mount(SettingsAboutPane, {
      props: { ctx: makeCtx() },
      global: appGlobal(),
      attachTo: document.body
    })
    await wrapper.vm.$nextTick()
    const header = wrapper.find('.about-details .el-collapse-item__header')
    expect(header.exists()).toBe(true)
    expect(header.attributes('aria-expanded')).toBe('false')
    await header.trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.about-details .el-collapse-item__header').attributes('aria-expanded')).toBe('true')
    expect(wrapper.text()).toContain('开发者')
    wrapper.unmount()
  })
})
