#!/usr/bin/env node
/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
/**
 * tsconfig.strict 棘轮（P0-5）
 *
 * 背景：`tsc -p tsconfig.strict.json` 全量跑有 4194 个存量错误，
 * 直接当门禁必然通红；而"等哪天一口气修完"等于永远不修。
 *
 * 棘轮的做法：把**当前已经零错误的文件**锁进 scripts/strict-files.json——
 *   · 清单内的文件：strict 错误必须保持 0（不许回退）；
 *   · 清单外的文件：一旦也被修到零错误，必须 `--update` 入列（不许悄悄退回存量）；
 *   · 存量文件逐步修，清单只增不减地长 —— 与 `@ts-check` 逐文件 opt-in 同一范式。
 *
 * 用法：
 *   node scripts/strict-ratchet.mjs            # 校验（npm run typecheck:strict）
 *   node scripts/strict-ratchet.mjs --update   # 把当前零错误的受检文件并入清单
 * 全量报告（不挂门禁，只看存量）：npm run typecheck:strict:all
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const LIST_PATH = join(ROOT, 'scripts', 'strict-files.json')

/** 与 tsconfig.strict.json 的 include 保持一致（改了那边要同步这里） */
const SCAN_ROOTS = ['src/main', 'src/renderer/src', 'src/types']

const rel = (p) => relative(ROOT, p).split(/[\\/]/).join('/')

function walk(dir, out = []) {
  let names
  try { names = readdirSync(dir) } catch (_) { return out }
  for (const name of names) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

/** 受检文件 = include 下真正会被检查的那些：.d.ts 天然受检；.js 需要 @ts-check */
function checkedFiles() {
  const out = []
  for (const r of SCAN_ROOTS) {
    for (const f of walk(join(ROOT, r))) {
      if (f.endsWith('.d.ts')) { out.push(rel(f)); continue }
      if (f.endsWith('.ts')) { out.push(rel(f)); continue }
      if (!f.endsWith('.js')) continue
      if (readFileSync(f, 'utf8').slice(0, 2000).includes('@ts-check')) out.push(rel(f))
    }
  }
  return out.sort()
}

/**
 * 全量跑一遍 strict，返回 Map<相对路径, 错误数>（只含出错的）。
 * 用 node 直接执行本地 typescript 的 bin（不过 shell）：Windows 上 npx 需要
 * shell 包装，而 shell+args 会触发 DEP0190 弃用告警、也容易踩转义问题。
 */
const TSC_BIN = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc')

function strictErrorCounts() {
  if (!existsSync(TSC_BIN)) {
    console.error('✗ 找不到 node_modules/typescript（先 npm install）')
    process.exit(1)
  }
  const r = spawnSync(process.execPath, [TSC_BIN, '-p', 'tsconfig.strict.json', '--pretty', 'false'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  })
  const text = `${r.stdout || ''}\n${r.stderr || ''}`
  const counts = new Map()
  for (const line of text.split(/\r?\n/)) {
    const m = /^(.*?)\(\d+,\d+\): error TS\d+/.exec(line.trim())
    if (!m) continue
    const f = m[1].split(/[\\/]/).join('/')
    counts.set(f, (counts.get(f) || 0) + 1)
  }
  return counts
}

function readList() {
  try {
    const v = JSON.parse(readFileSync(LIST_PATH, 'utf8'))
    return Array.isArray(v) ? v : []
  } catch (_) { return [] }
}

const args = process.argv.slice(2)
const files = checkedFiles()
const errors = strictErrorCounts()
const clean = files.filter(f => !errors.has(f))
const dirtyCount = files.length - clean.length

if (args.includes('--update')) {
  const before = readList()
  // 收敛：清掉已不存在/已不在受检范围的旧条目，并入当前零错误文件
  const kept = before.filter(f => files.includes(f))
  const merged = [...new Set([...kept, ...clean])].sort()
  writeFileSync(LIST_PATH, JSON.stringify(merged, null, 2) + '\n')
  console.log(`棘轮清单已更新：${before.length} → ${merged.length}（新锁定 ${merged.length - kept.length}，清掉失效 ${before.length - kept.length}）`)
  console.log(`受检 ${files.length} 个：干净 ${clean.length} · 存量待修 ${dirtyCount}`)
  process.exit(0)
}

const listed = new Set(readList())
const regressions = [...listed].filter(f => errors.has(f))
const unlocked = clean.filter(f => !listed.has(f))
const missing = [...listed].filter(f => !files.includes(f))

console.log(`受检 ${files.length} 个：干净 ${clean.length} · 存量待修 ${dirtyCount}；棘轮清单 ${listed.size} 个`)

if (missing.length) {
  console.warn(`⚠️ 清单里 ${missing.length} 个文件已不在受检范围（改名/删除？）—— 跑 typecheck:strict:update 收敛`)
}

if (regressions.length) {
  console.error(`\n✗ 棘轮回退：清单内 ${regressions.length} 个文件出现 strict 错误（要求保持 0）`)
  for (const f of regressions.slice(0, 20)) console.error(`   · ${f}（${errors.get(f)} 个错误）`)
  process.exit(1)
}

if (unlocked.length) {
  console.error(`\n✗ 有 ${unlocked.length} 个文件已是零错误但不在棘轮清单里 —— 跑 npm run typecheck:strict:update 锁定：`)
  for (const f of unlocked.slice(0, 15)) console.error(`   · ${f}`)
  process.exit(1)
}

console.log('✓ strict 棘轮通过（清单内零错误、零错误文件已全部入列）')
