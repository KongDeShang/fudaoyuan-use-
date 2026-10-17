// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { appGlobal } from './helpers/mountView.js'

/**
 * 首页横条（K3）：提交 = 走"选中浮层"的同一条通路（askSelected：开抽屉 + 发送）。
 * chatSession 在这里换成替身 —— 这个用例只钉"横条把话交对了地方"，
 * 发送链路本身由 chatSession 自己的用例覆盖。
 */
vi.mock('../../src/renderer/src/utils/ai/chatSession.js', () => ({
  askSelected: vi.fn()
}))

import { askSelected } from '../../src/renderer/src/utils/ai/chatSession.js'
import AiPromptBar from '../../src/renderer/src/components/home/AiPromptBar.vue'

beforeEach(() => askSelected.mockClear())

describe('首页横条 AiPromptBar（K3）', () => {
  it('输入后提交：askSelected 收到原文，输入框清空', async () => {
    const w = mount(AiPromptBar, { global: appGlobal() })
    await w.find('input').setValue('谁这周还没谈过话')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(askSelected).toHaveBeenCalledWith('谁这周还没谈过话')
    expect(w.find('input').element.value).toBe('')
  })

  it('空输入不发送', async () => {
    const w = mount(AiPromptBar, { global: appGlobal() })
    await w.find('form').trigger('submit')
    expect(askSelected).not.toHaveBeenCalled()
  })

  it('保留"进入完整对话"出口，指向 /ai', () => {
    const w = mount(AiPromptBar, { global: appGlobal() })
    expect(w.find('a').attributes('href')).toContain('/ai')
  })
})
