// @ts-check
import { buildFailureGuide } from '../../utils/ai/failureGuide'
import { roleClarificationFor } from '../../utils/ai/roleResolver'
import { ROUTES } from '../../utils/ai/router'
import { FAILURE_CODES } from '../../utils/ai/failureReason'
import { detectWriteIntent, expandWriteIntent } from '../../utils/ai/writeTools'
import { proposeWrite } from '../../utils/ai/writeConfirm'
import { ensureActiveSession } from './persistence'
import { counters } from './counter'

/**
 * 规则层之前的直答 / 澄清 / 写意图阶段（T2-B3 part 3）。
 * 只做判定与提案组装；真正写入仍等用户确认。
 */
/** @param {{q:any, askText:any, roles:any, routeDecision:any, store:any, opts?:any, context:any}} o */
export function buildDirectTurn({ q, askText, roles, routeDecision, store, opts = {}, context }) {
  const o = /** @type {any} */ (opts)
  let answer = null
  let msgWrite = null
  /** @type {any[]} */
  const writeItems = []

  if (routeDecision.route === ROUTES.answer && routeDecision.directReply) {
    answer = {
      id: 'quickAnswer',
      text: routeDecision.directReply,
      refs: [],
      cards: [],
      ids: ['quickAnswer'],
      shapeMode: null,
      suggest: o.suggest || [],
      skipModel: true
    }
  }
  if (!answer && routeDecision.intent === 'security' && routeDecision.directReply) {
    answer = {
      id: 'securityRefusal',
      text: routeDecision.directReply,
      refs: [],
      cards: [],
      ids: ['securityRefusal'],
      shapeMode: null,
      suggest: [],
      skipModel: true
    }
  }
  if (!answer && routeDecision.intent === 'system-failure') {
    const guide = buildFailureGuide({
      code: /模型|加载|卡住/.test(q) ? FAILURE_CODES.modelNotReady : FAILURE_CODES.toolFailed,
      question: q,
      store,
      context
    })
    answer = {
      id: 'help',
      text: guide.text,
      refs: [],
      cards: [],
      ids: [],
      shapeMode: null,
      suggest: guide.suggest,
      clarify: false,
      failureGuide: guide,
      tierGap: false,
      skipModel: true
    }
  }
  if (!answer && (routeDecision.route === ROUTES.clarify || roles.missing.length)) {
    const guide = buildFailureGuide({
      code: 'MISSING_CONTEXT',
      question: o.ask || q,
      store,
      context,
      missing: roles.missing.length ? roles.missing : routeDecision.missing
    })
    answer = {
      id: 'help',
      text: guide.text || routeDecision.directReply || roleClarificationFor(roles.missing[0]),
      refs: [],
      cards: [],
      ids: [],
      shapeMode: null,
      suggest: guide.suggest,
      clarify: true,
      failureGuide: guide,
      skipModel: true
    }
  }
  if (!answer) {
    const write = routeDecision.route === ROUTES.write ? detectWriteIntent(askText, store) : null
    // 任务 6：批量自动录入 —— 一句话里点了多个学生时拆成多条提案逐条确认。
    const batchWrites = write ? expandWriteIntent(askText, store.students, write) : null
    const writes = batchWrites || (write ? [write] : [])
    if (writes.length) {
      let firstError = null
      for (const w of writes) {
        const it = /** @type {any} */ (proposeWrite(w, { msgId: counters.msg + 1, sessionId: ensureActiveSession() }))
        if (it && !it.error) writeItems.push(it)
        else if (!firstError) firstError = (it && it.error) || '参数校验未通过'
      }
      if (writeItems.length) {
        msgWrite = writeItems[0]
        if (writeItems.length > 1) {
          const titles = writeItems.map(i => i.title).join('、')
          answer = {
            id: 'writeBatch',
            text: '识别到 ' + writeItems.length + ' 条写入（' + titles + '），已为你逐条生成确认卡。\n请在下方逐条点「确认写入」，不点「确认」不会改任何数据。',
            refs: [],
            cards: [],
            ids: [],
            shapeMode: null,
            suggest: []
          }
        } else {
          const diffText = writeItems[0].diff.map((/** @type {any} */ d) => d.label + '：' + (d.old ? d.old + ' → ' : '') + d.new).join('；')
          answer = {
            id: 'writeProposal',
            text: '我可以帮你' + writeItems[0].title + '：' + diffText + '。\n确认后才会真正写入，不点「确认」不会改任何数据。',
            refs: [],
            cards: [],
            ids: [],
            shapeMode: null,
            suggest: []
          }
        }
      } else {
        answer = {
          id: 'help',
          text: (firstError || '这条记录提不出完整信息') + '。',
          refs: [],
          cards: [],
          ids: [],
          shapeMode: null,
          suggest: o.suggest || [],
          clarify: false
        }
      }
    }
  }
  return { answer, msgWrite, writeItems }
}
