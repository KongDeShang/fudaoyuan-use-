// @ts-check
import { aiDockOpenRequest, requestAiDock } from '../../utils/ai/dockBus'
import { busy, inputText, lastTask } from './runtime'
import { sendMessage } from './send'

/** @param {any} text */
export function quickAsk(text, opts = {}) {
  if (busy.value) return
  inputText.value = text
  return sendMessage(text, opts)
}

/**
 * 继续上次那件事：用恢复出来的班级/学生上下文重新问一遍上次的问题。
 * 不是把旧回答粘回来 —— 旧回答里的数字可能已经过期，重新算的才是此刻的事实。
 */
export function continueLastTask(opts = {}) {
  const task = /** @type {any} */ (lastTask.value)
  if (!task || !task.question) return null
  return sendMessage(task.question, opts)
}

/* ───────────────── 外部入口：选中文本浮层（批次二 · 2C）─────────────────
 * 这一批之前，会话只能从**面板自己内部**发起：抽屉的开合是 AiDock 的一个局部
 * `open` ref，输入框是这一层的 `inputText`。选中一段字再点"问 AI"，那一下点在
 * 页面上的浮层里 —— 它既不在抽屉里，也不是输入框，所以它需要一个对外的口子。
 *
 * 为什么用**计数器**而不是布尔量：布尔量只能表达"现在要不要开着"，连点两次
 * （先点了浮层、又按了快捷键）会被后一次覆盖；计数器每请求一次加一，
 * 监听方只看"变了"，两次请求都算数。这与 store.openGlobalProfile 那条通路
 * 同一个形状 —— 全局抽屉只认一个信号源，不各开各的 ref。
 */
// 保持旧导出名，供既有测试/调用方使用；真实状态存放在无重依赖的 dockBus。
export const openRequest = aiDockOpenRequest

/**
 * 选中文本那排按钮点下去的唯一入口。
 *
 * @param {string} text 要问的话（或要填进输入框的那段字）
 * @param {{ send?: boolean }} [opts] `send: false` = 只填不发（见 selectionAsk.js
 *   里"数字与文本为什么只填不发"那段）；默认照发
 */
export function askSelected(text, opts = {}) {
  const q = String(text == null ? '' : text).trim()
  if (!q) return
  // 先请抽屉打开，再发问：发问是同步写状态，抽屉那边是异步的过渡 ——
  // 反过来写的话，抽屉滑出来的 300ms 里用户看到的是一个空面板
  requestAiDock()
  if (opts.send === false) {
    inputText.value = q
    return
  }
  return quickAsk(q, opts)
}

/**
 * 换个视角看**同一句问题**（3c-3）。
 *
 * 点的是答案下面那排按钮（「按人排名」「按科目分组」「看近半年趋势」「和上个月比」），
 * 内容由 answerShape.shapeLenses 按能力表给出 —— 这里不认识任何业务口径，
 * 只做三件事：把那次追问记进会话、把原话连同指定视角送回去算、让气泡说清
 * "这一条是上一句的另一个视角"。
 *
 * 气泡文案写成「原话（按人排名）」而不是另造一句问话：用户看到的必须是
 * **他问过的那句 + 他点了什么**，而不是系统替他编的一个新问题。
 */
/** @param {any} msg
 * @param {any} lens */
export function sendLens(msg, lens, opts = {}) {
  if (busy.value || !msg || !lens) return
  const original = msg.question || msg.content || ''
  const shown = `${original}（${lens.label}）`
  return sendMessage(shown, { ...opts, ask: original, shape: lens.shape })
}
