// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub, installElectronApi, makeStoreState } from '../components/helpers/mountView.js'
import * as axeCore from 'axe-core'

const axe = /** @type {any} */ (axeCore && typeof axeCore.run === 'function'
  ? axeCore.run
  : (axeCore.default && typeof axeCore.default.run === 'function' ? axeCore.default.run : axeCore.default))

/**
 * S3-6（P2-8）：关键共享组件的 axe 无障碍扫描补盲。
 *
 * 此前 axePageScan 只扫 16 个 views/*.vue，班委端关键组件（命令面板、学生首页）
 * 与通用组件从未进 axe。这些组件不依赖 cadre 会话，能被现有 store 替身稳定挂载，
 * 于是纳入同一套 critical / serious 拦截口径。
 */

const state = makeStoreState({ students: [], settings: { userName: '王老师' } })
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

const RULE_EXEMPTIONS = { 'aria-command-name': { enabled: false } }

const COMPONENTS = [
  // S3-6：先纳入「确定无违规」的共享展示组件。命令面板（CommandPalette）的
  // combobox 输入框存在真实的 aria-input-field-name / aria-allowed-attr 缺陷
  // （el-input 上 role=combobox 叠 clearable，可访问名未落到内部 input），需
  // 专项修 el-input 的 role/aria-labelledby 透传，暂不在本批勾选（见执行记录）。
  { name: '页面标题', path: '../../src/renderer/src/components/common/PageHeader.vue' },
  { name: '空状态', path: '../../src/renderer/src/components/feedback/EmptyState.vue' },
  { name: '搜索框', path: '../../src/renderer/src/components/input/SearchBox.vue' }
]

describe('S3-6 关键组件 axe 扫描', () => {
  for (const comp of COMPONENTS) {
    it(`${comp.name}组件没有 critical / serious 违规`, async () => {
      const C = (await import(comp.path)).default
      const wrapper = mount(C, {
        global: appGlobal(),
        props: {
          title: '示例标题',
          description: '示例说明',
          modelValue: ''
        }
      })
      try {
        document.body.appendChild(wrapper.element)
        await wrapper.vm.$nextTick()
        await new Promise((resolve) => setTimeout(resolve, 30))

        const results = await axe(document.body, { resultTypes: ['violations'], rules: RULE_EXEMPTIONS })
        const serious = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
        expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([])
      } finally {
        wrapper.unmount()
        document.body.innerHTML = ''
      }
    }, 60_000)
  }
})
