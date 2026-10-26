#!/usr/bin/env node
/**
 * P3-2-4 · embedding 随包前的 spike。
 *
 * 这一步验证的是「bge GGUF 就位 + 文件是合法 GGUF」，以及把接下来必须手工确认的
 * 运行时项（CLS 池化、双模型按需加载）说清楚。真正接进检索前，先用它把前置条件
 * 钉住，避免「打包才发现模型没下 / 文件是坏的」。
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EMBED_DIR = join(ROOT, 'resources', 'embeddings')

function main() {
  if (!existsSync(EMBED_DIR)) {
    console.log(`✗ 缺少目录 ${EMBED_DIR}`)
    console.log('  请先下载 bge-small-zh-v1.5 的 GGUF（Q4/Q5，约 50MB）放到该目录，')
    console.log('  来源：https://huggingface.co/ggml-org/bge-small-zh-v1.5-gguf')
    console.log('  （或任意合法 bge-small-zh GGUF 镜像；文件须以 .gguf 结尾）')
    process.exit(1)
  }

  const ggufs = readdirSync(EMBED_DIR).filter(f => f.endsWith('.gguf'))
  if (!ggufs.length) {
    console.log(`✗ ${EMBED_DIR} 下没有 .gguf`)
    process.exit(1)
  }

  const file = join(EMBED_DIR, ggufs[0])
  const head = readFileSync(file).subarray(0, 4)
  const magic = head.toString('ascii')
  if (magic !== 'GGUF') {
    console.log(`✗ ${ggufs[0]} 不是合法 GGUF（magic=${JSON.stringify(magic)}）`)
    process.exit(1)
  }

  console.log(`✓ embedding GGUF 就位且 magic 正确：${ggufs[0]}（${(readFileSync(file).length / 1024 / 1024).toFixed(1)} MB）`)
  console.log('')
  console.log('接下来需手工/运行时确认两项（未确认前不要把 embedding 接进检索）：')
  console.log('  1. CLS 池化：bge 用 [CLS] + 归一化，不是均值池化；node-llama-cpp 的 embedding')
  console.log('     后端需按 bge 的池化方式取向量，否则召回质量掉一档。')
  console.log('  2. 双模型按需加载：embedding 模型与千问 4B/8B 能否按需 load/unload，不长时间')
  console.log('     同时满负荷驻留内存。')
  console.log('')
  console.log('两项都通过后，再把 bge 向量接进 utils/ai/hybridMerge.js 的语义召回一侧。')
}

main()
