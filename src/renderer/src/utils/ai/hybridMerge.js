/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 混合检索融合（P3-2-3）：BM25（精确词）+ embedding（改写）两条路的 RR 融合。
 * 不偏袒任一路：某一路召回弱时，另一路仍能把正确结果捞回来。
 */

import { searchPolicy } from './policyIndex'
import { retrieveByVectors } from './semanticRetriever'

/**
 * Reciprocal Rank Fusion：把多条「已按相关度排序的 id 列表」合并成一条。
 * @param {string[][]} lists
 * @param {number} [k]
 * @returns {Array<{id:string, score:number}>}
 */
export function reciprocalRankFusion(lists, k = 60) {
  const scores = new Map()
  for (const list of lists) {
    list.forEach((id, rank) => {
      scores.set(id, (scores.get(id) || 0) + 1 / (k + rank + 1))
    })
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, score]) => ({ id, score }))
}

/**
 * 混合检索：BM25 与 embedding 并行召回后融合。
 * @param {{
 *   corpus:Array<any>,
 *   index:Map<string, Set<string>>,
 *   vectors:Map<string, number[]>,
 *   queryVector:number[],
 *   query:string,
 *   limit?:number
 * }} input
 */
export function hybridSearch({ corpus, index, vectors, queryVector, query, limit = 8 }) {
  const bm25Ids = searchPolicy(corpus, index, query, limit * 2).map((/** @type {any} */ c) => c.id)
  const embedIds = retrieveByVectors(vectors, queryVector, limit * 2).map(r => r.id)
  const fused = reciprocalRankFusion([bm25Ids, embedIds])
  const byId = new Map(corpus.map((/** @type {any} */ c) => [c.id, c]))
  return fused.slice(0, limit).map(({ id, score }) => ({ ...byId.get(id), score }))
}
