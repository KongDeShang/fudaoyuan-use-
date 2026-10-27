/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 渲染端本地模型客户端
 *
 * 统一封装 preload 的 llm 桥（唯一的调用出口）：
 *   · Electron 模式：走 window.electronAPI.llm（主进程 node-llama-cpp）
 *   · 浏览器模式（vite dev / e2e）：无桥可用，统一降级为 unavailable，
 *     由叙述层回退到规则层结论——界面永不露怯，e2e 也天然覆盖降级路径。
 *
 * 本文件只做**传输**：不认识结论怎么写、不认识 prompt 该说什么。
 * 叙述 prompt 在 utils/ai/narrate.js，校验在 utils/ai/narrateValidators.js。
 * （徐工把 prompt 模板也放在这个文件里，那是"传输 + 业务"混在一起；此处分开。）
 */
import { APP_VERSION } from './version'
import { noteAiModelCall } from './ai/aiTelemetry'

/** 当前环境是否有本地模型引擎（仅 Electron 打包/开发模式） */
export function llmAvailable() {
  return !!(
    typeof window !== 'undefined' &&
    window.electronAPI &&
    window.electronAPI.llm
  )
}

/** 查询引擎状态：{ state, error, info, currentTierId, modelDir }，state: idle|loading|ready|generating|failed|unavailable */
export async function llmStatus() {
  if (!llmAvailable()) return { state: 'unavailable', error: '当前为浏览器模式，无本地模型引擎', info: null }
  try {
    return await window.electronAPI.llm.status()
  } catch (err) {
    return { state: 'failed', error: (err && err.message) || String(err), info: null }
  }
}

/** 触发加载（幂等，主进程内部状态机去重） */
export async function llmLoad() {
  if (!llmAvailable()) return { ok: false, error: '浏览器模式无本地模型引擎' }
  try {
    return await window.electronAPI.llm.load()
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) }
  }
}

let requestSeq = 0

/**
 * 流式生成：返回 Promise（完整结果），增量通过 onChunk 回调。
 *
 * ⚠️ 修掉的两个缺陷（都是"声明了却不生效"的静默失效）：
 *   1. 上一版的 JSDoc 写着 `options.onToken`，而函数体里**从来没有调用过它** ——
 *      调用方按文档接了回调，却一个字都收不到，且不报错。
 *   2. preload 曾经把入参再次包装成 `{ prompt }`，而调用方传的本身就是对象，
 *      主进程实际收到 `{prompt:{prompt,context,privacyMode}}`。现在两侧都按
 *      正确形状传（`{prompt, requestId}`），主进程另有一层下钻兼容历史形状。
 *
 * requestId 让 llm:progress 的增量可以归属到具体的那一次请求：单窗口串行时用不上，
 * 但两次生成交错时（用户连点）增量会串到对方的气泡里，加上它成本为零。
 *
 * @param {string} prompt
 * @param {{ onChunk?: (text:string)=>void, onThinking?: (text:string)=>void, mode?: 'narrate'|'structured'|'qa', noThink?: boolean }} [opts]
 *        mode 决定主进程用哪套系统提示（缺省 narrate）：自由问答传 'qa'，
 *        查询/规划传 'structured'，叙述润色用缺省 'narrate'。
 *        noThink 为 true 时走 Qwen3 快速模式（不输出思考段），用于空回答重试。
 *        onThinking 接收 Qwen3 的**思考段**增量（v2.4 双段输出，先于回答段）。
 * `busy` 是主进程并发守卫的答复（上一次还没生成完），调用方要单独认它 ——
 * narrate 那条路会把它翻成「本地改写正忙」，而不是并进"失败"里。
 *
 * @returns {Promise<{ok:boolean, text?:string, thinking?:string, error?:string, aborted?:boolean, busy?:boolean, hitLimit?:boolean}>}
 */
export async function llmGenerate(prompt, { onChunk, onThinking, mode, noThink = false } = {}) {
  if (!llmAvailable()) return { ok: false, error: '浏览器模式无本地模型引擎', aborted: false }

  const requestId = `r${++requestSeq}`
  const offs = []
  if (onChunk && window.electronAPI.llm.onProgress) {
    offs.push(window.electronAPI.llm.onProgress((/** @type {any} */ { text, requestId: rid }) => {
      // 有 requestId 就按它过滤；缺失（旧版主进程）则一律接受，保持可用
      if (text && (!rid || rid === requestId)) onChunk(text)
    }))
  }
  if (onThinking && window.electronAPI.llm.onThinking) {
    offs.push(window.electronAPI.llm.onThinking((/** @type {any} */ { text, requestId: rid }) => {
      if (text && (!rid || rid === requestId)) onThinking(text)
    }))
  }

  try {
    // 只统计真实发起的本地生成；浏览器模式/无桥时上面的短路不会走到这里。
    noteAiModelCall()
    // 注意：不在 llm:done 上挂常驻订阅 —— invoke 的返回值已经带了完整结果，
    // 那个订阅只是把回调注册进去再也不触发，是纯噪音。
    return await window.electronAPI.llm.generate({ prompt, requestId, mode, noThink: !!noThink })
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err), aborted: false }
  } finally {
    for (const off of offs) off()
  }
}

/** 取消当前生成 */
export async function llmCancel() {
  if (!llmAvailable()) return false
  try {
    const r = await window.electronAPI.llm.cancel()
    return !!(r && r.ok)
  } catch {
    return false
  }
}

/** 列出所有模型档位及安装状态 */
export async function llmListModels() {
  if (!llmAvailable()) return { ok: false, error: '浏览器模式无本地模型引擎', tiers: [], current: null }
  try {
    return await window.electronAPI.llm.listModels()
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err), tiers: [], current: null }
  }
}

/**
 * 切换模型档位。
 * 入参按 `{ id }` 传（主进程同时兼容裸字符串，但新代码一律用对象形状，
 * 免得两侧契约再次漂移 —— 徐工的档位切换曾经因为一处传裸串而从未成功过）。
 */
export async function llmSwitchModel(/** @type {any} */ id) {
  if (!llmAvailable()) return { ok: false, error: '浏览器模式无本地模型引擎' }
  try {
    return await window.electronAPI.llm.switchModel({ id })
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) }
  }
}

/**
 * 是否在 Electron 环境中
 */
export function isElectron() {
  return !!window.electronAPI?.isElectron
}

/**
 * 获取应用版本
 */
export async function getAppVersion() {
  if (window.electronAPI?.app?.version) {
    return await window.electronAPI.app.version()
  }
  return APP_VERSION
}

/**
 * 获取用户数据路径
 */
export async function getUserDataPath() {
  if (window.electronAPI?.app?.userDataPath) {
    return await window.electronAPI.app.userDataPath()
  }
  return null
}
