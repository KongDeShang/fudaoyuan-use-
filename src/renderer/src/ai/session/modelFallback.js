// @ts-check
import { llmCancel } from '../../utils/llmClient'
import { casualFailureText, looksCasualChat } from './casual'
import { llmState, llmTierId } from './runtime'

/**
 * 规则层答不了之后的模型兜底（T2-B3 part 4）：
 * Agent → Plan → Query → RAG → Casual。
 * 所有模型函数由 chatSession 注入，避免模块循环依赖。
 */
/** @param {any} o */
export async function runModelFallback({
  answer, askText, store, budget, onProgress, buildHistory,
  tryAgent, tryModelPlan, tryModelQuery, tryRagAnswer, tryCasualChat,
  agentPriorityEnabled, streamThinking, streamAnswer, nextMsgId
}) {
  let msgWrite = null
  let viaModel = false
  let agentUsed = false
  let planUsed = false
  let engineCorrections = 0
  let casualEmpty = false
  let agentTrace = null

  const history = buildHistory()
  const agent = await budget.run(tryAgent(askText, history, { onEvent: onProgress }), () => llmCancel())
  const planned = (agent && agent.answer) ? null : await budget.run(
    tryModelPlan(askText, history, { msgId: nextMsgId() }),
    () => llmCancel()
  )

  if (agent && agent.answer) {
    answer = agent.answer
    agentTrace = agent.trace || null
    agentUsed = true
    viaModel = true
  } else if (planned && (planned.answer || planned.writeItem)) {
    if (planned.writeItem && !planned.answer) {
      const item = planned.writeItem
      const diffText = item.diff.map((/** @type {any} */ d) => d.label + '：' + (d.old ? d.old + ' → ' : '') + d.new).join('；')
      answer = {
        id: 'writeProposal',
        text: '我可以帮你' + item.title + '：' + diffText + '。\n确认后才会真正写入，不点「确认」不会改任何数据。',
        refs: [],
        cards: [],
        ids: [],
        shapeMode: null,
        suggest: []
      }
      msgWrite = item
      engineCorrections = planned.corrected || 0
    } else if (planned.answer) {
      answer = planned.answer
      msgWrite = planned.writeItem
      engineCorrections = planned.corrected || 0
    }
    viaModel = true
    planUsed = true
  } else {
    const qa = await budget.run(tryModelQuery(askText, history), () => llmCancel())
    if (qa) {
      answer = qa
      viaModel = true
    } else if (answer.tierGap) {
      const rag = await budget.run(
        tryRagAnswer(askText, history, store, streamThinking, streamAnswer),
        () => llmCancel()
      )
      if (rag) {
        answer = rag
        viaModel = true
      } else {
        const casualEligible = looksCasualChat(askText, store.students || [])
        const chat = await budget.run(
          tryCasualChat(askText, history, streamThinking, streamAnswer),
          () => llmCancel()
        )
        if (chat) {
          answer = chat
          viaModel = true
        } else if (
          casualEligible && agentPriorityEnabled() && !budget.timedOut
          && llmState.value === 'ready'
          // 与 modelCalls 的 HUMAN_PRIMARY_TIERS 同口径（2026-11-03 补 smart）
          && ['plus', 'strong', 'smart'].includes(String(llmTierId.value || ''))
        ) {
          casualEmpty = true
        }
      }
    }
  }

  if (casualEmpty && answer.id === 'help' && answer.tierGap && !answer.clarify) {
    answer = {
      id: 'casualFallback',
      text: casualFailureText(),
      refs: [],
      cards: [],
      ids: ['casualFallback'],
      shapeMode: null,
      suggest: [],
      narratable: false
    }
  }

  return { answer, msgWrite, viaModel, agentUsed, planUsed, engineCorrections, casualEmpty, agentTrace }
}
