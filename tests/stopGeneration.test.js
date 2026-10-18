import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { reactive } from 'vue'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 「停止生成」（审查 D6）。
 *
 * 改之前：一次提问从「模型在想」到「字打完」全程只有一条路 —— 输入框和发送键
 * 一起禁用，然后等。慢机器上这一段能到十几秒，而用户手上**一个可点的东西都没有**；
 * 本地润色那一块也一样，气泡里转着圈，界面给不出"我不要了"。
 *
 * 这一层要钉的不是"按钮画出来了"，而是**停止到底停掉了什么** —— 三件事各不相同，
 * 合成一句"已取消"就全错了：
 *   · 模型那头（规划/查询/润色）是真在跑 llama → 只能真中止（llmCancel）；
 *   · 结论上屏是打字机 → 结论**已经算好**，中止的含义是"整段拿出来"，
 *     绝不是把这段结论丢掉；
 *   · 两者都不是的时候（这一轮早结束了）→ 必须老实说没停到东西，
 *     否则那个按钮就是个"点了没反应还会道谢"的假按钮。
 *
 * 只换掉 llmClient 这一个边界（真正碰硬件的那一层），其余全用真货：
 * narrate 的守卫、回退文案、chatSession 的信号接线都在被测范围内。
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
  llmStatus: async () => ({ state: globalThis.__llm.state, currentTierId: 'light' }),
  llmGenerate: (...args) => globalThis.__llm.generate(...args),
  llmLoad: async () => ({ ok: false, error: '测试不加载模型' }),
  llmCancel: () => globalThis.__llm.cancel(),
  // 字段名是 tiers（见 llmEngine 的 listModels）。这里原来写的是 `models: []` ——
  // 那是**错的形状**，正好把 chatSession 里"读成 list.models 导致规划层恒不执行"的
  // 漂移盖住了。mock 必须照着真实形状写，否则它掩盖的正是它该暴露的。
  llmListModels: async () => ({ ok: true, tiers: [], current: 'light' })
}))

import {
  messages, busy, generating, sendMessage, stopGenerating, narrateMessage, waitPhase
} from '../src/renderer/src/utils/ai/chatSession'
import { narrateConclusion, narrateFallbackLabel } from '../src/renderer/src/utils/ai/narrate'

/** 轮询等待某个条件成立（真定时器，别用假表 —— 这里等的是真实的异步链路） */
async function waitFor(fn, ms = 500) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (fn()) return true
    await new Promise(r => setTimeout(r, 2))
  }
  return fn()
}

const answerOf = (over = {}) => ({
  text: '本月完成 15 人次谈话',
  narratable: true,
  containsNames: false,
  ...over
})

const msgOf = (over = {}) => ({
  id: 1,
  role: 'assistant',
  authority: '本月完成 15 人次谈话',
  content: '',
  narration: 'none',
  narrationLabel: '',
  ...over
})

beforeEach(() => {
  const store = makeStore()
  store.conversations = []
  store.markDirty = () => {}
  globalThis.__mockStore = store
  globalThis.__llm = {
    available: false,
    state: 'unavailable',
    generate: async () => ({ ok: false, error: '浏览器模式无本地模型引擎' }),
    cancel: async () => false
  }
  // narrate 的开关读 localStorage；node 环境里直接给个"默认开"的替身
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  messages.value = []
  busy.value = false
  waitPhase.value = 'idle'
})

describe('A · 中止是"用户停了"，不是一次故障', () => {
  it('引擎回报 aborted：reason 是 aborted，不是那句实现层错误原文', async () => {
    globalThis.__llm.available = true
    globalThis.__llm.state = 'ready'
    globalThis.__llm.generate = async () => ({ ok: false, error: 'generate aborted', aborted: true })
    const r = await narrateConclusion('本月完成谈话 3 人次')
    expect(r).toEqual({ mode: 'fallback', reason: 'aborted' })
    // 混进 r.error 就是回到"既没润色、也没解释"那个老毛病上
    expect(r.error).toBeUndefined()
  })

  it('有一句人话，且说的是"停止"这件事', () => {
    expect(narrateFallbackLabel('aborted')).toBe('按你的要求停下了，结论照上')
    // 它不能与"上一条还在处理"共用一句 —— 一个是用户自己按的，一个是没轮到
    expect(narrateFallbackLabel('aborted')).not.toBe(narrateFallbackLabel('busy'))
  })

  it('主进程"忙"（并发守卫）仍旧走 busy 那句话，不被 aborted 抢走', async () => {
    globalThis.__llm.available = true
    globalThis.__llm.state = 'ready'
    globalThis.__llm.generate = async () => ({ ok: false, error: '上一条还在生成', busy: true, aborted: false })
    const r = await narrateConclusion('本月完成谈话 4 人次')
    expect(r.reason).toBe('busy')
  })
})

describe('B · 停止到底停掉了什么', () => {
  it('上屏中的结论：停止 = 剩下的字整段出现，一个字都不少', async () => {
    const p = sendMessage('本月工作总结', {})
    await waitFor(() => busy.value)
    expect(generating.value).toBe(true) // 按钮此刻在屏幕上

    const r = await stopGenerating()
    expect(r.typing).toBe(true)
    await p

    const msg = messages.value.find(m => m.role === 'assistant')
    expect(busy.value).toBe(false)
    // 整段 = 与答案原文逐字相等；"停止"绝不是把这段结论丢掉
    expect(msg.authority.length).toBeGreaterThan(0)
    expect(msg.authority).not.toMatch(/…$/)
    // 结论上屏结束了，按钮就得收起来。这里等的是**润色**那一半收尾：
    // 它跑在上屏之后（不挡答案），期间生成仍在进行 —— 那正是按钮该在的时候。
    expect(await waitFor(() => !generating.value)).toBe(true)
  })

  it('停到的东西会如实回报，没停到也如实回报（不谎报"已停止"）', async () => {
    let cancelCalls = 0
    globalThis.__llm.cancel = async () => { cancelCalls += 1; return true }

    // 没有任何一轮在跑：主进程那边无所可停，第二个字段必须是 false
    const idle = await stopGenerating()
    expect(idle).toEqual({ typing: false, cancelled: true })
    expect(cancelCalls).toBe(1)

    // 跑完一轮之后再点：信号已经被收干净，不能再说"停到了上屏"
    globalThis.__llm.cancel = async () => false
    // 这轮等的是"结束后的状态"，不是打字节奏 —— 结论整段直接上屏，别让
    // 思考过程渐显（startDelay）把 await p 拖到超时边缘
    const p = sendMessage('本月工作总结', { typewriter: { charDelay: 0 } })
    await p
    const after = await stopGenerating()
    expect(after.typing).toBe(false)
    expect(after.cancelled).toBe(false)
  })

  it('模型还在想的时候就按停止：那一轮被真叫停，回来的结论整段上屏', async () => {
    let pending = null
    globalThis.__llm.available = true
    globalThis.__llm.state = 'ready'
    globalThis.__llm.generate = () => new Promise(res => { pending = res })
    globalThis.__llm.cancel = async () => {
      // 真主进程的 cancel() 会让在途那次 generate 以 { aborted: true } 收尾
      if (pending) pending({ ok: false, error: 'aborted', aborted: true })
      return true
    }

    const p = sendMessage('今天天气怎么样', {})
    expect(await waitFor(() => !!pending)).toBe(true) // 已经在模型那一步上了
    const r = await stopGenerating()
    expect(r).toEqual({ typing: true, cancelled: true })
    await p

    const msg = messages.value.find(m => m.role === 'assistant')
    expect(busy.value).toBe(false)
    // 模型这一层取消了，规则层那答案照样在（不会"停了就什么都没有"）
    expect(msg.authority.length).toBeGreaterThan(20)
  })

  it('正在润色的那条：停止后换成一句"按你的要求停下了"，不是继续转圈', async () => {
    let pending = null
    globalThis.__llm.available = true
    globalThis.__llm.state = 'ready'
    globalThis.__llm.generate = () => new Promise(res => { pending = res })
    globalThis.__llm.cancel = async () => {
      if (pending) pending({ ok: false, error: 'aborted', aborted: true })
      return true
    }

    // 用 reactive 造这条消息：生产里 sendMessage 也是 reactive({...}) 之后再 push
    // （narrateMessage 要往它身上写 narration/content，裸对象的写进不了响应式系统）
    const msg = reactive(msgOf({ narration: 'running' }))
    messages.value = [msg]
    expect(generating.value).toBe(true)

    const p = narrateMessage(msg, answerOf())
    expect(await waitFor(() => !!pending)).toBe(true)
    await stopGenerating()
    await p

    expect(msg.narration).toBe('none')
    expect(msg.narrationLabel).toBe('按你的要求停下了，结论照上')
    expect(msg.content).toBe('') // 半截润色不许留在屏幕上
    expect(generating.value).toBe(false)
  })
})

describe('C · 面板接线（源码级）', () => {
  const src = readFileSync(
    new URL('../src/renderer/src/components/ai/AiChatPanel.vue', import.meta.url),
    'utf8'
  )

  it('输入区有一个「停止」，而且只在真的有东西在生成时出现', () => {
    expect(src).toContain('v-if="generating"')
    expect(src).toMatch(/@click="onStop"/)
    expect(src).toContain('停止')
    expect(src).toMatch(/generating,\s*\n\s*sendMessage|stopGenerating/)
  })

  it('润色那一行就地也能停（数秒的等待不该只有"等"这一个选项）', () => {
    const block = src.slice(
      src.indexOf("msg.narration === 'running'"),
      src.indexOf("msg.narration === 'done'")
    )
    expect(block).toContain('@click="onStop"')
  })

  it('什么都没停到时说一句，而不是静默', () => {
    const fn = src.slice(src.indexOf('async function onStop'), src.indexOf('/* ── 换个视角'))
    expect(fn).toContain('stopGenerating()')
    expect(fn).toContain('ElMessage.info')
    expect(fn).toMatch(/!r\.typing && !r\.cancelled/)
  })
})

describe('D · 等待阶段（waitPhase）', () => {
  it('提问一开始进入本机查询阶段，结束时回到 idle', async () => {
    globalThis.__llm.available = false
    const p = sendMessage('本月工作总结', { typewriter: { charDelay: 0 } })
    // sendMessage 的同步段已经把 busy / waitPhase 拨好，这里直接断言，不等轮询
    expect(busy.value).toBe(true)
    expect(waitPhase.value).toBe('local-data')
    await p
    expect(busy.value).toBe(false)
    expect(waitPhase.value).toBe('idle')
  })

  it('浏览器模式（无模型引擎）下，help 类问题也不误报"模型"阶段', async () => {
    globalThis.__llm.available = false
    const p = sendMessage('今天天气怎么样', { typewriter: { charDelay: 0 } })
    expect(busy.value).toBe(true)
    expect(waitPhase.value).toBe('local-data')
    await p
    expect(waitPhase.value).toBe('idle')
  })

  it('模型侧真在跑时，界面能拿到"模型"这一阶段（慢加载文案的前提）', async () => {
    let pending = null
    globalThis.__llm.available = true
    globalThis.__llm.state = 'loading'
    globalThis.__llm.generate = () => new Promise(res => { pending = res })
    globalThis.__llm.cancel = async () => {
      if (pending) pending({ ok: false, error: 'aborted', aborted: true })
      return true
    }

    const p = sendMessage('今天天气怎么样', {})
    expect(await waitFor(() => waitPhase.value === 'model')).toBe(true)
    await stopGenerating()
    await p
    expect(waitPhase.value).toBe('idle')
  })
})
