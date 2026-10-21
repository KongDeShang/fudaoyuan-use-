#!/usr/bin/env node
/**
 * 静态守卫审计（T1-A2）。
 *
 * 扫描 tests 下所有 *.test.js，找出“读 src 源码做断言”的文件。
 * tests/static/legacy-allowlist.json 是存量豁免清单；预算只减不增。
 *
 * 用法：
 *   node scripts/static-guard-audit.mjs            # 检查
 *   node scripts/static-guard-audit.mjs --update   # 迁移后缩小清单
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scanTests } from '../tests/static/sourceReadPolicy.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const allowPath = join(root, 'tests', 'static', 'legacy-allowlist.json')
const update = process.argv.includes('--update')
const hits = scanTests(root)

if (update) {
  const payload = {
    note: '存量豁免清单（T1-A2）。只减不增；迁移/删除后跑 --update 缩小预算。',
    updatedAt: new Date().toISOString(),
    maxFiles: hits.length,
    files: hits
  }
  writeFileSync(allowPath, JSON.stringify(payload, null, 2) + '\n')
  console.log('[static-guard] 已写入 ' + allowPath + '，共 ' + hits.length + ' 个文件')
  process.exit(0)
}

if (!existsSync(allowPath)) {
  console.error('[static-guard] 缺少 ' + allowPath + '，先跑 --update 建立基线')
  process.exit(1)
}

const allow = JSON.parse(readFileSync(allowPath, 'utf8'))
const allowed = new Set(allow.files || [])
const unknown = hits.filter((f) => !allowed.has(f))
const stale = [...allowed].filter((f) => !hits.includes(f))

if (unknown.length) {
  console.error('[static-guard] 新增的源码读取测试（不允许增长）：')
  for (const f of unknown) console.error('  + ' + f)
}
if (stale.length) {
  console.error('[static-guard] 清单里已不再读源码的文件（请 --update 缩小）：')
  for (const f of stale) console.error('  - ' + f)
}
if (hits.length > Number(allow.maxFiles)) {
  console.error('[static-guard] 预算超限：' + hits.length + ' > ' + allow.maxFiles)
}
if (unknown.length || stale.length || hits.length > Number(allow.maxFiles)) process.exit(1)
console.log('[static-guard] 通过：' + hits.length + ' / 预算 ' + allow.maxFiles)
