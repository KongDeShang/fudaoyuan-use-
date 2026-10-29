#!/usr/bin/env node
/**
 * P3-2-6 · 混合检索评测（真实 bge 模型版）。
 *
 * 在同一份黄金查询集上对比 BM25 与「BM25 + embedding」两路的 recall@k，
 * 作为「启用 embedding 还是退回 BM25」的证据。embedding 那一路只有在
 * 召回上**不劣于** BM25 才值得启用（RR 融合本身只增不删候选，风险是重排后
 * 把 BM25 的命中挤出 top-k，所以这里必须真跑，不能拍脑袋）。
 *
 * 用法：npm run ai:hybrid:eval
 */
import { getLlama, readGgufFileInfo, LlamaLogLevel } from 'node-llama-cpp'
import { readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPolicyCorpus, buildTokenIndex, searchPolicy } from '../src/renderer/src/utils/ai/policyIndex.js'
import { hybridSearch } from '../src/renderer/src/utils/ai/hybridMerge.js'
import { GOLDEN, POLICY_STORE as STORE } from '../tests/fixtures/retrievalGolden.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EMBED_DIR = join(ROOT, 'resources', 'embeddings')

function l2Normalize(vec) {
  let sum = 0
  for (const v of vec) sum += v * v
  const norm = Math.sqrt(sum)
  if (!norm) return vec.slice()
  return vec.map(v => v / norm)
}

function recallAt(ids, expect, k) {
  return ids.slice(0, k).includes(expect) ? 1 : 0
}

async function run() {
  const corpus = buildPolicyCorpus(STORE)
  const index = buildTokenIndex(corpus)

  // 加载 bge，算全部语料与查询向量（一次加载，算完即释放）。
  const ggufs = readdirSync(EMBED_DIR).filter(f => f.endsWith('.gguf'))
  if (!ggufs.length) throw new Error('resources/embeddings 下没有 GGUF，先下载或运行 spike')
  const file = join(EMBED_DIR, ggufs[0])
  const info = await readGgufFileInfo(file)
  if ((info.metadata?.bert?.pooling_type) !== 2) throw new Error('bge 模型池化不是 CLS')

  const llama = await getLlama({ skipDownload: true, logLevel: LlamaLogLevel.error })
  const model = await llama.loadModel({ modelPath: file })
  const ctx = await model.createEmbeddingContext({ contextSize: 512 })
  const embed = async (text) => {
    const e = await ctx.getEmbeddingFor(text)
    return l2Normalize(Array.from(e.vector))
  }
  const vectors = new Map()
  for (const c of corpus) vectors.set(c.id, await embed(c.text))
  const queryVectors = new Map()
  for (const g of GOLDEN) queryVectors.set(g.query, await embed(g.query))
  await ctx.dispose()
  await model.dispose()
  await llama.dispose()

  const rows = GOLDEN.map((g) => {
    const bm25 = searchPolicy(corpus, index, g.query, 3).map(c => c.id)
    const hybrid = hybridSearch({
      corpus,
      index,
      vectors,
      queryVector: queryVectors.get(g.query),
      query: g.query,
      limit: 3
    }).map(c => c.id)
    return {
      query: g.query,
      expect: g.expect,
      bm25,
      hybrid,
      bm25Hit: recallAt(bm25, g.expect, 3),
      hybridHit: recallAt(hybrid, g.expect, 3)
    }
  })

  const sum = (f) => rows.reduce((n, r) => n + f(r), 0)
  const result = {
    ok: true,
    model: ggufs[0],
    recall3: {
      bm25: +(sum(r => r.bm25Hit) / rows.length).toFixed(3),
      hybrid: +(sum(r => r.hybridHit) / rows.length).toFixed(3)
    },
    rows
  }
  console.log(JSON.stringify(result, null, 2))
  // 门禁：hybrid 不得劣于 BM25（RR 融合的底线是不破坏精确词召回）。
  process.exitCode = result.recall3.hybrid >= result.recall3.bm25 ? 0 : 1
}

run().catch((err) => {
  console.error('✗', err && err.message ? err.message : String(err))
  process.exitCode = 1
})
