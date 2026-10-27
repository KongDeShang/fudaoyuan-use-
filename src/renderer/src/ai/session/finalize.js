// @ts-check
import { displayText } from '../../utils/ai/answerLayout'
import { formatAgentTrace, TRACE_STEP_MS } from '../../utils/ai/agentTrace'
import { typewriterHTML } from '../../utils/typewriter'
import { tierGapKind, tierGapLines, tierGapRemedy } from '../../utils/ai/answerBuilders'
import { isRejectingSuggestion, planConversation, renderReply } from '../../utils/ai/conversationDirector'

/**
 * sendMessage 的收尾三步（T2-B3 part 2）：
 * 档位话术、表达计划、打字机上屏。只读入参，不碰 store。
 */

/** 把 answer.tierGap 翻译成三件界面要用的东西：旗子、按钮动作、淡字提示。 */
/** @param {any} answer @param {{opts?:any, modelState:any, modelTierId:any}} o */
export function applyTierGap(answer, { opts = {}, modelState, modelTierId }) {
  const o = /** @type {any} */ (opts)
  let tierGap = false
  let tierGapAction = ''
  let tierGapNote = ''
  if (!answer || !answer.tierGap) return { tierGap, tierGapAction, tierGapNote }
  const kind = tierGapKind(modelState)
  const gapCtx = {
    tierId: o.tierId,
    tierLabel: o.tierLabel,
    modelState,
    modelTierId
  }
  const remedy = tierGapRemedy(gapCtx)
  const gapLines = tierGapLines(gapCtx)
  if (gapLines.length) {
    tierGapNote = gapLines.join(' ')
    tierGap = kind !== '' && kind !== 'wait'
    tierGapAction = tierGap && (remedy === 'download' || remedy === 'upgrade') ? remedy : ''
  }
  return { tierGap, tierGapAction, tierGapNote }
}

/** 事实定型后只调整“怎么说”；返回新的 answer（必要时清掉被拒绝的建议）。 */
/** @param {any} answer @param {{q:any, routeDecision:any, history:any, viaModel:any, context:any, turn:any}} o */
export function applyReplyPlan(answer, { q, routeDecision, history, viaModel, context, turn }) {
  const plan = planConversation({
    question: q,
    routeDecision,
    answer,
    history,
    viaModel,
    context
  })
  const styledText = renderReply(answer.text, { ...plan, id: answer.id }, history, turn)
  let out = answer
  if (styledText && styledText !== answer.text) {
    out = {
      ...answer,
      text: styledText,
      plain: styledText.split('\n').filter(Boolean).join('；'),
      replyPlan: plan
    }
  }
  if (isRejectingSuggestion(q) && Array.isArray(out.suggest) && out.suggest.length) {
    out = { ...out, suggest: [] }
  }
  return out
}

/** 打字机上屏；任何异常都退化成整段显示，绝不丢掉答案。 */
/** @param {{msg:any, answer:any, ctrl:any, streamed:any, opts?:any}} o */
export async function streamFinalAnswer({ msg, answer, ctrl, streamed, opts = {} }) {
  const o = /** @type {any} */ (opts)
  const shownText = displayText(answer.text, answer.cards)
  const thinkSteps = formatAgentTrace(msg.trace).length
  const tw = o.typewriter || {}
  try {
    await typewriterHTML({
      get content() { return msg.shown },
      set content(v) { msg.shown = v }
    }, shownText, {
      charDelay: tw.charDelay ?? ((ctrl.signal.aborted || streamed) ? 0 : 14),
      maxTypedChars: tw.maxTypedChars ?? 160,
      startDelay: tw.startDelay ?? (thinkSteps > 1 ? TRACE_STEP_MS * (thinkSteps - 1) : 0),
      paragraphPause: tw.paragraphPause ?? 200,
      signal: ctrl.signal,
      scrollToBottom: o.scrollToBottom
    })
  } catch (_) {
    msg.shown = shownText
  }
}
