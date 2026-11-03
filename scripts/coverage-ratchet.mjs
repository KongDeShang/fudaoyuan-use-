#!/usr/bin/env node
/**
 * 覆盖率棘轮（骨架，T1-A3 完整接入 CI）。
 *
 * 读取 coverage/coverage-summary.json，与 tests/benchmarks/coverage.json 比较；
 * 任一指标下降超过 0.5 个百分点即失败。
 *
 * 用法：
 *   npm run test:coverage
 *   node scripts/coverage-ratchet.mjs
 *   node scripts/coverage-ratchet.mjs --update
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const summaryCandidates = [
  join(root, 'coverage', 'coverage-summary.json'),
  join(root, 'src', 'renderer', 'coverage', 'coverage-summary.json')
]
const summaryPath = summaryCandidates.find((p) => existsSync(p)) || summaryCandidates[0]
const baselinePath = join(root, 'tests', 'benchmarks', 'coverage.json')
const UPDATE = process.argv.includes('--update')
const METRICS = ['lines', 'statements', 'functions', 'branches']
const MAX_DROP = 0.5

if (!existsSync(summaryPath)) {
  console.log('[coverage-ratchet] 跳过：没有 coverage/coverage-summary.json（先跑 npm run test:coverage 并配置 json-summary）')
  process.exit(0)
}

const summary = JSON.parse(readFileSync(summaryPath, 'utf8'))
const total = summary.total || summary

// V-1（2026-11-03）：结构断言——报告必须覆盖主进程。
// 此前 vite root=src/renderer 之外的文件被 @vitest/coverage-v8 默认丢弃
//（relativePath:!allowExternal），92.67% 的旧基线实际只统计了渲染层 JS，
// 这个数字锁了整整一个版本没人发现。断言放在 --update 之前：口径坏了连新
// 基线都不许写，防止把盲区焊死进基线。
// preload 不在此断言内：它需要 Electron contextBridge，单测无法 import，
// 由 tests/static/preload.test.js 的沙箱测试守卫（白名单/不透传 ipcRenderer）。
const fileKeys = Object.keys(summary).filter((k) => k !== 'total')
const normKey = (k) => k.split(/[\\/]/).join('/')
const mainEntries = fileKeys.filter((k) => normKey(k).includes('/src/main/')).length
if (!mainEntries) {
  console.error('[coverage-ratchet] 覆盖率口径失效：报告中 src/main 文件数为 0（应 >0）。')
  console.error('[coverage-ratchet] 请检查 vite.config.mjs 的 coverage.allowExternal 与 include 是否仍覆盖 src/main；拒绝继续，防止把盲区写进基线。')
  process.exit(1)
}

const current = {}
for (const key of METRICS) {
  const v = total[key]
  current[key] = v && typeof v.pct === 'number' ? v.pct : 0
}

if (UPDATE) {
  mkdirSync(dirname(baselinePath), { recursive: true })
  const baseline = { updatedAt: new Date().toISOString(), metrics: current }
  writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n')
  console.log('[coverage-ratchet] 已写入基线：' + baselinePath)
  process.exit(0)
}

if (!existsSync(baselinePath)) {
  console.log('[coverage-ratchet] 跳过：没有基线 ' + baselinePath + '（先跑 --update）')
  process.exit(0)
}

const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')).metrics || {}
let failed = 0
for (const key of METRICS) {
  if (typeof baseline[key] !== 'number') continue
  const drop = baseline[key] - current[key]
  if (drop > MAX_DROP) {
    console.error('[coverage-ratchet] ' + key + ' 下降 ' + drop.toFixed(2) + ' 个百分点（' + baseline[key] + ' → ' + current[key] + '）')
    failed++
  }
}
if (failed) {
  console.error('[coverage-ratchet] 失败：' + failed + ' 项超出允许回落 ' + MAX_DROP + ' 个百分点')
  process.exit(1)
}
console.log('[coverage-ratchet] 通过：' + METRICS.map((k) => k + ' ' + current[k]).join(' / '))
