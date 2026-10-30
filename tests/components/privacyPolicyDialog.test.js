// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal } from './helpers/mountView.js'
import PrivacyPolicyDialog from '../../src/renderer/src/components/settings/PrivacyPolicyDialog.vue'

const globalOptions = { ...appGlobal(), stubs: { teleport: true } }

describe('隐私政策弹窗', () => {
  it('展示本地优先与出网边界的核心条款', async () => {
    const w = mount(PrivacyPolicyDialog, { global: globalOptions, props: { modelValue: true }, attachTo: document.body })
    await w.vm.$nextTick()
    const text = w.text() || ''
    expect(text).toContain('本地优先')
    expect(text).toContain('不上传到任何服务器')
    expect(text).toContain('激活码在本机离线校验')
    expect(text).toContain('卸载程序与「恢复出厂设置」都会删除')
    expect(text).toContain('恢复出厂设置')
    // 第二梯队补全的四块：谁能看 / 保留周期 / 崩溃报告 / 未成年人
    expect(text).toContain('谁能看到数据')
    expect(text).toContain('操作日志默认保留 30 天')
    expect(text).toContain('崩溃报告')
    expect(text).toContain('未成年人信息')
    w.unmount()
  })

  it('点击“我知道了”发出关闭事件', async () => {
    const w = mount(PrivacyPolicyDialog, { global: globalOptions, props: { modelValue: true } })
    await w.vm.$nextTick()
    const btn = w.findAll('button').find(b => b.text().includes('我知道了'))
    expect(btn).toBeTruthy()
    await btn.trigger('click')
    expect(w.emitted('update:modelValue')).toBeTruthy()
    expect(w.emitted('update:modelValue').at(-1)).toEqual([false])
  })
})
