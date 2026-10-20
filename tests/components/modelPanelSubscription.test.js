// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub, installElectronApi, makeStoreState } from './helpers/mountView.js'

/**
 * 审计 M21：模型页的进度订阅**在 await 之后才注册**，于是"早卸载"时退订失效。
 *
 * `onMounted(async () => { await refresh(); await listTiers(); ...;
 *                          unsubProgress = onModelsProgress(...) })`
 * `onBeforeUnmount(() => unsubProgress())`
 *
 * 在两次 IPC 返回之前切走页面（Settings/模型页不在 keep-alive 白名单里，进出很随意）：
 * 卸载钩子跑的时候 `unsubProgress` 还是那个空函数，随后注册的监听**永远不会被解除**。
 * 表现是反复进出模型页会累积订阅 —— 界面上看不出任何异常，只是同一条下载进度
 * 被回调 N 次、每条都捏着已销毁组件的闭包。
 *
 * 两条用例：**修好之后**早卸载不许注册；正常卸载的那条路照旧要注册并退订（防止
 * "为了修泄漏干脆不注册"这种把功能一起修没了的改法）。
 */

const h = vi.hoisted(() => {
  const mk = () => {
    let resolve
    const promise = new Promise((r) => { resolve = r })
    return { promise, resolve }
  }
  return {
    status: mk(), tiers: mk(), dist: mk(),
    subscribe: vi.fn(),
    unsub: vi.fn()
  }
})
h.subscribe.mockImplementation(() => h.unsub)

vi.mock('../../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => true,
  llmStatus: () => h.status.promise,
  llmListModels: () => h.tiers.promise,
  llmLoad: async () => ({ ok: true }),
  llmGenerate: async () => ({ ok: false, error: '不给生成' }),
  llmCancel: async () => ({ ok: true }),
  llmSwitchModel: async () => ({ ok: true })
}))
vi.mock('../../src/renderer/src/utils/modelsClient', () => ({
  modelsAvailable: () => true,
  modelsList: () => h.dist.promise,
  modelsDownload: async () => ({ ok: true }),
  modelsCancelDownload: async () => ({ ok: true }),
  modelsDelete: async () => ({ ok: true }),
  modelsCleanupLegacy: async () => ({ ok: true, deleted: true }),
  modelsOpenDir: async () => ({ ok: true }),
  onModelsProgress: h.subscribe
}))

const state = makeStoreState({})
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

const ModelPanel = (await import('../../src/renderer/src/components/model/ModelPanel.vue')).default

const flush = () => new Promise((r) => setTimeout(r, 0))

afterEach(() => {
  h.subscribe.mockClear()
  h.unsub.mockClear()
})

describe('模型页：进度订阅的注册时机（审计 M21）', () => {
  it('数据还没回来就卸载 → **根本不注册**（注册了也没人退订）', async () => {
    const w = mount(ModelPanel, { global: appGlobal() })
    await w.vm.$nextTick()
    w.unmount()                       // ← 两次 IPC 还挂着

    // 让 refresh() / listTiers() 的 await 继续跑（原先订阅就是在这一步之后注册的）
    h.status.resolve({ state: 'idle' })
    h.tiers.resolve({ ok: true, tiers: [] })
    h.dist.resolve({ ok: true, models: [] })
    await flush()
    await flush()

    expect(h.subscribe, '卸载之后仍然注册了订阅 —— 它永远不会被退订').not.toHaveBeenCalled()
    expect(h.unsub).not.toHaveBeenCalled()
  })

  it('正常在场：订阅注册一次，卸载时**退订一次**（功能不许被修没）', async () => {
    const w = mount(ModelPanel, { global: appGlobal() })
    await w.vm.$nextTick()

    h.status.resolve({ state: 'idle' })
    h.tiers.resolve({ ok: true, tiers: [] })
    h.dist.resolve({ ok: true, models: [] })
    await flush()
    await flush()

    expect(h.subscribe).toHaveBeenCalledTimes(1)
    w.unmount()
    expect(h.unsub, '正常卸载必须退订').toHaveBeenCalledTimes(1)
  })

  it('反复进出：每次进来注册、出去退订，净订阅不累积', async () => {
    for (let i = 0; i < 3; i++) {
      const w = mount(ModelPanel, { global: appGlobal() })
      await w.vm.$nextTick()
      h.status.resolve({ state: 'idle' })
      h.tiers.resolve({ ok: true, tiers: [] })
      h.dist.resolve({ ok: true, models: [] })
      await flush()
      await flush()
      w.unmount()
    }
    expect(h.subscribe).toHaveBeenCalledTimes(3)
    expect(h.unsub).toHaveBeenCalledTimes(3)   // 净订阅 = 1 - 1 + 1 - 1 + 1 - 1 = 0
  })
})
