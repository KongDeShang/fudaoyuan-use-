#!/usr/bin/env node
/**
 * SFC（.vue）strict 棘轮（V-3）。
 *
 * 与 scripts/strict-ratchet.mjs 同一范式，但检查面是 vue-tsc + tsconfig.vue.json：
 *   · 清单 scripts/strict-vue-files.json 内的文件：strict 错误必须保持 0（不许回退）；
 *   · 清单外的文件：一旦被修到零错误，必须 --update 入列（不许悄悄退回存量）；
 *   · 清单只增不减。
 *
 * 背景：163 个 .vue（约 5.4 万行）自项目开始就**没有任何类型检查**——tsconfig.json
 * 的 include 只列 .js/.d.ts，vue-tsc 装了但无脚本调用（G-1 受阻于 typescript@7 与
 * vue-tsc 不兼容）。typescript 钉回 ~5.9 后，这里把组件纳入与 strict 棘轮同款门禁。
 *
 * 用法：
 *   node scripts/strict-vue-ratchet.mjs            # 校验（npm run typecheck:vue）
 *   node scripts/strict-vue-ratchet.mjs --update   # 把当前零错误的受检文件并入清单
 *   npm run typecheck:vue:all                      # 全量报告（不挂门禁，只看存量）
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const LIST_PATH = join(ROOT, 'scripts', 'strict-vue-files.json')

/** 与 tsconfig.vue.json 的 include 保持一致（改了那边要同步这里）。 */
const SCAN_ROOTS = ['src/renderer/src', 'src/types']

const rel = (p) => relative(ROOT, p).split(/[\\/]/).join('/')

function walk(dir, out = []) {
  let names
  try { names = readdirSync(dir) } catch (_) { return out }
  for (const name of names) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (name.endsWith('.vue')) out.push(rel(p))
  }
  return out.sort()
}

/**
 * 全量跑一遍 vue-tsc --strict，返回 Map<相对路径, 错误数>（只含出错的）。
 * 直接执行本地 vue-tsc bin（不过 shell），与 strict-ratchet 的 tsc 调用同理由。
 */
const VUE_TSC_BIN = join(ROOT, 'node_modules', 'vue-tsc', 'bin', 'vue-tsc.js')

function strictErrorCounts() {
  if (!existsSync(VUE_TSC_BIN)) {
    console.error('✗ 找不到 node_modules/vue-tsc（先 npm install）')
    process.exit(1)
  }
  const r = spawnSync(process.execPath, [VUE_TSC_BIN, '--noEmit', '-p', 'tsconfig.vue.json', '--strict', '--pretty', 'false'], {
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
const files = walk(join(ROOT, SCAN_ROOTS[0])).filter((f) => f.endsWith('.vue'))
const errors = strictErrorCounts()
const clean = files.filter((f) => !errors.has(f))
const dirtyCount = files.length - clean.length

if (args.includes('--update')) {
  const before = readList()
  const kept = before.filter((f) => files.includes(f))
  const merged = [...new Set([...kept, ...clean])].sort()
  writeFileSync(LIST_PATH, JSON.stringify(merged, null, 2) + '\n')
  console.log(`vue 棘轮清单已更新：${before.length} → ${merged.length}（新锁定 ${merged.length - kept.length}，清掉失效 ${before.length - kept.length}）`)
  console.log(`受检 ${files.length} 个 .vue：干净 ${clean.length} · 存量待修 ${dirtyCount}`)
  process.exit(0)
}

const listed = new Set(readList())
const regressions = [...listed].filter((f) => errors.has(f))
const unlocked = clean.filter((f) => !listed.has(f))
const missing = [...listed].filter((f) => !files.includes(f))

console.log(`受检 ${files.length} 个 .vue：干净 ${clean.length} · 存量待修 ${dirtyCount}；棘轮清单 ${listed.size} 个`)

if (missing.length) {
  console.warn(`⚠️ 清单里 ${missing.length} 个文件已不在受检范围（改名/删除？）—— 跑 typecheck:vue:update 收敛`)
}

if (regressions.length) {
  console.error(`\n✗ vue 棘轮回退：清单内 ${regressions.length} 个文件出现 strict 错误（要求保持 0）`)
  for (const f of regressions.slice(0, 20)) console.error(`   · ${f}（${errors.get(f)} 个错误）`)
  process.exit(1)
}

if (unlocked.length) {
  console.error(`\n✗ 有 ${unlocked.length} 个 .vue 已是零错误但不在棘轮清单里 —— 跑 npm run typecheck:vue:update 锁定：`)
  for (const f of unlocked.slice(0, 15)) console.error(`   · ${f}`)
  process.exit(1)
}

console.log('✓ vue strict 棘轮通过（清单内零错误、零错误文件已全部入列）')
