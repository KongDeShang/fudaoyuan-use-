/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 长会话的「前情」摘要（第 4 期 4c 的后半）。
 *
 * ## 它补的是哪一个洞
 *
 * 会话上下文只有最近三轮（chatSession 的 buildTurnHistory），更早的轮次**整条丢掉**。
 * 于是问了十轮的会话里，模型不知道「那个班」指的是哪个班 —— 而用户完全有理由认为它记得。
 *
 * ## 为什么只用「问句」，不摘要答句
 *
 * 摘要是**有损**的。答句里全是数字（「挂科 3 人、及格率 50%」），一旦被压缩，
 * 数字就脱离了它的口径与时间范围，而模型会把它当成一条独立的事实接着推理 ——
 * 那正是第 1 期那套核对器要防的事，没理由在摘要这一层自己制造。
 * 问句不带数字口径问题，却恰好承载了指代所需的信息（「计算机1班的考勤怎么样」）。
 *
 * ## 启发式，不用模型
 *
 * 让它小、快、可断言：不问模型、不花一轮生成、纯函数。
 */

const DIGEST_PREFIX = '更早聊过：'

/** @param {any} v */
function normQ(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim()
}

/**
 * 会话里**更早**的那些问句（按时间序，**最近的排在最后**）。
 *
 * @param {Array<any>} messages 会话消息（最后一条是「正在回答的这个提问」，不算历史）
 * @param {{keepTurns?:number, maxItems?:number}} [o]
 *   keepTurns：最近多少轮已经进上下文了，不重复放进前情（默认 3，与 buildTurnHistory 一致）；
 *   maxItems：最多取几条（默认 5）
 * @returns {string[]}
 */
export function earlierQuestions(messages, { keepTurns = 3, maxItems = 5 } = {}) {
  const list = Array.isArray(messages) ? messages : []
  const questions = []
  for (const m of list) {
    if (m && m.role === 'user') {
      const q = normQ(m.content)
      if (q) questions.push(q)
    }
  }
  // 最后一条是正在回答的提问，不属于历史
  if (questions.length) questions.pop()
  // 最近 keepTurns 轮已经在 buildTurnHistory 里了
  const keep = Math.max(0, Number(keepTurns) || 0)
  const earlier = questions.slice(0, Math.max(0, questions.length - keep))
  const limit = Math.max(1, Number(maxItems) || 1)
  return earlier.slice(Math.max(0, earlier.length - limit))
}

/**
 * 把更早的轮次压成一行前情。没有更早的轮次时返回空串（**不返回一个空壳前缀**）。
 *
 * @returns {string} 形如「更早聊过：问句一；问句二」
 */
/** @param {any} messages */
export function buildEarlierDigest(messages, { keepTurns = 3, maxItems = 5, maxChars = 200, itemChars = 24 } = {}) {
  /** @type {string[]} */
  const items = []
  const cap = Math.max(1, Number(maxChars) || 1)
  const per = Math.max(4, Number(itemChars) || 24)
  const raw = earlierQuestions(messages, { keepTurns, maxItems })
  for (const q of raw) {
    const clipped = q.length > per ? q.slice(0, per) + '…' : q
    // 连着重复问同一件事，摘要里只说一次
    if (items[items.length - 1] === clipped) continue
    items.push(clipped)
  }
  if (!items.length) return ''
  let rest = items
  while (rest.length > 1) {
    const text = DIGEST_PREFIX + rest.join('；')
    if (text.length <= cap) return text
    // 超长从**最早**的开始丢：留下离现在最近的
    rest = rest.slice(1)
  }
  const one = DIGEST_PREFIX + rest[0]
  return one.length <= cap ? one : one.slice(0, cap - 1) + '…'
}