import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 「答不上来时把原因指向档位」这条链的**接线**（2026-10-08 立 · 2026-10-20 改口径）。
 *
 * 上游两段各自有测试（tierGap.test.js 守话术本身、aiLayout/chatAuthority 守界面），
 * 但**中间那一步才是最容易断的**：话术写好了、界面按钮也挂好了，
 * 而 chatSession 里那一句拼接没接上 —— 表现就是"说了没用"，两边都绿。
 *
 * 批次 4 起：档位话术**不再拼进正文**，改存在 `msg.tierGapNote`（气泡底部一行淡字）。
 * 2026-10-20 起：tierGapNote 的话术**不再出现"升级/档位"字样**，界面也不再有
 * 「换更强的本地模型 / 看档位对比」出口。这里钉的是**真的走一遍 sendMessage**
 * 之后气泡上有什么：
 *   · 模型好好的还是答不了 → tierGapNote 是"没答上来"的如实说明 + 旗子；正文只剩 help 两句；
 *   · 网页预览（没有本地模型这回事）→ **一个字都不加**，也不给按钮；
 *   · 正常答得出来的问法 → 不许带旗子（别把"答案"也挂上"我答不了"的出口）。
 *
 * 只换掉 llmClient 这一个边界（真碰硬件的那一层），其余全用真货：
 * 规则层、装配口、拼接、落盘白名单都在被测范围内。
 */

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__mockStore
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: { confirm: () => Promise.resolve(), prompt: () => Promise.resolve({ value: '' }) }
}))

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => globalThis.__llm.available,
  llmStatus: async () => ({ state: globalThis.__llm.state, currentTierId: 'plus' }),
  llmGenerate: async () => ({ ok: false, error: '这一组用例只测规则层那一刻的接线' }),
  llmLoad: async () => ({ ok: false }),
  llmCancel: async () => false,
  // 字段名是 tiers，不是 models —— 详见 tests/llmPlanGate.test.js 里记的那次漂移
  llmListModels: async () => ({ ok: true, tiers: [], current: 'plus' })
}))

import {
  messages, busy, noModel, llmState, sendMessage
} from '../src/renderer/src/utils/ai/chatSession'

beforeEach(() => {
  const store = makeStore()
  store.conversations = []
  store.markDirty = () => {}
  // 这组用例只测"规则层答不了之后的档位接线"；关掉 Agent 自动抢占，
  // 避免自由对话分支另行改写成 casualFallback，从而绕开 tierGap 这条链。
  store.settings = { ...(store.settings || {}), aiAgentPriority: false }
  globalThis.__mockStore = store
  // 默认：网页预览（没有本地模型这回事）—— 每一条用例自己往上调
  globalThis.__llm = { available: false, state: 'unavailable' }
  messages.value = []
  busy.value = false
  noModel.value = false
  llmState.value = 'unavailable'
})

/** 问一句，等这一轮走完，取最后一条助手消息。
 *  这类用例等的是"气泡上有什么"，不是打字节奏 —— 结论整段上屏
 *  （charDelay 0），避免思考过程渐显把 await sendMessage 拖到超时边缘。 */
async function ask (q, opts = {}) {
  await sendMessage(q, { ...opts, typewriter: { charDelay: 0 } })
  const list = messages.value.filter(m => m.role === 'assistant')
  return list[list.length - 1]
}

const BASIC = { tierId: 'basic', tierLabel: '基础版' }

describe('答不了时：tierGapNote 如实说明，不含升级/档位话术', () => {
  it('模型就绪、问题太难 → 正文给出具体引导 + tierGap 旗子，气泡话术无"档位/升级"', async () => {
    globalThis.__llm = { available: true, state: 'ready' }
    const msg = await ask('今天天气怎么样', BASIC)
    expect(msg.authority).toContain('不在本机工作台的数据范围里')
    // 话术留在气泡底部，不挤进正文
    expect(msg.authority).not.toContain('当前档位')
    expect(msg.tierGapNote).toContain('没答上来')
    expect(msg.tierGapNote).not.toContain('档位')
    expect(msg.tierGapNote).not.toContain('升级')
    expect(msg.tierGap).toBe(true)
  })

  it('没装模型（noModel）→ 说"还没就绪"，引导去下载/启用（非升级）', async () => {
    globalThis.__llm = { available: true, state: 'idle' }
    noModel.value = true
    const msg = await ask('今天天气怎么样', BASIC)
    expect(msg.tierGapNote).toContain('本地模型还没就绪')
    expect(msg.tierGapNote).toContain('本地模型')
    expect(msg.tierGapNote).not.toContain('升级')
    expect(msg.tierGap).toBe(true)
  })

  it('模型还在加载 → 只说"等一下"，**不给档位入口**（说档位不够是指错路）', async () => {
    globalThis.__llm = { available: true, state: 'loading' }
    const msg = await ask('今天天气怎么样', BASIC)
    expect(msg.tierGapNote).toContain('还在加载')
    expect(msg.tierGap).toBe(false)
  })

  it('网页预览（unavailable）→ 一个字都不加，也不给按钮', async () => {
    const msg = await ask('今天天气怎么样', BASIC)
    expect(msg.authority).toContain('不在本机工作台的数据范围里')
    expect(msg.authority).not.toContain('档位')
    expect(msg.tierGapNote).toBe('')
    expect(msg.tierGap).toBe(false)
  })

  it('搭不出档位名时也不崩（不传 opts 的老调用点），且话术不含档位', async () => {
    globalThis.__llm = { available: true, state: 'ready' }
    const msg = await ask('今天天气怎么样', {})
    expect(msg.tierGapNote).toContain('没答上来')
    expect(msg.tierGapNote).not.toContain('undefined')
    expect(msg.tierGapNote).not.toContain('档位')
    expect(msg.tierGap).toBe(true)
  })

  it('答得出来的问法**不带**旗子（别把答案也挂上"我答不了"的出口）', async () => {
    globalThis.__llm = { available: true, state: 'ready' }
    const msg = await ask('这个月考勤怎么样', BASIC)
    expect(msg.tierGap).toBe(false)
    expect(msg.tierGapAction).toBe('')
    expect(msg.tierGapNote).toBe('')
    expect(msg.authority).not.toContain('当前档位')
  })

  /**
   * 出口动作仍由数据层算（tierGapRemedy 未动，供排查/埋点），
   * 但**气泡话术不再出现"升级/档位/换更强模型"** —— 2026-10-20 红线。
   */
  it('本机装的是增强档：action 仍算 upgrade/download，话术却是如实的"没答上来"', async () => {
    globalThis.__llm = { available: true, state: 'ready' }
    const basic = await ask('今天天气怎么样', BASIC)
    expect(basic.tierGapAction).toBe('upgrade')
    expect(basic.tierGapNote).toContain('没答上来')
    expect(basic.tierGapNote).not.toContain('升级')

    const flagship = await ask('今天天气怎么样', { tierId: 'flagship', tierLabel: '旗舰版' })
    expect(flagship.tierGapAction).toBe('download')
    expect(flagship.tierGapNote).toContain('没答上来')
    expect(flagship.tierGapNote).not.toContain('模型与联网')
    expect(flagship.tierGapNote).not.toContain('「强力档」')
    expect(flagship.tierGapNote).not.toContain('升级')
  })

  it('"你说的是哪位学生"的反问也不带旗子（该说的是说全名，不是介绍档位）', async () => {
    globalThis.__llm = { available: true, state: 'ready' }
    globalThis.__mockStore.students = [
      { id: 'a', name: '杨杰', class: '24机械1班', gender: '男' },
      { id: 'b', name: '杨彬', class: '24机械2班', gender: '男' }
    ]
    const msg = await ask('杨同学最近怎么样', BASIC)
    // 候选人只在**可点的问法**里（正文那句是"你是想问哪方面"，不带名字）
    expect((msg.suggest || []).map(q => q.text)).toContain('杨杰的情况怎么样')
    expect(msg.clarify).toBe(true)
    expect(msg.tierGap).toBe(false)
    expect(msg.tierGapNote).toBe('')
    expect(msg.authority).not.toContain('档位')
  })
})

describe('档位话术不许带数字（兜底回答那条既存判据是从 plain 上验的）', () => {
  it('tierGapNote 里没有阿拉伯数字', async () => {
    globalThis.__llm = { available: true, state: 'ready' }
    const msg = await ask('今天天气怎么样', BASIC)
    expect(msg.tierGapNote.length).toBeGreaterThan(0)
    expect(msg.tierGapNote).not.toMatch(/\d/)
  })
})
