// @ts-check
import { computed } from 'vue'
import { llmCancel } from '../../utils/llmClient'
import { busy, messages } from './runtime'
import { turnState } from './turnState'

export const generating = computed(() =>
  busy.value || messages.value.some((/** @type {any} */ m) => m && m.narration === 'running')
)

/**
 * 用户按了「停止」。**尽力而为，且如实回报**：
 *
 * @returns {Promise<{typing:boolean, cancelled:boolean}>}
 *   `typing`    —— 中止了这一轮的结论上屏（剩下的字会直接整段显示）
 *   `cancelled` —— 主进程那边**确实**中止了一次进行中的生成
 *   两个都是 false 表示这一下没停到任何东西（界面据此说一句，而不是假装停了）。
 */
export async function stopGenerating() {
  // ① 打字机/上屏：先做，它是同步的、看得见的 —— 点下去字就该全部出来
  const typing = !!turnState.typingAbort
  if (turnState.typingAbort) {
    try { (/** @type {any} */ (turnState.typingAbort)).abort() } catch (_) { /* 已经中止过也不算错 */ }
  }
  // ② 模型侧：规划/查询与本地润色共用同一个引擎。llmCancel 会等这一轮真的退栈
  //    再回话（见主进程 abortActiveGeneration），所以"停止后立刻再问"不会撞上并发守卫。
  //    返回值可信：只有在途真有一轮生成时它才是 true（已结束的生成不算取消）。
  let cancelled
  try { cancelled = await llmCancel() } catch (_) { cancelled = false }
  return { typing, cancelled: !!cancelled }
}
