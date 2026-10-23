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
    exportData: vi.fn(),
    importData: vi.fn(),
    openDataDir: vi.fn(),
    dataStats: { 学生档案: 240, 成绩记录: 1200 },
    loadStorageInfo: vi.fn(),
    cleanupStorageCategory: vi.fn()
  })
}

describe('设置页数据栏', () => {
  it('默认只显示批量导入和一条数据存储状态', () => {
    const wrapper = mount(SettingsDataPane, { props: { ctx: makeCtx() }, global: appGlobal() })
    const rows = wrapper.findAllComponents(SettingsRow)
    expect(rows).toHaveLength(2)
    expect(rows[0].props('label')).toContain('Excel')
    expect(rows[1].props('label')).toBe('本机数据')
    expect(rows[1].props('value')).toBe('8.00 KB')
  })

  it('数据明细按类别显示，只允许缓存和诊断执行清理', async () => {
    const wrapper = mount(SettingsDataPane, { props: { ctx: makeCtx() }, global: appGlobal(), attachTo: document.body })
    await wrapper.findAllComponents(SettingsRow)[1].vm.$emit('action')
    await wrapper.vm.$nextTick()

    const rows = wrapper.findAllComponents(SettingsRow)
    const labels = rows.map(row => row.props('label'))
    expect(labels).toContain('学生与业务记录')
    expect(labels).toContain('缓存与临时文件')

    const cache = rows.find(row => row.props('label') === '缓存与临时文件')
    const business = rows.find(row => row.props('label') === '学生与业务记录')
    expect(cache.props('actionLabel')).toBe('清理')
    expect(business.props('actionLabel')).toBe('')
    wrapper.unmount()
  })
})
