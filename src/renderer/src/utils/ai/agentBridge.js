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
 * @param {{question?:string, store?:object, tier?:string, step?:Function, candidates?:Array,
 *   maxSteps?:number, knownEntities?:string[], onEvent?:Function}} [o]
 *   tier 是当前档位（effectiveTier）；step 可覆盖模型那一脚（测试用）；
 *   knownEntities 是数据里全部名字，用于发现「提到了不在本次事实里的人」；
 *   onEvent 供推理过程面板用。
 * @returns {Promise<{ok:boolean, reason:string, error?:string, level?:string, lines?:string[],
 *   entities?:string[], guardReasons?:string[], fallback?:boolean, steps?:number, trace:Array}>}
 */
export async function runAgentAnswer({
  question, store, tier, step, candidates, maxSteps, knownEntities = [], onEvent = () => {}
} = {}) {
  const run = await runAgent({ question, store, tier, step, candidates, maxSteps, onEvent })
  const trace = (run && run.transcript) || []
  if (!run || !run.ok) {
    return { ok: false, reason: (run && run.reason) || 'failed', error: run && run.error, trace }
  }

  const observations = trace.filter(t => t && t.role === 'observation')
  const authorityText = observations.map(t => String(t.text || '')).join('\n')
  const entities = []
  for (const o of observations) {
    for (const e of (o.entities || [])) {
      if (e && !entities.includes(e)) entities.push(e)
    }
  }
  const authority = buildAuthority(authorityText, { entities })
  const guard = guardNarration({
    text: run.text,
    authority,
    knownEntities,
    policy: { unknownNumber: 'suspect' }
  })

  const rollback = guard.level === 'rollback'
  const lines = rollback ? observations.map(t => String(t.text || '')) : [run.text]
  return {
    ok: true,
    reason: 'final',
    level: guard.level,
    lines,
    entities,
    guardReasons: guard.reasons,
    fallback: rollback,
    steps: run.steps || 0,
    trace
  }
}