// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal } from './helpers/mountView.js'

const exportDiagnosticPackage = vi.fn(async () => ({ ok: true, dir: 'C:/diagnostics' }))
const openPath = vi.fn(async () => undefined)

vi.mock('../../src/renderer/src/utils/ebridge.js', async () => {
  const actual = await vi.importActual('../../src/renderer/src/utils/ebridge.js')
  return { ...actual, exportDiagnosticPackage, openPath }
})

const { default: SupportFeedbackDialog } = await import(
  '../../src/renderer/src/components/feedback/SupportFeedbackDialog.vue'
)

afterEach(() => {
  document.body.innerHTML = ''
})

function mountDialog(overrides = {}) {
  return mount(SupportFeedbackDialog, {
    props: {
      visible: true,
      appVersion: '3.1.2',
      tierLabel: '标准版',
      activated: true,
      routePath: '/settings',
      errorText: '',
      store: {
        logs: [],
        settings: { userName: '王老师' },
        students: [],
        tasks: [],
        talks: [],
        dbReady: true
      },
      ...overrides
    },
    global: appGlobal(),
    attachTo: document.body
  })
}

describe('SupportFeedbackDialog', () => {
  it('只写正文即可导出，并自动带上错误现场与关闭诊断的选择', async () => {
    exportDiagnosticPackage.mockClear()
    const wrapper = mountDialog({ errorText: '保存学生时出现 TypeError' })
    await wrapper.vm.$nextTick()

    const textarea = document.querySelector('textarea[aria-label="反馈内容"]')
    expect(textarea).toBeTruthy()
    textarea.value = '点了保存以后没有反应。'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))

    const diagnosticsSwitch = document.querySelector('.feedback-carry .el-switch')
    expect(diagnosticsSwitch).toBeTruthy()
    diagnosticsSwitch.click()
    await wrapper.vm.$nextTick()

    const exportButton = [...document.querySelectorAll('button')]
      .find(button => button.textContent.includes('导出反馈包'))
    expect(exportButton).toBeTruthy()
    exportButton.click()
    await vi.waitFor(() => expect(exportDiagnosticPackage).toHaveBeenCalledTimes(1))

    const payload = exportDiagnosticPackage.mock.calls[0][0]
    expect(payload.feedback.text).toContain('点了保存以后没有反应。')
    expect(payload.feedback.text).toContain('保存学生时出现 TypeError')
    expect(payload.feedback.includeDiagnostics).toBe(false)
    wrapper.unmount()
  })

  it('没有错误现场时不伪造一条错误记录', async () => {
    exportDiagnosticPackage.mockClear()
    const wrapper = mountDialog()
    await wrapper.vm.$nextTick()

    const textarea = document.querySelector('textarea[aria-label="反馈内容"]')
    textarea.value = '希望设置页的分类更清楚。'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))

    const exportButton = [...document.querySelectorAll('button')]
      .find(button => button.textContent.includes('导出反馈包'))
    exportButton.click()
    await vi.waitFor(() => expect(exportDiagnosticPackage).toHaveBeenCalledTimes(1))

    const payload = exportDiagnosticPackage.mock.calls[0][0]
    expect(payload.feedback.text).not.toContain('最近一次错误')
    expect(payload.feedback.includeDiagnostics).toBe(true)
    wrapper.unmount()
  })
})
