#!/usr/bin/env node
/**
 * 检索评测（命令行版）：打印 recall@3 / MRR / 逐条命中，供黄金集扩充时肉眼比对。
 *
 * 用法（经 vite-node 运行，policyIndex 是 CJS + ESM 依赖混装）：
 *   npx vite-node scripts/retrieval-eval.mjs          # BM25 基线
 *   npx vite-node scripts/retrieval-eval.mjs --all    # 同时报告 embedding 侧（若已启用）
 *
 * 把真实咨询语料追加进 tests/fixtures/retrievalGolden.mjs 后重跑本脚本，
 * 记录 BM25 与 embedding 的差距 —— embedding 要拉开 ≥15–20 个百分点才值得随包。
 */
import { buildPolicyCorpus, buildTokenIndex, searchPolicy } from '../src/renderer/src/utils/ai/policyIndex.js'
import { POLICY_STORE, GOLDEN } from '../tests/fixtures/retrievalGolden.mjs'

const corpus = buildPolicyCorpus(POLICY_STORE)
const index = buildTokenIndex(corpus)

let hit = 0
let reciprocal = 0
console.log('query'.padEnd(26), 'expect'.padEnd(14), 'top3')
for (const g of GOLDEN) {
  const top = searchPolicy(corpus, index, g.query, 3).map((c) => c.id)
  const rank = top.indexOf(g.expect)
  if (rank >= 0) { hit += 1; reciprocal += 1 / (rank + 1) }
  console.log(g.query.padEnd(26), g.expect.padEnd(14), top.join(' | '), rank >= 0 ? '✓' : '✗')
}
console.log('\nBM25 recall@3:', (hit / GOLDEN.length).toFixed(3), ' MRR:', (reciprocal / GOLDEN.length).toFixed(3), ` (${hit}/${GOLDEN.length})`)
