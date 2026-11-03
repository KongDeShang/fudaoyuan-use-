import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * AI 思考开关（阶段 3）的**不变式**：它控制"复杂问题要不要先让本地模型多想一遍"。
 *
 * 为什么用源码断言而不是行为断言：这个开关的读取点有两处（数据层 chatSession、界面 ModelPanel），
 * 而真正会写错的只有一件事 —— **缺省值**。老用户库里没有 `aiAgentPriority` 这个键，
 * 写成 `!!settings.aiAgentPriority` 会让所有老用户默认**关着**，功能等于没上线，
 * 而且谁都不会发现（界面开关显示关、行为也确实关，自洽得很）。
 *
 * ⚠️ 断言锚点要挑**调用点**而不是函数名：`agentPriorityEnabled` 这个名字在文件里出现两次
 * （定义 + 调用），用 indexOf('agentPriorityEnabled()') 会锚到前面的定义上 —— 本用例第一版
 * 就是这么写歪的，三条全红。
 */

const ROOT = path.resolve(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const CHAT = read('src/renderer/src/utils/ai/chatSession.js')
const CHAT_MSG = read('src/renderer/src/ai/session/message.js')
const AGENT = read('src/renderer/src/ai/session/complexAgent.js')
const MODEL = read('src/renderer/src/ai/session/modelCalls.js')
const SEND = read('src/renderer/src/ai/session/send.js')
/**
 * 去掉注释再断言。
 *
 * 源码不变式最容易犯的错就是**被注释骗**：这次是解释"为什么不能写 maxSteps: 4"的那句注释，
 * 把 `not.toContain('maxSteps')` 判成了红 —— 注释里写反例是好事，不该因此让用例误报。
 */
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')
/** 阶段 3 的入口闸门（②c）。三处断言共用它：改了闸门就该三处一起红，逼作者看一眼 */
const GATE = "if (answer.id !== 'help' && answer.id !== 'writeProposal' && !msgWrite && agentPriorityEnabled())"
const MODEL_PANEL = read('src/renderer/src/components/model/ModelPanel.vue')

describe('AI 思考开关：默认开', () => {
  it('数据层与界面**都用 `!== false` 读**（不是 !!/=== true —— 那会让老用户默认关）', () => {
    expect(MODEL).toContain('store.settings && store.settings.aiAgentPriority !== false')
    expect(MODEL_PANEL).toContain('store.settings?.aiAgentPriority !== false')
  })

  it('两处用的是**同一个键名**（写一个读另一个 = 开关点了没反应）', () => {
    expect(MODEL_PANEL).toContain('aiAgentPriority: !!v')
    // 写入必须走 markDirty('settings')：否则重启就丢（settings 是随备份走的那份）
    const write = MODEL_PANEL.slice(MODEL_PANEL.indexOf('aiAgentPriority: !!v'))
    expect(write.slice(0, 200)).toContain("markDirty('settings')")
  })

  it('开关在模型面板真的渲染出来了（不是只写了逻辑没挂界面）', () => {
    expect(MODEL_PANEL).toContain('v-model="agentFirst"')
    expect(MODEL_PANEL).toContain('AI 思考')
    expect(MODEL_PANEL).toContain('复杂问题先让本地模型多想一遍')
  })

  it('Agent 优先**排在规则答案之后**：规则答案先算好，才有可回退的底线', () => {
    // aiStore 是缺陷批 2 起传给 answerQuestion 的单班作用域视图（变量更名，语义不变）
    const rule = SEND.indexOf('answer = answerQuestion(askText, aiStore')
    const entry = SEND.indexOf('runComplexAgent(')
    expect(rule).toBeGreaterThan(-1)
    expect(entry).toBeGreaterThan(rule)
    expect(AGENT).toContain(GATE)
  })

  it('进 Agent 之前先过判定器，出来之后过第二份底稿（简单问题不绕路 / 对不上就回退）', () => {
    const at = AGENT.indexOf(GATE)
    expect(at).toBeGreaterThan(-1)
    const body = AGENT.slice(at, at + 1800)
    expect(body).toContain('detectComplexity(')
    expect(body).toContain('tryAgent(')
    expect(body).toContain('reconcileWithRuleAnswer(')
    // 判定为复杂之前**不许**出现 tryAgent —— 简单问题一个字的模型调用都不能有
    expect(body.indexOf('detectComplexity(')).toBeLessThan(body.indexOf('tryAgent('))
  })
})

describe('复杂问题的护栏放宽：只放宽步数与候选，**不放宽上下文预算**', () => {
  it('②c 调用 tryAgent 时带 complex: true（否则放宽那一档永远走不到）', () => {
    expect(AGENT).toContain('tryAgent(askText, buildHistory(), { complex: true, onEvent: onProgress })')
  })

  it('tryAgent 只在 complex 时传 candidates，**不动步数**（7B 默认本来就是 8 步）', () => {
    // 复查逮到的自己的 bug：计划写"放宽至 4"是按"默认 3 步"说的，
    // 而 agentRunner 的 TIER_STEPS 是 { plus: 3, strong: 8 } —— 能自动跑 Agent 的只有 7B，
    // 它默认 8 步。照计划写 maxSteps: 4 等于把思考预算砍掉一半，方向正好反。
    const at = MODEL.indexOf('export async function tryAgent(')
    const body = code(MODEL.slice(at, at + 2600))
    expect(body).toContain('candidatesFor(question, { complex: true })')
    expect(body).not.toContain('maxSteps')
    expect(code(CHAT)).not.toContain('COMPLEX_MAX_STEPS')
  })

  it('观察预算一个字没动（宽的是"能多换一把工具"，不是"能多塞数据"）', () => {
    expect(read('src/renderer/src/ai-core/agentLoop.js')).toContain('DEFAULT_OBSERVATION_BUDGET = 2000')
    const at = MODEL.indexOf('export async function tryAgent(')
    expect(code(MODEL.slice(at, at + 2600))).not.toContain('maxObservationChars')
    // 步数归档位表管 —— 一个数与档位放在一起，不散在调用点
    expect(read('src/renderer/src/utils/ai/agentRunner.js')).toContain('strong: 8')
  })
})

describe('复查逮到的两个自己的 bug（回归）', () => {
  it('写提案不许被 Agent 顶掉：条件里必须有 writeProposal / msgWrite 两道排除', () => {
    // 规则层先识别写意图，那时 answer 是 id='writeProposal' 的确认卡文案，`answer.ids` 为空 ——
    // 但它照样满足"不是 help"。少了这两道排除，一句带三四个条件的写请求会被判成复杂，
    // Agent 于是把**确认卡那段话**顶掉，而卡片还挂在消息上 —— 用户看到"一段闲聊"配"确认写入"的卡。
    expect(AGENT).toContain('answer.id !== \'help\' && answer.id !== \'writeProposal\' && !msgWrite && agentPriorityEnabled()')
  })

  it('三句工程说明**已全部撤掉**（"像人一样说话"专项）', () => {
    // 原先它们写的是"模型写了查询语句，数字仍由本机算出"这类话 —— 摆在回答下方像免责声明。
    // 现在三条常量都是空串：数字仍然全部由本机算（铁律没变），只是不再逐条印出来。
    expect(CHAT_MSG).toContain("const MODEL_QUERY_NOTE = ''")
    expect(CHAT_MSG).toContain("const MODEL_AGENT_NOTE = ''")
    expect(CHAT_MSG).toContain("const MODEL_PLAN_NOTE = ''")
    expect(CHAT_MSG).toContain('agentUsed ? MODEL_AGENT_NOTE :')
    // 旧话术一个字都不该留下（这些是用户可见的工程说明）。
    // 先去注释：注释里**故意**留了旧话术来解释撤掉的是什么。
    const codeOnly = CHAT_MSG.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')
    for (const word of ['模型写了查询语句', '模型分多步查了本机数据', '数字仍由本机算出', '查询数字与写入校验仍由本机完成']) {
      expect(codeOnly, word).not.toContain(word)
    }
  })
})

describe('时间预算与页面链接（阶段 3 复查补上，P2 改为共享轮次预算）', () => {
  it('②c 那条路受总预算约束：超时要回退并掐断在途生成', () => {
    const at = AGENT.indexOf(GATE)
    const body = AGENT.slice(at, at + 2200)
    expect(body).toContain('budget.run(')
    // 超时时要真去掐断在途生成 —— 否则用户已经看到答案，模型还在后台烧 CPU
    expect(body).toContain('llmCancel()')
  })

  it('接管 Agent 答案时保留规则答案的 refs（页面链接不该被换掉）', () => {
    const at = AGENT.indexOf(GATE)
    expect(AGENT.slice(at, at + 2200)).toContain('refs: ruleRefs')
  })
})
