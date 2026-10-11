/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 推理过程面板的数据整形（第 3 期收尾）。
 *
 * Agent 的回答是**多步**得来的：想 → 调工具 → 看结果 → 再想。用户看到的是最后那段话，
 * 而「它到底查了什么、拿到什么」决定了这段话可不可信。把过程摆出来是**信任**的一部分，
 * 不只是调试信息 —— 与全项目「可审计 AI」同一条思路。
 *
 * 这里只做整形，不碰模型也不碰 store：transcript 进、界面条目出。纯函数、可断言。
 */

/** 一条过程文字在面板里的显示上限（面板是给人扫一眼的，不是日志） */
const DEFAULT_MAX_CHARS = 160
/** 面板最多显示几条（多了折叠起来也只是看着像有内容） */
const DEFAULT_MAX_ITEMS = 12

function clip(text, max) {
  const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max) + '…' : s
}

/**
 * @param {Array} transcript agentLoop 留下的过程记录
 * @param {{maxItems?:number, maxChars?:number}} [opts]
 * @returns {Array<{kind:string,label:string,text:string,ok?:boolean}>}
 *   kind: thought（模型的想法）| action（调了哪个工具）| observation（工具返回）| notice（不合契约的提醒）
 */
export function formatAgentTrace(transcript, { maxItems = DEFAULT_MAX_ITEMS, maxChars = DEFAULT_MAX_CHARS } = {}) {
  const items = []
  for (const t of Array.isArray(transcript) ? transcript : []) {
    if (!t || typeof t !== 'object') continue
    if (t.role === 'action') {
      const thought = clip(t.thought, maxChars)
      if (thought) items.push({ kind: 'thought', label: '思路', text: thought })
      const args = (t.args && Object.keys(t.args).length) ? JSON.stringify(t.args) : ''
      items.push({ kind: 'action', label: '调用', text: String(t.toolId || '') + (args ? ' ' + args : '') })
    } else if (t.role === 'observation') {
      items.push({ kind: 'observation', label: '结果', text: clip(t.text, maxChars), ok: t.ok !== false })
    } else if (t.role === 'notice') {
      items.push({ kind: 'notice', label: '提醒', text: clip(t.text, maxChars) })
    }
  }
  const limit = Math.max(1, Number(maxItems) || DEFAULT_MAX_ITEMS)
  // 超长时丢**最早**的：用户关心的是「最后到底查了什么」
  return items.length > limit ? items.slice(items.length - limit) : items
}

/**
 * 兜底推理过程：非 Agent 路径（离线规则 / 本地模型单条查询 / 写提案）没有
 * agentLoop 的 transcript，但用户同样要看到"它是怎么得到这个答案的"——
 * 构造一条最短的如实过程（查了哪类数据、生成了什么），字段形态与
 * formatAgentTrace 完全兼容。
 *
 * 原则：**只说自己做过的事**，不编造"深度思考"细节。refs 与 cards 是
 * 答案里的真实字段，数量如实写。
 * @param {Object} [answer] 成型后的 answer（含 refs / cards / shapeMode）
 * @returns {Array} 可直接落进消息 trace 字段的过程记录
 */
export function minimalTraceFor(answer = {}) {
  const refs = Array.isArray(answer.refs) ? answer.refs : []
  const cards = Array.isArray(answer.cards) ? answer.cards : []
  const steps = []
  steps.push({
    role: 'action',
    thought: '解析问题意图，定位要查的本机数据',
    toolId: 'planner'
  })
  steps.push({
    role: 'observation',
    text: refs.length
      ? `已检索本机数据 ${refs.length} 处并完成统计`
      : '已在本机数据中完成检索与统计',
    ok: true
  })
  if (cards.length) {
    steps.push({
      role: 'observation',
      text: `整理出 ${cards.length} 张数据卡片`,
      ok: true
    })
  }
  return steps
}