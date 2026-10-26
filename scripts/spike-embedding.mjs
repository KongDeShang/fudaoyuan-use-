#!/usr/bin/env node
/**
 * P3-2-4 · embedding 随包前的 spike（运行时版）。
 *
 * 真正把 bge GGUF 加载起来，验证随包前必须钉死的三件事：
 *   1. 池化是 CLS（bge 用 [CLS]，不是均值池化）；
 *   2. 向量可 L2 归一化，语义相近的中文句子余弦相似度显著高于不相关的；
 *   3. embedding 上下文可以按需 load → 用完 dispose → 再 load。
 *
 * 通过：退出码 0，结论写入 stdout 末尾 JSON。
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getLlama, readGgufFileInfo, LlamaLogLevel } from 'node-llama-cpp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EMBED_DIR = join(ROOT, 'resources', 'embeddings')

/** L2 归一化：bge 要求余弦前先归一化，否则长度项污染相似度。 */
function l2Normalize(vec) {
  let sum = 0
  for (const v of vec) sum += v * v
  const norm = Math.sqrt(sum)
  if (!norm) return vec.slice()
  return vec.map(v => v / norm)
}

function cosine(a, b) {
  if (!a.length || a.length !== b.length) return 0
  let dot = 0
  for (let i = 0; i < a.length; i += 1) dot += a[i] * b[i]
  return dot
}

async function embedOnce(context, text) {
  const e = await context.getEmbeddingFor(text)
  return l2Normalize(Array.from(e.vector))
}

function fail(msg) {
  console.error(`✗ ${msg}`)
  process.exitCode = 1
}

async function run() {
  if (!existsSync(EMBED_DIR)) {
    fail(`缺少目录 ${EMBED_DIR}`)
    return
  }
  const ggufs = readdirSync(EMBED_DIR).filter(f => f.endsWith('.gguf'))
  if (!ggufs.length) {
    fail(`${EMBED_DIR} 下没有 .gguf`)
    return
  }
  const file = join(EMBED_DIR, ggufs[0])
  const head = readFileSync(file).subarray(0, 4)
  if (head.toString('ascii') !== 'GGUF') {
    fail(`${ggufs[0]} 不是合法 GGUF（magic=${JSON.stringify(head.toString('ascii'))}）`)
    return
  }

  const t0 = Date.now()
  const info = await readGgufFileInfo(file)
  const poolingType = info.metadata && info.metadata.bert && info.metadata.bert.pooling_type
  // GgufMetadataArchitecturePoolingType: none=0, mean=1, cls=2, last=3
  if (poolingType !== 2) {
    fail(`池化类型不是 CLS（bert.pooling_type=${poolingType}）。bge 必须 CLS 池化，请换带 pooling_type=cls 的 GGUF`)
    return
  }

  const llama = await getLlama({ skipDownload: true, logLevel: LlamaLogLevel.error })
  const model = await llama.loadModel({ modelPath: file })
  const vectorSize = model.embeddingVectorSize
  if (!(vectorSize >= 128)) {
    fail(`embedding 向量维度异常：${vectorSize}`)
    await model.dispose()
    await llama.dispose()
    return
  }

  const loadMs0 = Date.now() - t0
  const ctx = await model.createEmbeddingContext({ contextSize: 512 })

  const texts = {
    scoreA: '学生成绩不及格需要补考',
    scoreB: '该生多门课程挂科需要重修',
    dorm: '宿舍卫生检查被扣分',
    aidA: '家庭经济困难可以申请助学金',
    aidB: '家庭困难学生可申请资助',
    attend: '考勤管理规定'
  }
  const vec = {}
  for (const [key, text] of Object.entries(texts)) vec[key] = await embedOnce(ctx, text)

  const simScore = cosine(vec.scoreA, vec.scoreB)
  const crossScoreDorm = cosine(vec.scoreA, vec.dorm)
  const simAid = cosine(vec.aidA, vec.aidB)
  const crossAidAttend = cosine(vec.aidA, vec.attend)

  let ok = true
  const margin = 0.12
  const floor = 0.5
  if (simScore < floor) { ok = false; fail(`成绩近义对相似度过低：${simScore.toFixed(3)}（期望 ≥ ${floor}）`) }
  if (simScore - crossScoreDorm < margin) { ok = false; fail(`成绩近义对未显著高于无关对：sim=${simScore.toFixed(3)} cross=${crossScoreDorm.toFixed(3)}`) }
  if (simAid < floor) { ok = false; fail(`资助近义对相似度过低：${simAid.toFixed(3)}（期望 ≥ ${floor}）`) }
  if (simAid - crossAidAttend < margin) { ok = false; fail(`资助近义对未显著高于无关对：sim=${simAid.toFixed(3)} cross=${crossAidAttend.toFixed(3)}`) }

  // 按需 load/unload：dispose 后重建上下文，同一文本向量应稳定复现。
  await ctx.dispose()
  const ctx2 = await model.createEmbeddingContext({ contextSize: 512 })
  const vecAgain = await embedOnce(ctx2, texts.scoreA)
  await ctx2.dispose()
  const stability = cosine(vec.scoreA, vecAgain)
  if (stability < 0.999) { ok = false; fail(`dispose→reload 后向量不稳定：cos=${stability.toFixed(6)}（期望 ≥ 0.999）`) }

  await model.dispose()
  await llama.dispose()

  const result = {
    ok,
    file: ggufs[0],
    sizeMiB: +(readFileSync(file).length / 1024 / 1024).toFixed(1),
    pooling: 'cls',
    poolingType,
    vectorSize,
    loadMs: loadMs0,
    probes: {
      scoreParaphrase: +simScore.toFixed(4),
      scoreVsDorm: +crossScoreDorm.toFixed(4),
      aidParaphrase: +simAid.toFixed(4),
      aidVsAttend: +crossAidAttend.toFixed(4),
      reloadStability: +stability.toFixed(6)
    }
  }
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = ok ? 0 : 1
}

run().catch((err) => {
  fail(err && err.message ? err.message : String(err))
})
