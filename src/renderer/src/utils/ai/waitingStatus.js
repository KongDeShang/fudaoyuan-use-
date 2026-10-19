/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 等待气泡的文案纯函数（批次 D）。
 *
 * 一次提问会经过"查本机数据 → 模型兜底 → 结论上屏"好几段，每段该说的话不一样。
 * 这里只根据状态算出**一句**等待文案，不碰任何界面与计时器；组件照着画即可。
 *
 * 为什么单独抽出来：等待文案的判据横跨 busy / waitPhase / llmState / noModel /
 * elapsedMs 五个量，塞进组件里就是一大段没人测得到的条件；抽成纯函数后六类状态
 * 都能在单测里钉死，界面坏没坏一眼就看得出来。
 */

/** 首次加载视为"慢响应"的阈值（毫秒）。与计划 D4 对齐。 */
export const SLOW_LOAD_MS = 15000

/**
 * @typedef {{busy:boolean, waitPhase:string, llmState:string, noModel:boolean, elapsedMs:number, thinkingStarted?:boolean, answerStarted?:boolean, progress?:string}} WaitingInput
 * @typedef {{text:string, kind:string, slow:boolean}} WaitingStatus
 */

/**
 * 计算当前该给用户看的一句等待文案。
 *
 * @param {WaitingInput} input
 * @returns {WaitingStatus}
 */
export function waitingStatus({ busy, waitPhase, llmState, noModel, elapsedMs = 0, thinkingStarted = false, answerStarted = false, progress = '' }) {
  if (!busy) return { text: '', kind: 'idle', slow: false }
  // 真实工具步骤优先于固定阶段文案：有就显示“正在核对考勤”，没有才退回通用句子。
  if (String(progress || '').trim()) {
    return { text: String(progress).trim(), kind: 'tool-progress', slow: false }
  }

  // 没装模型就不走模型那条路：普通规则查询绝不误报成"模型正在加载"。
  if (waitPhase === 'model' && !noModel) {
    if (llmState === 'loading') {
      const slow = Number(elapsedMs) >= SLOW_LOAD_MS
      return {
        text: slow ? '首次加载可能需要几十秒，请继续等待…' : '本地模型正在首次加载，请稍等…',
        kind: slow ? 'model-loading-slow' : 'model-loading',
        slow
      }
    }
    if (llmState === 'failed' || llmState === 'unavailable') {
      return { text: '本地模型暂时不可用，正在改用本机数据回答…', kind: 'model-fallback', slow: false }
    }
    // 正文已经开始流式冒出来（批次 3b）：等待文案推进到"正在输入"。
    if (answerStarted) {
      return { text: '正在输入回答…', kind: 'model-answering', slow: false }
    }
    // 思考过程已经流式冒出来（Qwen3 思考段）——从"正在思考"推进到"正在深度思考"。
    if (thinkingStarted) {
      return { text: '正在深度思考，马上就好…', kind: 'model-thinking-deep', slow: false }
    }
    return { text: '本地模型正在思考回复，请稍等…', kind: 'model-thinking', slow: false }
  }

  return { text: '正在查找本机数据…', kind: 'local-data', slow: false }
}
