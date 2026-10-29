// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ElForm } from 'element-plus'
import { appGlobal, installCanvasStub } from './helpers/mountView.js'

/**
 * 共用编辑器 EditorModal 的三个交互保证（深度测试·第三层）。
 *
 * ⚠️ **本文件不测"校验不过就不提交"** —— 不是漏了，是环境测不了：
 * 连一个最小的 Element Plus 表单（`required` + 空值）在 jsdom 里
 * `validate()` 也**不 reject**（实测 EP 2.14.6）。那是 jsdom/EP 的限制，
 * **不是应用的行为** —— 拿它当断言写下来，就等于用一个永远为真的用例假装盖住了校验，
 * 比没有用例更糟。真要覆盖校验行为，得在真浏览器里跑（E2E），已记在深度测试记录里。
 *
 * 这里测的三条与 EP 无关、且在 jsdom 里可判：
 *   ① 防连点：连点两次只提交一次（同一个函数里的 saving 守卫）；
 *   ② 提交后 saving 复位（按钮不会一直转）；
 *   ③ 表单确实开了 scroll-to-error（本次补的：出错字段在屏幕外时要滚过去）。
 */

vi.mock('../../src/renderer/src/stores/appStore.js', () => ({
  useAppStore: () => ({ settings: {}, students: [], markDirty: () => {}, dataRevision: 0 })
}))

import EditorModal from '../../src/renderer/src/components/modal/EditorModal.vue'

installCanvasStub()

const FIELDS = [{ key: 'name', label: '姓名', type: 'text', required: true }]

const mountEditor = (modelValue = { name: '张伟' }) => mount(EditorModal, {
  props: { fields: FIELDS, modelValue },
  global: appGlobal()
})

describe('EditorModal：提交这件事的交互保证', () => {
  it('防连点：快速连点两次，只提交一次', async () => {
    const w = mountEditor()
    w.vm.open()
    await w.vm.$nextTick()
    // 两次不等待地调用（正是"手快双击"的形状）
    const first = w.vm.submit()
    const second = w.vm.submit()
    await Promise.all([first, second])
    await w.vm.$nextTick()
    expect(w.emitted('submit')).toHaveLength(1)
  })

  it('提交之后按钮不留在"保存中"（saving 必须复位）', async () => {
    const w = mountEditor()
    w.vm.open()
    await w.vm.$nextTick()
    await w.vm.submit()
    await w.vm.$nextTick()
    const btn = w.findAll('button').find(b => /保存|确定/.test(b.text()))
    expect(btn).toBeTruthy()
    expect(btn.classes().join(' ')).not.toContain('is-loading')
  })

  it('表单开了 scroll-to-error（长表单里出错字段在屏幕外时要滚过去）', async () => {
    const w = mountEditor()
    w.vm.open()
    await w.vm.$nextTick()
    expect(w.findComponent(ElForm).props('scrollToError')).toBe(true)
  })

  it('E-3：错误字段的 aria-invalid/aria-describedby 收口已接线（源码守卫）', () => {
    // jsdom 里 EP 校验不 reject（见文件头说明），aria 挂接发生在校验失败分支，
    // 只能用源码守卫钉住接线，真浏览器行为留给 E2E。
    const fs = require('node:fs')
    const src = fs.readFileSync(require.resolve('../../src/renderer/src/components/modal/EditorModal.vue'), 'utf8')
    expect(src).toContain("control.setAttribute('aria-invalid', 'true')")
    expect(src).toContain("control.setAttribute('aria-describedby', msg.id)")
    expect(src).toContain('clearErrorAria()')
    expect(src).toContain('role="alert" aria-live="assertive"')
  })
})
