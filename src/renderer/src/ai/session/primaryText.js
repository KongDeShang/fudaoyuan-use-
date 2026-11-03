// @ts-check

/**
 * 模型文本置为主展示（2026-11-03 主笔批 A）。
 *
 * 叙述润色与「模型主笔」两条路共用这一个动作：把模型生成的文本设为气泡正文，
 * 原规则结论收进 `originalShown`（界面「看具体数字」可切回）。两条铁律不变：
 *   · 复制 / 导出 / 报告页仍读 `authority`（原始结论），这里只动展示；
 *   · 只有过了各自守卫的文本才允许走到这里（叙述层三道校验 / 主笔对账）。
 *
 * 单函数、可单测；不 import Vue（消息是 reactive 代理，直接改属性即可触发）。
 * @param {any} msg chatSession 里那条 assistant 消息
 * @param {string} text 模型生成的正文
 */
export function applyPrimaryText(msg, text) {
  const shown = String(text || '')
  msg.content = shown
  msg.narration = 'done'
  msg.narrationLabel = ''
  msg.originalShown = msg.shown
  msg.shown = shown
  msg.humanPrimary = true
}
