/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 渲染端语义检索客户端：封装 preload 的 embedding 桥。
 *
 *   · Electron 模式：走 window.electronAPI.embedding（主进程 bge）；
 *   · 浏览器模式（vite dev / e2e）：无桥可用，统一 unavailable，
 *     调用方回退 BM25 —— 语义召回是增强，不是必需。
 */

/** 当前环境是否有语义检索引擎。 */
export function embeddingAvailable() {
  return !!(
    typeof window !== 'undefined' &&
    window.electronAPI &&
    window.electronAPI.embedding
  )
}

/** 查询引擎状态：{ available, file, busy }。 */
export async function embeddingStatus() {
  if (!embeddingAvailable()) return { available: false, busy: false }
  try {
    return await window.electronAPI.embedding.status()
  } catch (err) {
    return { available: false, busy: false, error: (err && err.message) || String(err) }
  }
}

/**
 * 把一组文本算成 L2 归一化向量。
 * @param {string[]} texts
 * @returns {Promise<{ok:boolean, vectors?:number[][], dim?:number, error?:string, busy?:boolean}>}
 */
export async function embedTexts(texts) {
  if (!embeddingAvailable()) return { ok: false, error: '浏览器模式无语义检索引擎' }
  try {
    return await window.electronAPI.embedding.embed({ texts: Array.isArray(texts) ? texts : [] })
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) }
  }
}
