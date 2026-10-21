/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 渲染端模型分发客户端
 *
 * 统一封装 preload 的 models 桥（唯一的调用出口）：
 *   · Electron 模式：走 window.electronAPI.models（主进程 modelManager）
 *   · 浏览器模式（vite dev / e2e）：无桥可用，统一降级（列表空 / 操作失败），
 *     界面显示"浏览器模式无分发引擎"，不阻塞主流程。
 *
 * ⚠️ 入参一律传 `{ id }` 而不是裸字符串。主进程两种形状都认（见 modelManager 的 pickId），
 * 但新代码统一用对象：徐工的档位切换就是栽在"一侧传裸串、另一侧读 .id"上，
 * 表现为"缺少档位 id"，看着像参数校验，实际是两侧契约漂移，查了很久。
 */

/** 当前环境是否有模型分发能力（仅 Electron 打包/开发模式） */
export function modelsAvailable() {
  return !!(
    typeof window !== 'undefined' &&
    window.electronAPI &&
    window.electronAPI.models
  )
}

/** 内置清单 + 本地安装状态合并列表 */
export async function modelsList() {
  if (!modelsAvailable()) return { ok: false, error: '浏览器模式无分发引擎', models: [], source: 'builtin' }
  try {
    return await window.electronAPI.models.list()
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err), models: [], source: 'builtin' }
  }
}

/** 触发下载（主进程推送 models:progress 进度） */
/** @param {any} id */
export async function modelsDownload(id) {
  if (!modelsAvailable()) return { ok: false, error: '浏览器模式无分发引擎' }
  try {
    return await window.electronAPI.models.download({ id })
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) }
  }
}

/** 取消当前下载（2.3.4 · F7）。返回 { ok, canceled }；canceled=false 表示本来就没有下载在跑 */
export async function modelsCancelDownload() {
  if (!modelsAvailable() || typeof window.electronAPI.models.cancelDownload !== 'function') {
    return { ok: false, error: '浏览器模式无分发引擎' }
  }
  try {
    return await window.electronAPI.models.cancelDownload()
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) }
  }
}

/** 删除已下载模型（释放空间） */
/** @param {any} id */
export async function modelsDelete(id) {
  if (!modelsAvailable()) return { ok: false, error: '浏览器模式无分发引擎' }
  try {
    return await window.electronAPI.models.deleteModel({ id })
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) }
  }
}

/** 清理 v2.8 之前的旧模型目录（只清理主进程白名单内的目录） */
export async function modelsCleanupLegacy() {
  if (!modelsAvailable() || typeof window.electronAPI.models.cleanupLegacy !== 'function') {
    return { ok: false, error: '浏览器模式无分发引擎' }
  }
  try {
    return await window.electronAPI.models.cleanupLegacy()
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) }
  }
}

/**
 * 打开下载模型的存放目录（系统文件管理器）
 *
 * 目录路径由主进程自己算（userData/models），渲染层不传路径 —— 也就没有路径穿越的入口。
 */
export async function modelsOpenDir() {
  if (!modelsAvailable() || typeof window.electronAPI.models.openDir !== 'function') {
    return { ok: false, error: '浏览器模式无分发引擎' }
  }
  try {
    return await window.electronAPI.models.openDir()
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) }
  }
}

/** 订阅下载进度：返回取消订阅函数 */
/** @param {any} cb */
export function onModelsProgress(cb) {
  if (!modelsAvailable()) return () => {}
  return window.electronAPI.models.onProgress(cb)
}
