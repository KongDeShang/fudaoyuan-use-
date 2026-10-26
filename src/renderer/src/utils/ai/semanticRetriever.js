/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 语义召回（P3-2-3）：向量余弦相似度 + top-k。embedding 由调用方注入
 * （P3-2-4 的 bge 模型，或 spike 里的千问 embedding），这里只做纯数学，
 * 离线可测、不碰模型。
 */

/**
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number}
 */
export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  if (!na || !nb) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

/**
 * 按余弦相似度取 top-k。
 * @param {Map<string, number[]>} vectors
 * @param {number[]} queryVector
 * @param {number} [limit]
 * @returns {Array<{id:string, score:number}>}
 */
export function retrieveByVectors(vectors, queryVector, limit = 8) {
  const scored = []
  for (const [id, vec] of vectors) {
    scored.push({ id, score: cosineSimilarity(vec, queryVector) })
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .filter(item => item.score > 0)
}
