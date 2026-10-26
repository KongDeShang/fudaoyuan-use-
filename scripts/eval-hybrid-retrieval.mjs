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

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EMBED_DIR = join(ROOT, 'resources', 'embeddings')

// 与 tests/retrievalEval.test.js 的 GOLDEN 同源（保持两份一致，改动时同步改）。
const STORE = {
  policy: [
    { id: 'p1', title: '家庭经济困难学生认定办法', category: '资助', summary: 'A 等为特别困难', content: '家庭经济困难可申请助学金，按 A/B/C 三等认定，建档立卡学生优先。' },
    { id: 'p2', title: '评优评奖实施细则', category: '评优', summary: '综合测评前 30% 可参评', content: '学年综合测评成绩前 30% 的学生可申请评优，不得有处分记录。' },
    { id: 'p3', title: '学业预警与帮扶办法', category: '学业', summary: '挂科 2 门进入预警', content: '一学期不及格课程达 2 门进入学业预警，安排学业帮扶与谈话。' },
    { id: 'p4', title: '考勤管理规定', category: '考勤', summary: '连续缺勤 3 次约谈', content: '连续缺勤 3 次由辅导员约谈，5 次报学院处理。' },
    { id: 'p5', title: '心理危机干预预案', category: '心理', summary: '高危立即报告', content: '发现自残、自杀等危机信号，立即报告并启动心理危机干预。' }
  ]
}

const GOLDEN = [
  { query: '家庭困难能申请什么资助', expect: 'policy:p1' },
  { query: '挂科几门会学业预警', expect: 'policy:p3' },
  { query: '连续缺勤怎么处理', expect: 'policy:p4' },
  { query: '学生有自残倾向怎么办', expect: 'policy:p5' },
  { query: '评优有什么条件', expect: 'policy:p2' }
]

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
