// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import path from 'node:path'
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

  it('会话引擎加载期间重复提交只触发一次', async () => {
    const w = mount(AiPromptBar, { global: appGlobal() })
    await w.find('input').setValue('谁这周还没谈过话')
    const form = w.find('form')
    form.trigger('submit')
    form.trigger('submit')
    await flushPromises()
    expect(askSelected).toHaveBeenCalledTimes(1)
  })

  it('保留"进入完整对话"出口，指向 /ai', () => {
    const w = mount(AiPromptBar, { global: appGlobal() })
    expect(w.find('a').attributes('href')).toContain('/ai')
  })

  it('有显式的打开中状态与防重复闸门，不依赖“清空输入”兜底', () => {
    // jsdom 下 import.meta.url 不是 file scheme，读源码用 cwd（与 mountView.js 同一原因）
    const src = readFileSync(path.join(process.cwd(), 'src/renderer/src/components/home/AiPromptBar.vue'), 'utf8')
    expect(src).toContain('opening')
    expect(src).toMatch(/if \(opening\.value\) return/)
    expect(src).toContain('打开中')
  })
})
