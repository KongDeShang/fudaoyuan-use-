/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 把 ReAct 循环接到本地模型上（第 3 期 · 最后一脚接线）。
 *
 * 分工：agentLoop.js 是**骨架**（循环、三道刹车、观察只读），这里只做两件事 ——
 * 按档位决定「这一档要不要跑 Agent、跑几轮」，以及把一步的输出接到 llmClient。
 *
 * ## 档位与轮数
 *
 * | 档位 | 轮数 | 依据 |
 * |---|---|---|
 * | light（0.5B） | 0 = 不跑 | 1024 上下文 + 没有 plan 能力（与 ModelRegistry 一致） |
 * | plus（3B） | 3 | 2048 上下文，多轮很快就满 |
 * | strong（7B） | 8 | 4096 上下文，够跑完一个多步问题 |
 *
 * ## 生成模式用 structured，不是 narrate
 *
 * llmEngine 只有三套系统提示（narrate / structured / qa）。Agent 的指令全在 user prompt 里，
 * 必须用 structured（「严格按用户指令输出」）—— 用 narrate 会被那条「只润色、禁止新增」
 * 的系统提示正面压住，模型只会把指令复述回来。
 */
import { llmAvailable, llmStatus, llmGenerate } from '../llmClient'
import { runAgentLoop, DEFAULT_MAX_STEPS } from './agentLoop'

/** 结构化的那一档系统提示（见 llmEngine 的 MODE_SYSTEM_PROMPTS） */
/**
 * 给一个 Promise 套**墙钟期限**（阶段 3 复查补上）。
 *
 * 为什么需要它：计划 §6.2 写的是"Agent 失败 / **超时** → 原样回退已算好的规则答案"，
 * 但代码里原先一个 deadline 都没有 —— 模型卡住（或本地推理慢到离谱）时，
 * 复杂问题会一直等下去，而**规则答案要等这条分支走完才上屏**，用户看到的是一动不动。
 * 单次生成本来是流式的、迟早会返回，但"迟早"在四步循环里会累加。
 *
 * 超时不算错误：返回 null（与"Agent 跑不出来"同一条路），调用方原样用规则答案。
 * `onTimeout` 用来**真正掐断**在途的生成（chatSession 传 llmCancel），
 * 否则模型还在后台烧 CPU，而用户已经看到答案了。
 *
 * @template T
 * @param {Promise<T>} p
 * @param {number} ms
 * @param {() => void} [onTimeout]
 * @returns {Promise<T|null>}
 */
export function withDeadline(p, ms, onTimeout) {
  const limit = Number(ms)
  if (!Number.isFinite(limit) || limit <= 0) return Promise.resolve(p)
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try { onTimeout && onTimeout() } catch (_) { /* 掐不断也不算错：至少不再等它 */ }
      resolve(null)
    }, limit)
    Promise.resolve(p).then(
      (v) => { if (!settled) { settled = true; clearTimeout(timer); resolve(v) } },
      // 失败也走"没有答案"这条路：与超时同一个出口，调用方只需判 null
      () => { if (!settled) { settled = true; clearTimeout(timer); resolve(null) } }
    )
  })
}

export const AGENT_MODE = 'structured'

const TIER_STEPS = { plus: DEFAULT_MAX_STEPS, strong: 8 }

/** 这一档跑几轮。0 = 这一档不做 Agent（0.5B）。 */
export function maxStepsFor(tier) {
  return TIER_STEPS[String(tier || '')] || 0
}

/** 这一档支不支持 Agent（界面据此决定要不要显示入口） */
export function agentTierSupported(tier) {
  return maxStepsFor(tier) > 0
}

/**
 * 用户没点名时，**自动**走 Agent 的是哪几档。
 *
 * v2.4：plus（Qwen3-4B 带思考）也放开。原因见 FINAL_PLAN 1.1.3：
 * 4B 的推理质量与思考模式明显强于旧 3B（Qwen2.5-3B 无思考、2K 上下文），
 * 纯 CPU 上 3 轮代价可接受，且自动 agent 让"模型自主读库"成为默认路径。
 * light（0.5B）仍只润色 —— 它的 1 轮都撑不起规划。
 */
export function agentAutoTier(tier) {
  const id = String(tier || '')
  return id === 'plus' || id === 'strong'
}

/**
 * 一步的默认实现：把 prompt 交给本地模型。
 *
 * **真失败要抛**，不能返回空串：空串在循环里是「输出不合契约」，模型会被再给一次机会；
 * 而模型进程挂了/被用户中止是**不该重试**的 —— 抛出去让循环按 step-failed 立刻收口。
 */
export function createModelStep({ generate = llmGenerate } = {}) {
  return async ({ prompt }) => {
    const r = await generate(prompt, { mode: AGENT_MODE })
    if (r && r.aborted) throw new Error('已停止')
    if (!r || !r.ok || !r.text) throw new Error((r && r.error) || '本地模型没有返回内容')
    return r.text
  }
}

/**
 * 跑一次 Agent。任何「跑不起来」的情况都返回**具名 reason**，不抛：
 * tier-unsupported（这一档不做）/ browser（网页预览）/ idle|failed|loading（引擎状态）。
 *
 * @param {{question?:string, store?:object, tier?:string, candidates?:Array, maxSteps?:number,
 *   step?:Function, onEvent?:Function}} [o]
 *   tier 是当前档位（effectiveTier，默认 basic）；candidates 是候选工具（不传按问题走两级路由）；
 *   maxSteps 覆盖档位默认轮数（测试用）；step 覆盖模型那一脚（测试用）；onEvent 供推理过程面板用。
 * @returns {Promise<{ok:boolean, reason:string, text?:string, error?:string,
 *   transcript?:Array, actions?:Array, steps?:number}>}
 *   跑不起来时 ok=false 且 reason 具名（tier-unsupported / browser / 引擎状态），
 *   失败路径上的 error 是可选的 —— 调用方取值时要自己兜底。
 */
export async function runAgent({ question, store, tier = 'basic', candidates, maxSteps, step, onEvent = () => {} } = {}) {
  const empty = { text: '', transcript: [], actions: [], steps: 0 }
  const budget = maxSteps || maxStepsFor(tier)
  if (!budget) return { ...empty, ok: false, reason: 'tier-unsupported' }
  if (!llmAvailable()) return { ...empty, ok: false, reason: 'browser' }
  let st
  try {
    st = await llmStatus()
  } catch (e) {
    return { ...empty, ok: false, reason: 'unknown', error: (e && e.message) || String(e) }
  }
  if (st && st.state !== 'ready' && st.state !== 'generating') {
    return { ...empty, ok: false, reason: (st && st.state) || 'unknown', error: st && st.error }
  }
  return runAgentLoop({
    question, store, candidates, onEvent,
    step: step || createModelStep(),
    maxSteps: budget
  })
}