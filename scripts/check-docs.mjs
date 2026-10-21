#!/usr/bin/env node
/**
 * 文档一致性检查（骨架，T1-E4 完整实现）。
 *
 * 当前只检查：关键文档存在、CHANGELOG 最新版本与 package.json 一致。
 * T1-E4 再补：README 模块表、DESIGN 字体、根目录计划归档、相对链接。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const required = [
  'README.md',
  'CHANGELOG.md',
  'docs/README.md',
  'docs/adr/README.md',
  'docs/plans/README.md',
  'docs/plans/active/2026Q4-foundation-plan.md'
]

let failed = 0
for (const rel of required) {
  const p = join(root, rel)
  if (!existsSync(p)) {
    console.error('[check-docs] 缺少文件：' + rel)
    failed++
  }
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
if (!/^\d+\.\d+\.\d+$/.test(String(pkg.version))) {
  console.error('[check-docs] package.json version 不是语义化版本：' + pkg.version)
  failed++
}

const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8')
const versions = [...changelog.matchAll(/^## \[([^\]]+)\]/gm)]
  .map((m) => m[1])
  .filter((v) => v.toLowerCase() !== 'unreleased')
if (!versions.length) {
  console.error('[check-docs] CHANGELOG 没有已发布版本条目')
  failed++
} else if (versions[0] !== pkg.version) {
  console.error('[check-docs] CHANGELOG 最新版本 ' + versions[0] + ' 与 package.json ' + pkg.version + ' 不一致')
  failed++
}

const rootPlans = readdirSync(root).filter((f) => /PLAN/i.test(f) && f.endsWith('.md'))
if (rootPlans.length) {
  console.error('[check-docs] 根目录仍有 ' + rootPlans.length + ' 份执行计划；请迁入 docs/plans/archive/')
  failed++
}

console.log('[check-docs] 骨架检查完成' + (failed ? '：' + failed + ' 项失败' : '：通过'))
console.log('[check-docs] TODO T1-E4：README 模块表、DESIGN 字体、相对链接、根目录计划归档')
process.exitCode = failed ? 1 : 0
