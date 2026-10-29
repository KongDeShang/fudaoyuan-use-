/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * ReAct 循环（第 3 期 · Agent 的执行骨架）。
 *
 * 单轮规划（planning.js）是「模型一次给出全部步骤，算法层照着跑」。它的天花板是
 * 问题复杂到一次说不清：*「分析机械2301班学业情况，重点看挂科学生，再看看他们的
 * 谈话记录跟上了没」* —— 第二步该问什么，取决于第一步看到了什么。
 *
 * ReAct 把这层顺序摊开成循环：**想 → 做 → 看 → 再想**，直到模型给 Final。
 *
 * ## 三条纪律（与可审计 AI 一致）
 *
 * 1. **模型只「想」不「算」**：所有数字来自工具层，模型只决定调哪个工具、传什么参数；
 * 2. **观察结果只读**：工具返回什么就原样喂回去，本模块一个字都不改写
 *    （改写就等于伪造事实）—— 唯一动它的是 toolResult 里那条**写明了的**截断；
 * 3. **失败是正常的下一步输入**：工具失败不是异常，而是一条 Observation，
 *    让模型自己决定换条路 —— 这正是 ReAct 相对单轮规划的价值所在。
 *
 * ## 为什么不 import 模型客户端
 *
 * step 是**注入**的：它负责「拿当前 prompt 换一段模型输出」。真调用由 chatSession
 * 用 llmClient 提供；测试里注入一段脚本化的假模型。于是这个循环的每一条分支
 * （绕圈、超步数、输出不合契约、预算耗尽）都能在 node 里确定性地测出来 ——
 * 而「跟小模型对赌它会不会绕圈」是测不出结论的。
 *
 * ## 三道刹车（小模型真的会绕圈）
 *
 * · **步数上限**：4B 默认 5 轮、8B 可到 8 轮（上下文预算决定，见 agentRunner 的 TIER_STEPS）；
 * · **重复动作**：同一个工具 + 同一份参数连着出现 3 次 → 判绕圈直接停；
 * · **观察预算**：累计观察字符超过 maxObservationChars → 停（小档位上下文很紧）。
 */
import { candidatesFor, runTool } from './readTools'
import { toObservation } from '../utils/ai/toolResult'
import { editionPersona } from './persona'
import { demoModeOn, demoNamesOf, maskStringsForDemo } from './demoMask'

/** 兜底轮数（调用方没按档位传时用）。按档位的值见 agentRunner 的 TIER_STEPS。 */
export const DEFAULT_MAX_STEPS = 3
/** 累计观察字符上限：约等于给工具结果留的上下文预算 */
export const DEFAULT_OBSERVATION_BUDGET = 2000

/**
 * 一步的输出契约（给模型看的那段说明也由这里生成，两处不许各写一份）：
 *   调工具  {"thought":"…","action":{"tool":"class.score","args":{"className":"计算机1班"}}}
 *   给答案  {"thought":"…","final":"回答正文"}
 */
/**
 * @param {any} question
 * @param {{transcript?: any[], candidates?: any[]}} [options]
 */
export function buildAgentStepPrompt(question, { transcript = [], candidates = [] } = {}) {
  const lines = []
  lines.push(`你是${editionPersona().platformName}的助手。为了回答用户的问题，你可以分几步调用下面这些工具；`)
  lines.push('每一步**只输出一个 JSON**，不要解释、不要输出多个 JSON。')
  lines.push('')
  lines.push('可用工具：')
  for (const t of candidates) {
    const params = (t.params || []).map((/** @type {any} */ p) => p.name + (p.required ? '' : '(可选)')).join(', ')
    lines.push('- ' + t.id + '（' + t.label + '）' + t.desc + '；参数：' + (params || '无'))
  }
  lines.push('')
  lines.push('输出格式二选一：')
  lines.push('调用工具：{"thought":"一句话推理","action":{"tool":"工具id","args":{...}}}')
  lines.push('给出答案：{"thought":"一句话推理","final":"回答正文"}')
  lines.push('注意：数字只能来自工具返回的结果，不要自己编；学生与班级名要和工具返回的一致。')
  lines.push('')
  if (transcript.length) {
    lines.push('已经发生的过程：')
    for (const t of transcript) {
      if (t.role === 'action') lines.push('你调用了 ' + t.toolId + '，参数 ' + JSON.stringify(t.args || {}))
      else if (t.role === 'observation') lines.push('工具返回：' + t.text)
      else lines.push(t.text)
    }
    lines.push('')
  }
  lines.push('用户问题：' + String(question || ''))
  lines.push('JSON：')
  return lines.join('\n')
}

/**
 * 解析一步输出。容忍 ```json 围栏与前后废话；**不做模糊修补**（补出来的东西等于我们替模型编）。
 * @returns {{ok:true, step:object}|{ok:false, reason:string}}
 */
/** @param {any} raw */
export function parseAgentStep(raw) {
  const text = String(raw || '')
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fenced ? fenced[1] : text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return { ok: false, reason: '没有找到 JSON' }
  let obj
  try {
    obj = JSON.parse(body.slice(start, end + 1))
  } catch (err) {
    return { ok: false, reason: 'JSON 解析失败：' + ((err && err.message) || err) }
  }
  if (!obj || typeof obj !== 'object') return { ok: false, reason: '不是一个 JSON 对象' }
  const thought = String(obj.thought || '')
  if (typeof obj.final === 'string' && obj.final.trim()) {
    return { ok: true, step: { kind: 'final', text: obj.final.trim(), thought } }
  }
  const action = obj.action
  if (action && typeof action === 'object' && typeof action.tool === 'string' && action.tool.trim()) {
    const args = (action.args && typeof action.args === 'object' && !Array.isArray(action.args)) ? action.args : {}
    return { ok: true, step: { kind: 'tool', toolId: action.tool.trim(), args, thought } }
  }
  return { ok: false, reason: '既没有 final，也没有 action.tool' }
}

/**
 * @param {any} ok
 * @param {any} reason
 * @returns {any}
 */
function result(ok, reason, extra = {}) {
  return { ok, reason, text: '', transcript: [], actions: [], steps: 0, ...extra }
}

/**
 * 跑一次 ReAct 循环。
 *
 * 参数写成「可缺省」是与实现对上的：签名里是 `= {}`，没给 step 会如实返回 no-step，
 * 不会抛（见下面那个 typeof 判断）。
 *
 * @param {{question?:string, store?:object, step?:Function, candidates?:any[],
 *   maxSteps?:number, maxObservationChars?:number, onEvent?:Function}} [o]
 *   step 形如 async ({prompt, stepIndex, transcript, candidates}) => string；
 *   candidates 是候选工具（默认按问题走两级路由）；
 *   onEvent 供推理过程面板用：{type:'tool'|'invalid'|'final', ...}
 * @returns {Promise<{ok:boolean, reason:string, text:string, transcript:any[], actions:any[], steps:number}>}
 */
export async function runAgentLoop({
  question, store, step, candidates, maxSteps = DEFAULT_MAX_STEPS,
  maxObservationChars = DEFAULT_OBSERVATION_BUDGET, onEvent = () => {}
} = {}) {
  if (typeof step !== 'function') {
    return result(false, 'no-step', { error: 'runAgentLoop 需要一个 step 函数（模型那一脚）' })
  }
  const tools = (Array.isArray(candidates) && candidates.length) ? candidates : candidatesFor(String(question || ''))
  /** @type {any[]} */
  const transcript = []
  /** @type {any[]} */
  const actions = []
  let observationChars = 0
  const seenActions = new Set()

  const done = (/** @type {any} */ ok, /** @type {any} */ reason, extra = {}) => {
    const out = result(ok, reason, extra)
    out.transcript = transcript
    out.actions = actions
    out.steps = actions.length
    return out
  }

  for (let i = 0; i < maxSteps; i++) {
    const prompt = buildAgentStepPrompt(question, { transcript, candidates: tools })
    let raw
    try {
      raw = await step({ prompt, stepIndex: i, transcript, candidates: tools })
    } catch (e) {
      return done(false, 'step-failed', { error: (e && e.message) || String(e) })
    }
    const parsed = parseAgentStep(raw)
    if (!parsed.ok) {
      // 不合契约不直接判死：把这件事当观察交回去，让模型自己纠正一轮。
      const notice = '（上一次输出不是约定的 JSON：' + parsed.reason + '）请只输出一个 JSON。'
      transcript.push({ role: 'notice', text: notice })
      onEvent({ type: 'invalid', reason: parsed.reason, stepIndex: i })
      continue
    }
    const s = /** @type {any} */ (parsed.step)
    if (s.kind === 'final') {
      onEvent({ type: 'final', text: s.text, stepIndex: i })
      return done(true, 'final', { text: s.text, thought: s.thought })
    }

    // 同参去重：同一个工具 + 同一份参数第二次出现就收口。
    // 读工具在一次循环里重复调用不会带来新事实，只会烧时间和上下文。
    const key = s.toolId + '|' + JSON.stringify(s.args || {})
    if (seenActions.has(key)) {
      return done(false, 'duplicate', { error: '同一个工具和参数重复调用' })
    }
    seenActions.add(key)

    // 先告诉界面"开始查这一步"，再执行。进度条要的是真实发生的动作，
    // 而不是等工具返回后才补一句"已完成"。
    onEvent({ type: 'tool-start', toolId: s.toolId, args: s.args, stepIndex: i })
    const toolResult = runTool(s.toolId, store, s.args)
    // G-7：演示模式下工具观察也是 prompt 的一部分，进入推理前先脱敏。
    const demoStore = /** @type {any} */ (store)
    const observation = demoModeOn(demoStore && demoStore.settings)
      ? maskStringsForDemo(toObservation(toolResult), demoNamesOf(demoStore))
      : toObservation(toolResult)
    transcript.push({ role: 'action', toolId: s.toolId, args: s.args, thought: s.thought })
    // 实体也带进观察条目：第 3 期收尾要用它做实体核对（模型不能提工具没查过的人）
    transcript.push({
      role: 'observation', toolId: s.toolId, text: observation,
      entities: (/** @type {any} */ (toolResult)).entities || [],
      // 成败也记下来：推理过程面板要按这个上色，而从文案里找「失败」两个字是猜
      ok: toolResult.ok === true
    })
    actions.push({ toolId: s.toolId, args: s.args, ok: toolResult.ok === true })
    observationChars += observation.length
    onEvent({ type: 'tool', toolId: s.toolId, args: s.args, ok: toolResult.ok === true, observation })

    if (observationChars > maxObservationChars) {
      return done(false, 'budget', { error: '观察结果累计超过预算 ' + maxObservationChars + ' 字' })
    }
  }

  return done(false, 'max-steps', { error: '循环到上限（' + maxSteps + ' 步）仍没有给出答案' })
}
