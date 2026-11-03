/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * Agent 答案的收口（第 3 期收尾）：把 ReAct 循环的产物接到第 1 期的**双轨核对器**上。
 *
 * 这是第 1 期与第 3 期真正合上的地方，也是最容易被忽略的一处风险：
 * 循环最后那段 final 是**模型自己写的散文**，而它前面那些工具观察才是算法层算出的事实。
 * 如果直接把 final 当答案上屏，就等于在 Agent 这条路上把「模型只负责想、算法对结果负责」
 * 这条铁律丢掉了 —— 多轮推理还会放大幻觉。
 *
 * 所以这里的口径是：
 *
 *   · **权威底稿 = 工具观察的原文**（模型看到的就是它，核对的是同一份东西）；
 *   · final 过 guardNarration，策略是 unknownNumber: 'suspect' —— Agent 路径比叙述路径
 *     **宽一档**（多轮里确实会出现中间数字，全判回退会让 Agent 什么都答不出来），
 *     但单位错 / 方向反 / 编造实体 / 不变量这四类仍然一律回退；
 *   · 回退时**不回退到「没有答案」**，而是把工具观察本身当答案交出去 ——
 *     那是算法层的原话，比模型编的话可靠，也比空手强。
 *
 * 这一层不碰模型客户端（runAgent 已经封装好了），所以测试里注入 step 就能跑。
 */
import { runAgent } from './agentRunner'
import { buildAuthority } from './verifier'
import { guardNarration } from './answerGuard'

/**
 * 只把“哪里不对 + 工具事实”交给反思，不把整段对话重新灌回去。
 * 这样既能让模型知道要修什么，又不会让它沿着错误上下文越走越远。
 * @param {{question?:string, observations?:Array<any>, badText?:string, reasons?:string[]}} [o]
 */
export function buildReflectPrompt({ question = '', observations = [], badText = '', reasons = [] } = {}) {
  const facts = (Array.isArray(observations) ? observations : [])
    .map(o => String(o && o.text || '').trim())
    .filter(Boolean)
    .join('\n')
  return [
    '请只根据下面这些本机工具结果，重新写一段简短中文回答。',
    '像一个熟悉学生工作的同事：先给结论，再补必要细节；语气自然，不写大标题，不用客服腔。',
    '不要添加工具结果里没有的数字、姓名或结论。只输出回答正文，不要解释过程。',
    reasons.length ? `上一版的问题：${reasons.join('；')}` : '',
    badText ? `上一版回答（仅供参考问题位置）：${String(badText).slice(0, 600)}` : '',
    `用户问题：${String(question || '')}`,
    '本机工具结果：',
    facts || '（无）'
  ].filter(Boolean).join('\n')
}

/**
 * 双轨对账的**第二份底稿**：Agent 答案 vs **规则答案**（阶段 3 · 复杂问题 Agent 优先）。
 *
 * 与上面 runAgentAnswer 里那次核对的区别 —— 两者核的是**不同的东西**：
 *   · runAgentAnswer：模型写的 final vs **工具观察原文**（"它查到的"够不够支撑"它说的"）；
 *   · 这一个：Agent 的结论 vs **规则层算出的结论**（"模型自己想的"和"本机算的"一致不一致）。
 *
 * 策略故意比 Agent 那条路**严一档**：`unknownNumber: 'rollback'`（Agent 路径是 'suspect'）。
 * 因为这里的口径是"**以规则答案为准**"：规则层的数字是本机算出来的，Agent 多说出一个
 * 规则层没有的数，就宁可不要它 —— 回退到规则答案，用户拿到的仍是原来那条正确答案，
 * 只是少了一次"模型多想"；反过来（放行一个来路不明的数字）才是真的错。
 *
 * @param {string} agentText Agent 给出的结论
 * @param {string} ruleText 规则答案的结论（纯文本）
 * @param {string[]} [knownEntities] 数据里全部名字（用于发现编造实体）
 * @returns {{ok:boolean, level:'pass'|'suspect'|'rollback', reasons:string[]}}
 */
/**
 * @param {string} agentText
 * @param {string} ruleText
 * @param {string[]} [knownEntities] 数据里全部名字（用于发现编造实体）
 * @param {{ unknownNumber?: 'rollback'|'suspect' }} [opts]
 *   unknownNumber='suspect'（宽松）：规则答案没写、但可由工具观察派生的数字
 *   （平均得分率等）不再一刀回退——runAgentAnswer 已按**工具观察原文**核过一遍，
 *   这里再按规则答案文本严核会误杀合法派生数字（2026-11-03 深度测试实测）。
 *   默认 rollback（叙述润色与既有调用保持严格口径不变）。
 * @returns {{ok:boolean, level:'pass'|'suspect'|'rollback', reasons:string[]}}
 */
export function reconcileWithRuleAnswer(agentText, ruleText, knownEntities = [], opts = {}) {
  const rule = String(ruleText || '')
  // 允许集 = **规则答案里真的出现过**的那些名字，不是全库名字。
  //
  // ⚠️ 这一处差点写错（用例当场逮住）：一开始把 "数据里全部名字" 同时当成了允许集，
  // 于是"提到了没查过的人"这条检查被整个废掉 —— 数据里有的人全算允许，
  // 可规则答案根本没核过他。允许集必须来自**这次真正核对过的事实**，
  // 与 runAgentAnswer 用工具观察里的 entities 是同一个道理。
  const allowed = knownEntities.filter(n => n && rule.includes(n))
  const authority = buildAuthority(rule, { entities: allowed })
  const guard = guardNarration({
    text: String(agentText || ''),
    authority,
    knownEntities,
    policy: { unknownNumber: opts.unknownNumber === 'suspect' ? 'suspect' : 'rollback' }
  })
  return { ok: guard.level !== 'rollback', level: guard.level, reasons: guard.reasons || [] }
}

/**
 * @param {{question?:string, store?:object, tier?:string, step?:Function, candidates?:Array<any>,
 *   maxSteps?:number, knownEntities?:string[], onEvent?:Function, reflect?:Function|null}} [o]
 *   tier 是当前档位（effectiveTier）；step 可覆盖模型那一脚（测试用）；
 *   knownEntities 是数据里全部名字，用于发现「提到了不在本次事实里的人」；
 *   onEvent 供推理过程面板用；reflect 只在核对回滚时调用一次。
 * @returns {Promise<{ok:boolean, reason:string, error?:string, level?:string, lines?:string[],
 *   entities?:string[], guardReasons?:string[], fallback?:boolean, reflectTried?:boolean,
 *   reflected?:boolean, steps?:number, trace:Array<any>}>}
 */
export async function runAgentAnswer({
  question, store, tier, step, candidates, maxSteps, knownEntities = [], onEvent = () => {}, reflect = null
} = {}) {
  const run = await runAgent({ question, store, tier, step, candidates, maxSteps, onEvent })
  const trace = (run && run.transcript) || []
  if (!run || !run.ok) {
    return { ok: false, reason: (run && run.reason) || 'failed', error: run && run.error, trace }
  }

  const observations = trace.filter(t => t && t.role === 'observation')
  const authorityText = observations.map(t => String(t.text || '')).join('\n')
  /** @type {any[]} */
  const entities = []
  for (const o of observations) {
    for (const e of (o.entities || [])) {
      if (e && !entities.includes(e)) entities.push(e)
    }
  }
  const authority = buildAuthority(authorityText, { entities })
  let guard = guardNarration({
    text: run.text,
    authority,
    knownEntities,
    policy: { unknownNumber: 'suspect' }
  })

  let finalText = run.text
  let reflectTried = false
  let reflected = false
  if (guard.level === 'rollback' && typeof reflect === 'function') {
    reflectTried = true
    onEvent({ type: 'reflect', reasons: guard.reasons || [] })
    try {
      const alt = await reflect(buildReflectPrompt({
        question,
        observations,
        badText: run.text,
        reasons: guard.reasons || []
      }))
      if (alt && String(alt).trim()) {
        const next = guardNarration({
          text: String(alt).trim(),
          authority,
          knownEntities,
          policy: { unknownNumber: 'suspect' }
        })
        if (next.level !== 'rollback') {
          guard = next
          finalText = String(alt).trim()
          reflected = true
        }
      }
    } catch (_) {
      // 反思失败不是新错误：仍走“工具观察原文”的兜底。
    }
  }

  const rollback = guard.level === 'rollback'
  const lines = rollback
    ? observations.map(t => String(t.text || ''))
    : [String(finalText || '')]
  return {
    ok: true,
    reason: 'final',
    level: guard.level,
    lines,
    entities,
    guardReasons: guard.reasons,
    fallback: rollback,
    reflectTried,
    reflected,
    steps: run.steps || 0,
    trace
  }
}
