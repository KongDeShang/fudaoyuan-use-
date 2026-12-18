// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub, installElectronApi, makeStoreState } from '../components/helpers/mountView.js'
import * as axeCore from 'axe-core'

const axe = /** @type {any} */ (axeCore && typeof axeCore.run === 'function'
  ? axeCore.run
  : (axeCore.default && typeof axeCore.default.run === 'function' ? axeCore.default.run : axeCore.default))

/**
 * T-7/R2-7：axe 按页扫描（16 个核心页冒烟）。critical / serious 违规直接失败；
 * 中低严重度仅报告不拦截。
 */

const state = makeStoreState({ students: [], settings: { userName: '王老师' } })
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

const PAGES = [
  { name: '设置', path: '../../src/renderer/src/views/Settings.vue' },
  { name: '首页', path: '../../src/renderer/src/views/Home.vue' },
  { name: '学生名单', path: '../../src/renderer/src/views/Students.vue' },
  { name: '成绩', path: '../../src/renderer/src/views/Scores.vue' },
  { name: '考勤', path: '../../src/renderer/src/views/Attendance.vue' },
  { name: '谈话', path: '../../src/renderer/src/views/Talks.vue' },
  { name: '待办', path: '../../src/renderer/src/views/Tasks.vue' },
  { name: '评议', path: '../../src/renderer/src/views/Reviews.vue' },
  // R2-7：无障碍扩面（核心业务页）
  { name: '评优榜样', path: '../../src/renderer/src/views/Honor.vue' },
  { name: '家庭困难', path: '../../src/renderer/src/views/Finance.vue' },
  { name: '党团发展', path: '../../src/renderer/src/views/Party.vue' },
  { name: '假期动向', path: '../../src/renderer/src/views/Leave.vue' },
  { name: '科创竞赛', path: '../../src/renderer/src/views/Comp.vue' },
  { name: '班团组织', path: '../../src/renderer/src/views/Org.vue' },
  { name: '批量导入', path: '../../src/renderer/src/views/ImportCenter.vue' },
  { name: '操作日志', path: '../../src/renderer/src/views/Logs.vue' }
]

/** 规则级豁免（有说明才允许）：
 *  aria-command-name：Element Plus el-collapse 头部按钮在 jsdom 下误报
 *  （真实浏览器文本内容可作可访问名），键盘可达性由 v-activate 源码守卫钉住。
 */
const RULE_EXEMPTIONS = { 'aria-command-name': { enabled: false } }

describe('T-7 axe 页面扫描（16 个核心页，R2-7 扩面）', () => {
  for (const page of PAGES) {
    it(`${page.name}页没有 critical / serious 违规`, async () => {
      const View = (await import(page.path)).default
      const wrapper = mount(View, { global: appGlobal() })
      document.body.appendChild(wrapper.element)
      await wrapper.vm.$nextTick()
      await new Promise((resolve) => setTimeout(resolve, 50))

      const results = await axe(document.body, { resultTypes: ['violations'], rules: RULE_EXEMPTIONS })
      const serious = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
      expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([])
      wrapper.unmount()
      document.body.innerHTML = ''
      // 设置页动态挂载 + axe 扫描在满载全量并发时可能超过 30s（单独跑约 3s）；放宽超时避免误报。
    }, 120_000)
  }
})
