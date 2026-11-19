// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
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
})

/**
 * 「最后一厘米」批次 4.3：回车提交（多行字段除外）。
 *
 * jsdom 里 Element Plus 的 validate 行为有限，但这两条测的是**事件分流**：
 * 普通输入框的回车要走到同一个 onSubmit；textarea 的回车必须留给换行。
 */
describe('EditorModal：回车提交', () => {
  const mountWith = (fields, modelValue) => mount(EditorModal, {
    props: { fields, modelValue },
    global: appGlobal()
  })

  it('普通输入框里回车 = 提交（与点保存同一个入口）', async () => {
    const w = mountWith([{ key: 'name', label: '姓名', type: 'input', required: true }], { name: '张伟' })
    w.vm.open()
    await w.vm.$nextTick()
    const input = w.find('input')
    expect(input.exists()).toBe(true)
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(w.emitted('submit')).toHaveLength(1)
    expect(w.emitted('submit')[0][0]).toMatchObject({ name: '张伟' })
  })

  it('textarea 里回车不提交（那是换行）', async () => {
    const w = mountWith([{ key: 'reason', label: '说明', type: 'textarea' }], { reason: '第一行' })
    w.vm.open()
    await w.vm.$nextTick()
    const textarea = w.find('textarea')
    expect(textarea.exists()).toBe(true)
    await textarea.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(w.emitted('submit')).toBeUndefined()
  })

  it('输入法组字中的回车不提交（上屏不是确认）', async () => {
    const w = mountWith([{ key: 'name', label: '姓名', type: 'input', required: true }], { name: '张伟' })
    w.vm.open()
    await w.vm.$nextTick()
    const input = w.find('input')
    await input.trigger('keydown', { key: 'Enter', isComposing: true })
    await flushPromises()
    expect(w.emitted('submit')).toBeUndefined()
  })
})
