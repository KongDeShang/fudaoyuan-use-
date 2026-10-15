// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub } from './helpers/mountView.js'

/**
 * 新手引导页的下载按钮（深度测试·第三层：交互走查）。
 *
 * 盯的是一件具体的事：**点了下载之后，按钮还能不能再点**。
 * 原先成功路径里那个 setTimeout 的**回调是空的**（只剩一句注释），
 * 于是按钮永远停在"已开始下载…"——后台下载失败时用户连重试都点不了（死路）。
 */

vi.mock('../../src/renderer/src/utils/modelsClient.js', () => ({
  modelsList: async () => ({ ok: true, models: [{ id: 'strong', name: '7B', installed: false, sizeText: '4.7GB' }] }),
  modelsDownload: async () => ({ ok: true })
}))

import Onboarding from '../../src/renderer/src/components/startup/Onboarding.vue'

installCanvasStub()

const scan = async () => ({ recommendation: { tierId: 'strong' }, hw: { totalMemoryGB: 16 } })

beforeEach(() => {
  window.electronAPI = { hardware: { scan } }
})

const buttonOf = (w) => w.findAll('button').find(b => /下载|已开始下载|已就绪/.test(b.text()))

describe('Onboarding：下载按钮不能变成死路', () => {
  it('点下载 → 短暂停留 → 按钮重新可用', async () => {
    const w = mount(Onboarding, { global: appGlobal() })
    // 走到"有推荐模型"那一步 —— J4 之后模型步在**最后**（watcher 在 step=3 时扫描硬件）
    for (let i = 0; i < 3; i += 1) {
      w.vm.next()
      await w.vm.$nextTick()
    }
    await new Promise(r => setTimeout(r, 50))
    await w.vm.$nextTick()

    const btn = buttonOf(w)
    expect(btn, '没找到下载按钮：步骤=' + w.vm.step).toBeTruthy()
    expect(btn.attributes('disabled')).toBeUndefined()

    await btn.trigger('click')
    await w.vm.$nextTick()
    // 刚点完：按钮是"下载中"且不可点（防连点）
    const during = buttonOf(w)
    expect(during.text()).toContain('已开始下载')
    expect(during.attributes('disabled')).toBeDefined()

    // 停留片刻之后必须放开 —— 这一条就是回归点
    await new Promise(r => setTimeout(r, 1300))
    await w.vm.$nextTick()
    const after = buttonOf(w)
    expect(after.text(), '按钮停在"已开始下载" = 死路').not.toContain('已开始下载')
    expect(after.attributes('disabled'), '按钮仍不可点 = 死路').toBeUndefined()
  })
})
