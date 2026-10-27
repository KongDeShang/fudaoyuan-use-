// @ts-check
import { cancelWrite, confirmWrite, isPending, rollbackWriteByProposal } from '../../utils/ai/writeConfirm'
import { persistConversation } from './persistence'

/**
 * AI 写入提案的确认/取消/回滚（T2-B2 part 2）。
 * 只改消息上的 writeProposal 状态并落盘；写入执行仍在 writeConfirm。
 */
/**
 * 用户点了确认卡上的「确认写入」。
 * 走 writeConfirm.confirmWrite（内部重新校验 → applyWrite → 日志），
 * 成功后把消息上的 writeProposal.status 同步成 done，并落盘 ——
 * 这样会话读回后历史气泡仍显示"已写入"。
 */
export async function confirmWriteProposal(/** @type {any} */ msg, /** @type {any} */ wp) {
  const prop = wp || (msg && msg.writeProposal)
  if (!prop || prop.status !== 'pending') return
  const r = await confirmWrite(prop.id)
  if (r.ok) {
    prop.status = 'done'
  } else {
    prop.status = 'invalid'
  }
  persistConversation()
  return r
}

/**
 * 用户点了确认卡上的「取消」：不入队、不落库，仅标记 cancelled；
 * 已提取的内容存为草稿（模块 6），用户可说「继续草稿」接着填。
 */
export function cancelWriteProposal(/** @type {any} */ msg, /** @type {any} */ wp) {
  const prop = wp || (msg && msg.writeProposal)
  if (!prop || prop.status !== 'pending') return
  const r = cancelWrite(prop.id)
  if (r.ok) {
    prop.status = 'cancelled'
    if (r.draftId) prop.draftId = r.draftId
  }
  persistConversation()
  return r
}

/**
 * 用户点了**已写入**那张卡上的「撤销这条」：按提案 id 精确回滚，
 * 成功把状态记成 `rolledback`。
 *
 * 为什么不复用 `cancelled`：两者在界面上都显示成一枚徽标，但一个是
 * 「**曾经写进库了**、现在撤回来了」，一个是「从没写过任何数据」。
 * 共用一个状态的话，回看会话时这两件事长得一模一样 —— 而"这条到底动没动过数据"
 * 恰恰是用户最需要一眼看清的那件事。
 */
export function rollbackWriteProposal(/** @type {any} */ msg, /** @type {any} */ wp) {
  const prop = wp || (msg && msg.writeProposal)
  if (!prop || !prop.id) return { ok: false, reason: '这条消息上没有写入记录' }
  const r = rollbackWriteByProposal(prop.id)
  if (r.ok) {
    prop.status = 'rolledback'
    persistConversation()
  }
  return r
}

/** 该提案是否仍在等待确认（确认/取消按钮据此可点） */
export function writePending(/** @type {any} */ id) {
  return isPending(id)
}
