// @ts-check
import { llmCancel } from '../../utils/llmClient'
import { reconcileWithRuleAnswer } from '../../utils/ai/agentBridge'
import { detectComplexity } from '../../utils/ai/complexity'
import { extractQueryFilters } from '../../utils/ai/queryFilters'

/**
 * 复杂问题的 Agent 先行尝试（T2-B3 part 5）。
 * 规则答得出、但值得多想一遍时入场；跑不出来/对账不过就返回 null，调用方保留规则答案。
 */
/** @param {any} o */
export async function runComplexAgent({
  answer, msgWrite, askText, store, budget, onProgress,
  agentPriorityEnabled, tryAgent, buildHistory, enterModelWait
}) {
  if (answer.id !== 'help' && answer.id !== 'writeProposal' && !msgWrite && agentPriorityEnabled()) {
    const cx = detectComplexity(askText, {
      ids: answer.ids,
      filters: extractQueryFilters(askText, { students: store.students || [] })
    })
    if (cx.complex) {
      const knownNames = (store.students || []).map((/** @type {any} */ s) => s && s.name).filter(Boolean)
      enterModelWait()
      const agent = await budget.run(
        tryAgent(askText, buildHistory(), { complex: true, onEvent: onProgress }),
        () => llmCancel()
      )
      if (agent && agent.answer) {
        const rule = reconcileWithRuleAnswer(agent.answer.text, answer.text, knownNames)
        if (rule.ok) {
          const ruleRefs = Array.isArray(answer.refs) ? answer.refs : []
          return {
            answer: ruleRefs.length ? { ...agent.answer, refs: ruleRefs } : agent.answer,
            agentTrace: agent.trace || null,
            agentUsed: true,
            viaModel: true
          }
        }
      }
    }
  }
  return null
}
