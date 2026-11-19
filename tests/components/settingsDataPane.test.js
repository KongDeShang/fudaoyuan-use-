// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { reactive } from 'vue'
import SettingsDataPane from '../../src/renderer/src/components/settings/SettingsDataPane.vue'
import SettingsRow from '../../src/renderer/src/components/settings/SettingsRow.vue'
import { appGlobal, installCanvasStub } from './helpers/mountView.js'

installCanvasStub()

function makeCtx() {
  return reactive({
    isElectronMode: true,
    backupState: { tone: 'ok', text: '最近备份正常' },
    storageInfo: {
      ok: true,
      totalBytes: 8192,
      entries: [
        { name: 'IndexedDB', bytes: 2048, dir: true, readable: true },
        { name: 'Cache', bytes: 1024, dir: true, readable: true },
        { name: 'models', bytes: 5120, dir: true, readable: true }
      ]
    },
    storagePathText: 'C:/Users/test/AppData/Roaming/edu-workbench',
    storageBusy: false,
    storageError: '',
    storageLastResult: null,
    exportData: vi.fn(),
    importData: vi.fn(),
    exportArchiveData: vi.fn(),
    importArchiveData: vi.fn(),
    openDataDir: vi.fn(),
    dataStats: { 学生档案: 240, 成绩记录: 1200 },
    loadStorageInfo: vi.fn(),
    cleanupStorageCategory: vi.fn()
  })
}

describe('设置页数据栏', () => {
  it('默认只显示批量导入和折叠的数据明细，不铺开一屏', async () => {
    // attachTo：jsdom 31 起脱离文档的元素 getComputedStyle 恒为空串，
    // isVisible() 会因此误报"可见"；挂到 body 上按真实渲染判定。
    const wrapper = mount(SettingsDataPane, { props: { ctx: makeCtx() }, global: appGlobal(), attachTo: document.body })
    await wrapper.vm.$nextTick()
    const rows = wrapper.findAllComponents(SettingsRow)
    expect(rows).toHaveLength(1)
    expect(rows[0].props('label')).toContain('Excel')
    expect(wrapper.find('.storage-toggle').exists()).toBe(true)
    expect(wrapper.find('#storage-details').isVisible()).toBe(false)
    wrapper.unmount()
  })

  it('展开后是八个小胶囊，清理只落在缓存和诊断', async () => {
    const wrapper = mount(SettingsDataPane, { props: { ctx: makeCtx() }, global: appGlobal(), attachTo: document.body })
    await wrapper.find('.storage-toggle').trigger('click')
    await wrapper.vm.$nextTick()

    const pills = wrapper.findAll('.storage-pill')
    expect(pills).toHaveLength(8)
    const text = pills.map(pill => pill.text())
    expect(text.some(t => t.includes('学生与业务记录'))).toBe(true)
    expect(text.some(t => t.includes('缓存与临时文件'))).toBe(true)

    const clean = wrapper.findAll('.storage-pill.is-clean')
    expect(clean).toHaveLength(2)
    expect(clean.map(pill => pill.text()).join(' ')).toContain('诊断报告')
    expect(clean.map(pill => pill.text()).join(' ')).toContain('缓存与临时文件')

    const business = pills.find(pill => pill.text().includes('学生与业务记录'))
    expect(business.text()).toContain('去数据体检')
    wrapper.unmount()
  })

  it('重新统计后显示完成时间、项目数与体积，按钮在统计中显示明确进度', async () => {
    const ctx = makeCtx()
    ctx.loadStorageInfo = vi.fn(async () => {
      ctx.storageLastResult = {
        ok: true,
        totalBytes: 8192,
        entries: ctx.storageInfo.entries,
        finishedAt: new Date('2026-10-30T08:09:10').getTime()
      }
      return ctx.storageLastResult
    })
    const wrapper = mount(SettingsDataPane, { props: { ctx }, global: appGlobal(), attachTo: document.body })
    await wrapper.find('.storage-toggle').trigger('click')
    await wrapper.find('.storage-actions .el-button:last-child').trigger('click')
    await wrapper.vm.$nextTick()

    const feedback = wrapper.find('.storage-feedback')
    expect(feedback.classes()).toContain('storage-feedback--success')
    expect(feedback.text()).toContain('统计完成')
    expect(feedback.text()).toContain('最近统计')
    expect(feedback.text()).toContain('3 项')
    expect(feedback.text()).toContain('8.00 KB')
    expect(ctx.loadStorageInfo).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
