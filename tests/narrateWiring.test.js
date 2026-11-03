import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 叙述层接线（`chatSession.narrateMessage`）。
 *
 * 这一层测的不是"润色得好不好"（那是 0.5B 的事，测不了），而是**接线的边界**：
 *   · 什么时候**根本不碰**模型（不可叙述 / 空结论 / 用户关了开关）——
 *     隐私规则就是在这一脚生效的，模型没被调用过才算数；
 *   · 结果怎么落到消息上（成功补 content、失败**清掉** content）；
 *   · 一次只跑一条（本地模型单会话，两条并发会互相打断）；
 *   · 写回之前那条消息还在不在。
 *
 * 断言失败时的可读性也很重要：这里的每个用例都对应界面上一种**具体样子**
 * （"这屏上有两条有润色、一条没有，也没有一句解释"），而不是抽象的返回码。
 *
 * narrate.js 只被换掉"真正去生成"的那一脚：开关判断、回退文案全部用真货 ——
 * 换成假的就等于把要测的规则一起测掉了。
 */

vi.mock('../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => globalThis.__mockStore
}))

/** ElMessage 需要 document（node 环境没有）——静默 mock，与 writeConfirm.test.js 同款 */
vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: { confirm: () => Promise.resolve(), prompt: () => Promise.resolve({ value: '' }) }
}))

vi.mock('../src/renderer/src/utils/ai/narrate', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, narrateConclusion: (...args) => globalThis.__narrate(...args) }
})

import { messages, narrateMessage } from '../src/renderer/src/utils/ai/chatSession'

/** 规则层算出来的一份答案（只带 narrateMessage 会读的那几个字段） */
const answerOf = (over = {}) => ({
  text: '本月完成 15 人次谈话',
  narratable: true,
  containsNames: false,
  ...over
})

/** chatSession 里那条已经上屏的消息 */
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
  // persistConversation 会写 store.conversations 并 markDirty —— 假 store 补齐这两件
  const store = makeStore()
  store.conversations = []
  store.markDirty = () => {}
  globalThis.__mockStore = store
  globalThis.__narrateCalls = []
  // 默认：模型没吐出东西（回退路径里最不起眼的一种，正好当"无人问津"的底）
  globalThis.__narrate = async (t) => {
    globalThis.__narrateCalls.push(t)
    return { mode: 'fallback', reason: 'empty-output' }
  }
  messages.value = []
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('什么时候根本不碰模型', () => {
  it('不可叙述的结论（暂无数据、统计出错）压根不调模型，也不吭声', async () => {
    const msg = msgOf()
    messages.value = [msg]
    const r = await narrateMessage(msg, answerOf({ narratable: false }))
    expect(r).toBeNull()
    expect(globalThis.__narrateCalls).toHaveLength(0)
    expect(msg.narration).toBe('none')
    // 给每条"暂无成绩数据"下面挂一句"没有润色"纯粹是噪音
    expect(msg.narrationLabel).toBe('')
  })

  it('结论含真实姓名：不送模型，而且**说清楚是隐私规则**，不是"这条答得不好"', async () => {
    // narratable 为假有两种原因，界面上必须分得开：一屏里有的结论有润色块、
    // 有的没有，不说清楚就只能被理解成随机故障
    const msg = msgOf()
    messages.value = [msg]
    await narrateMessage(msg, answerOf({ narratable: false, containsNames: true }))
    expect(globalThis.__narrateCalls).toHaveLength(0)
    expect(msg.narrationLabel).toBe('这条涉及学生姓名，就直接给你原始结论了')
  })

  it('结论是空的（只有空白）不调模型', async () => {
    const msg = msgOf()
    messages.value = [msg]
    expect(await narrateMessage(msg, answerOf({ text: '   ' }))).toBeNull()
    expect(globalThis.__narrateCalls).toHaveLength(0)
  })

  it('用户关掉润色开关：一次都不调（慢机器上的逃逸阀）', async () => {
    vi.stubGlobal('localStorage', { getItem: () => '0', setItem: () => {} })
    const msg = msgOf()
    messages.value = [msg]
    expect(await narrateMessage(msg, answerOf())).toBeNull()
    expect(globalThis.__narrateCalls).toHaveLength(0)
    expect(msg.narration).toBe('none')
    // 开关就在面板上，不必每条结论下面再提醒一次
    expect(msg.narrationLabel).toBe('')
  })
})

describe('结果怎么落到消息上', () => {
  it('润色成功：补一块 content、标 done，权威结论一个字都不动', async () => {
    const msg = msgOf()
    messages.value = [msg]
    globalThis.__narrate = async () => ({ mode: 'local', text: '这个月一共完成了 15 人次谈话。' })
    const r = await narrateMessage(msg, answerOf())
    expect(r.mode).toBe('local')
    expect(msg.content).toBe('这个月一共完成了 15 人次谈话。')
    expect(msg.narration).toBe('done')
    expect(msg.narrationLabel).toBe('')
    // 两块并列而不是覆盖：0.5B 会把并列句的意思改反，而校验拦不住
    expect(msg.authority).toBe('本月完成 15 人次谈话')
  })

  it('数字校验没过：把润色文本**清掉**并写回退原因，绝不留一半', async () => {
    // 留着上一轮/半截的润色文本再挂一句"未通过校验"，屏幕上就是一份
    // 用户会当真的润色 —— 那正是这个项目最不肯接受的那种"假装成功"
    const msg = msgOf({ content: '上一轮残留的润色', narration: 'done' })
    messages.value = [msg]
    globalThis.__narrate = async () => ({ mode: 'fallback', reason: 'number-mismatch' })
    await narrateMessage(msg, answerOf())
    expect(msg.content).toBe('')
    expect(msg.narration).toBe('none')
    expect(msg.narrationLabel).toBe('另一版和你的数据对不上，就没有采用')
  })

  it('形状/复读校验没过：文案换成"内容校验"，不把两件事说成一件', async () => {
    // 真实 reason 由 narrateValidators 给（shape-question / shape-echo / shape-echo-prompt…），
    // 这里挑一个真的取值，免得用例钉的是一个世上不存在的字符串
    const msg = msgOf()
    messages.value = [msg]
    globalThis.__narrate = async () => ({ mode: 'fallback', reason: 'shape-question' })
    await narrateMessage(msg, answerOf())
    expect(msg.narrationLabel).toBe('另一版和原始内容对不上，就没有采用')
  })

  it('模型加载失败也如实说（沉默才是真正消耗信任的那种失败）', async () => {
    const msg = msgOf()
    messages.value = [msg]
    globalThis.__narrate = async () => ({ mode: 'fallback', reason: 'load-failed' })
    await narrateMessage(msg, answerOf())
    expect(msg.narrationLabel).toBe('准备中，这次先用原始结论')
  })

  it('narrate 意外抛错不把这一轮带崩，照样按"这条没润色"收尾', async () => {
    const msg = msgOf()
    messages.value = [msg]
    globalThis.__narrate = async () => { throw new Error('IPC 断了') }
    const r = await narrateMessage(msg, answerOf())
    expect(r.mode).toBe('fallback')
    expect(r.reason).toBe('failed')
    expect(msg.narration).toBe('none')
    expect(msg.narrationLabel).toBeTruthy()
  })

  it('生成期间会话被清空：结果不写回一个已经不在列表里的气泡，临时态也收干净', async () => {
    const msg = msgOf()
    messages.value = [msg]
    globalThis.__narrate = async () => ({ mode: 'local', text: '润色' })
    const p = narrateMessage(msg, answerOf())
    messages.value = []                       // 生成还没回来，用户清空了会话
    const r = await p
    expect(r.mode).toBe('local')
    expect(msg.content).toBe('')
    expect(msg.narration).toBe('none')        // 不留一个永远"正在润色"的对象
  })
})

describe('一次只润色一条', () => {
  it('正在生成时来的第二条：跳过并如实说"正忙"，不去打断第一条', async () => {
    // 本地模型是单会话的（主进程只有一个 activeController），两条并发会互相打断。
    // 跳过而不是排队：排队的话用户看到的是"润色总比我的问题慢三步"，比没有更费解。
    const a = msgOf({ id: 1 })
    const b = msgOf({ id: 2 })
    messages.value = [a, b]
    let release
    globalThis.__narrate = (t) => {
      globalThis.__narrateCalls.push(t)
      return new Promise((res) => { release = res })
    }

    const first = narrateMessage(a, answerOf())
    // 第一条还卡在生成里 —— 此刻 a.narration 已经是 running
    expect(a.narration).toBe('running')
    const r2 = await narrateMessage(b, answerOf())

    expect(r2).toBeNull()
    expect(globalThis.__narrateCalls).toHaveLength(1)
    expect(b.narrationLabel).toBe('上一条还在写，这条先给你结果')
    expect(b.narration).toBe('none')

    release({ mode: 'local', text: '好了' })
    await first
    expect(a.narration).toBe('done')
    expect(a.content).toBe('好了')
  })

  it('第一条跑完之后，第二条照常润色（跳过的是那一瞬间，不是这一条）', async () => {
    const a = msgOf({ id: 1 })
    const b = msgOf({ id: 2 })
    messages.value = [a, b]
    globalThis.__narrate = async (t) => {
      globalThis.__narrateCalls.push(t)
      return { mode: 'local', text: `润色:${t}` }
    }
    await narrateMessage(a, answerOf({ text: '第一句' }))
    await narrateMessage(b, answerOf({ text: '第二句' }))
    expect(globalThis.__narrateCalls).toEqual(['第一句', '第二句'])
    expect(b.narration).toBe('done')
    expect(b.narrationLabel).toBe('')
  })
})

describe('humanPrimaryTier 档位白名单（批 1 回归修复钉测，2026-11-03）', () => {
  it('plus / strong / smart 都是正文档；认不出的不是', async () => {
    const { humanPrimaryTier } = await import('../src/renderer/src/ai/session/modelCalls')
    expect(humanPrimaryTier('plus')).toBe(true)
    expect(humanPrimaryTier('strong')).toBe(true)
    expect(humanPrimaryTier('smart')).toBe(true) // 批 1 曾漏：智能档机器润色永远当不了正文
    expect(humanPrimaryTier('light')).toBe(false)
    expect(humanPrimaryTier('')).toBe(false)
    expect(humanPrimaryTier(null)).toBe(false)
  })
})
