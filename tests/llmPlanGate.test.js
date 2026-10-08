import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 档位「plan」能力的闸门 —— 一次**活的静默失效**的回归。
 *
 * ── 事实 ────────────────────────────────────────────────────────
 * 主进程 `listModels()` 返回的档位数组，字段名是 **`tiers`**
 * （见 `src/main/llm/llmEngine.js` 的 listModels）。而渲染层这里曾读成
 * `list.models` —— `Array.isArray(undefined)` 恒假，于是闸门**永远返回 false**，
 * `tryModelPlan` 在它后面直接 return null：
 *
 *   **3B / 7B 的规划能力一次都没有执行过。**
 *
 * 而档位卡还在宣称这两个档位"能自行把问题拆成查询计划或写操作"，
 * 用户为此下载了 1.9GB 的模型。全部环节**没有一个地方报错**。
 *
 * ── 为什么原来的测试没抓住 ──────────────────────────────────────
 * `stopGeneration.test.js` 与 `tierGapWiring.test.js` 的 mock 都写成
 * `{ok:true, models: []}` —— 那是**错的形状**，正好与错误的读法一致，
 * 于是一起通过了。**mock 必须照着真实形状写**，否则它掩盖的正是它该暴露的。
 * （那两处 mock 已一并改成 `tiers`。）
 *
 * ── 这里测什么 ──────────────────────────────────────────────────
 * 用**真实形状**喂进去，正反两个方向都钉住；另外钉住"读到不存在的字段时
 * 必须拦住"—— 宁可答不了，也不要假装能规划（fail closed）。
 */

let listResult
let statusResult

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__mockStore
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: { confirm: () => Promise.resolve(), prompt: () => Promise.resolve({ value: '' }) }
}))

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => true,
  llmStatus: async () => statusResult,
  llmGenerate: async () => ({ ok: false }),
  llmLoad: async () => ({ ok: false }),
  llmCancel: async () => false,
  llmListModels: async () => listResult
}))

import { currentTierHasPlan } from '../src/renderer/src/utils/ai/chatSession'

beforeEach(() => {
  globalThis.__mockStore = makeStore()
  statusResult = { state: 'ready', currentTierId: 'plus' }
  listResult = {
    ok: true,
    tiers: [{ id: 'plus', capabilities: ['narrate', 'plan'] }],
    current: 'plus'
  }
})

describe('档位 plan 能力闸门', () => {
  it('档位声明了 plan（真实形状 tiers）→ 放行', async () => {
    expect(await currentTierHasPlan()).toBe(true)
  })

  it('0.5B 只声明 narrate → 拦住（它本来就承担不了结构化规划）', async () => {
    statusResult = { state: 'ready', currentTierId: 'light' }
    listResult = { ok: true, tiers: [{ id: 'light', capabilities: ['narrate'] }], current: 'light' }
    expect(await currentTierHasPlan()).toBe(false)
  })

  it('当前档位不在列表里 → 拦住', async () => {
    statusResult = { state: 'ready', currentTierId: 'strong' }
    expect(await currentTierHasPlan()).toBe(false)
  })

  it('字段名对不上（返回 models 而不是 tiers）→ **拦住**，不许静默当成"能规划"', async () => {
    // 这正是 2026-02 之前线上跑的形状。它不报错，只让规划层静默永不执行 ——
    // 所以这里把"读到不存在的字段必须 fail closed"固定成一条用例：
    // 宁可退回规则层如实说"答不了"，也不要让用户以为模型在替他规划。
    listResult = {
      ok: true,
      models: [{ id: 'plus', capabilities: ['narrate', 'plan'] }],
      current: 'plus'
    }
    expect(await currentTierHasPlan()).toBe(false)
  })

  it('没有当前档位 / 列表查询失败 / 查询抛错 → 一律拦住，且不抛', async () => {
    statusResult = { state: 'ready', currentTierId: null }
    expect(await currentTierHasPlan()).toBe(false)

    statusResult = { state: 'ready', currentTierId: 'plus' }
    listResult = { ok: false, error: '引擎没起来' }
    expect(await currentTierHasPlan()).toBe(false)

    listResult = null
    expect(await currentTierHasPlan()).toBe(false)

    // llmStatus 自己也失败时不能把整轮提问带崩
    statusResult = null
    expect(await currentTierHasPlan()).toBe(false)
  })
})
