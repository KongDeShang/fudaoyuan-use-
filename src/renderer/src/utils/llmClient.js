/**
 * LLM 客户端
 * Electron IPC 模式 / 浏览器降级
 */
import { APP_VERSION } from './version'

let _status = { available: false, model: null }

/**
 * 获取 LLM 状态
 */
export async function getLlmStatus() {
  if (window.electronAPI?.llm?.status) {
    try {
      _status = await window.electronAPI.llm.status()
    } catch (_) {
      _status = { available: false, model: null }
    }
  }
  return _status
}

/**
 * 加载本地模型
 */
export async function loadModel() {
  if (!window.electronAPI?.llm?.load) {
    return { ok: false, error: '非 Electron 环境，无法加载本地模型' }
  }
  const result = await window.electronAPI.llm.load()
  if (result.ok) {
    _status = { available: true, model: result.model }
  }
  return result
}

/**
 * 生成回复（流式）
 * @param {string} prompt - 用户输入
 * @param {Object} options
 * @param {Function} options.onToken - 每个 token 的回调
 * @param {Function} options.onDone - 完成回调
 * @param {Function} options.onError - 错误回调
 */
export async function generate(prompt, options = {}) {
  if (!window.electronAPI?.llm?.generate) {
    // 浏览器降级：返回提示信息
    const msg = '本地模型不可用。请在 Electron 桌面端中使用 AI 功能。'
    options.onError?.(msg)
    return { ok: false, error: msg }
  }

  try {
    const result = await window.electronAPI.llm.generate(prompt)
    if (result.ok) {
      options.onDone?.(result.text)
    } else {
      options.onError?.(result.error)
    }
    return result
  } catch (error) {
    options.onError?.(error.message)
    return { ok: false, error: error.message }
  }
}

/**
 * 取消当前生成
 */
export async function cancelGeneration() {
  if (window.electronAPI?.llm?.cancel) {
    await window.electronAPI.llm.cancel()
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
