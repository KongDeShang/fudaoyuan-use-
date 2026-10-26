#!/usr/bin/env node
/**
 * 文档一致性检查（T1-E4）。
 *
 * 检查：
 * 1. 关键文档存在；
 * 2. package.json / CHANGELOG / RELEASE_NOTES 版本一致；
 * 3. README 的 module-count / domain-count 与实际域注册一致；
 * 4. DESIGN.md 的 font-sans / font-display 与 tokens.css 一致；
 * 5. 根目录不再出现执行计划；
 * 6. README 与 docs 下的相对 Markdown 链接存在（归档计划除外）。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let failed = 0

function fail(message) {
  console.error('[check-docs] ' + message)
  failed++
}

function read(rel) {
  return readFileSync(join(root, rel), 'utf8')
}

const required = [
  'README.md',
  'CHANGELOG.md',
  'RELEASE_NOTES.md',
  'DESIGN.md',
  'docs/README.md',
  'docs/adr/README.md',
  'docs/plans/README.md',
  'docs/plans/active/2026Q4-remaining-tasks-plan.md'
]
for (const rel of required) {
  if (!existsSync(join(root, rel))) fail('缺少文件：' + rel)
}

const pkg = JSON.parse(read('package.json'))
if (!/^\d+\.\d+\.\d+$/.test(String(pkg.version))) fail('package.json version 不是语义化版本：' + pkg.version)

const changelog = read('CHANGELOG.md')
const versions = [...changelog.matchAll(/^## \[([^\]]+)\]/gm)]
  .map((m) => m[1])
  .filter((v) => v.toLowerCase() !== 'unreleased')
if (!versions.length) fail('CHANGELOG 没有已发布版本条目')
else if (versions[0] !== pkg.version) fail('CHANGELOG 最新版本 ' + versions[0] + ' 与 package.json ' + pkg.version + ' 不一致')

const releaseNotes = read('RELEASE_NOTES.md')
const notesVersion = (releaseNotes.match(/v(\d+\.\d+\.\d+)/) || [])[1]
if (notesVersion && notesVersion !== pkg.version) fail('RELEASE_NOTES 版本 ' + notesVersion + ' 与 package.json ' + pkg.version + ' 不一致')

// 模块数：从共享域注册清单 + 各 domain.js 的 hidden 推导。
// 辅导员端和班委端分开构建，但域注册只保留这一份。
const domainRegistrySource = read('src/renderer/src/registerDomains.js')
const domainIds = [...domainRegistrySource.matchAll(/import '\.\/domains\/([^']+)\/domain'/g)].map((m) => m[1])
if (!domainIds.length) fail('registerDomains.js 没有解析到域注册 import')
let hidden = 0
for (const id of domainIds) {
  const rel = 'src/renderer/src/domains/' + id + '/domain.js'
  if (!existsSync(join(root, rel))) {
    fail('域目录存在但 domain.js 缺失：' + rel)
    continue
  }
  if (/hidden:\s*true/.test(read(rel))) hidden++
}
const visible = domainIds.length - hidden
const readme = read('README.md')
const moduleMarker = Number((readme.match(/<!--\s*module-count:\s*(\d+)\s*-->/) || [])[1])
const domainMarker = Number((readme.match(/<!--\s*domain-count:\s*(\d+)\s*-->/) || [])[1])
if (!Number.isInteger(moduleMarker) || !Number.isInteger(domainMarker)) {
  fail('README 缺少 module-count / domain-count 标记')
} else {
  if (moduleMarker !== visible) fail('README module-count=' + moduleMarker + '，实际可见域=' + visible)
  if (domainMarker !== domainIds.length) fail('README domain-count=' + domainMarker + '，实际域=' + domainIds.length)
}

// 字体：DESIGN.md 与 tokens.css 归一化后比较
function normalizeFont(value) {
  return String(value || '')
    .replace(/["']/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}
const design = read('DESIGN.md')
const tokens = read('src/renderer/src/styles/tokens.css')
const designSans = (design.match(/^\s*font-sans:\s*"([^"]+)"/m) || [])[1]
const designDisplay = (design.match(/^\s*font-display:\s*"([^"]+)"/m) || [])[1]
const tokenSans = (tokens.match(/--font-sans:\s*([^;]+);/) || [])[1]
const tokenDisplay = (tokens.match(/--font-display:\s*([^;]+);/) || [])[1]
if (!designSans || normalizeFont(designSans) !== normalizeFont(tokenSans)) {
  fail('DESIGN.md font-sans 与 tokens.css --font-sans 不一致')
}
if (!designDisplay || normalizeFont(designDisplay) !== normalizeFont(tokenDisplay)) {
  fail('DESIGN.md font-display 与 tokens.css --font-display 不一致')
}

// 根目录计划
const rootPlans = readdirSync(root).filter((f) => /PLAN/i.test(f) && f.endsWith('.md'))
if (rootPlans.length) fail('根目录仍有 ' + rootPlans.length + ' 份执行计划；请迁入 docs/plans/archive/')

// 相对链接（只查长期文档；归档计划的历史链接不追）
function walkMarkdown(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) {
      if (name === 'archive' || name === 'node_modules') continue
      out.push(...walkMarkdown(p))
    } else if (name.endsWith('.md')) out.push(p)
  }
  return out
}
const mdFiles = [join(root, 'README.md'), ...walkMarkdown(join(root, 'docs'))]
for (const file of mdFiles) {
  const text = readFileSync(file, 'utf8')
  const base = dirname(file)
  for (const m of text.matchAll(/\]\(([^)]+)\)/g)) {
    const target = m[1].trim()
    if (!target || /^(https?:|mailto:|#)/.test(target)) continue
    const clean = target.split('#')[0].trim()
    if (!clean) continue
    if (!existsSync(join(base, clean))) {
      fail(relative(root, file) + ' 链接不存在：' + target)
    }
  }
}

console.log('[check-docs] ' + (failed ? failed + ' 项失败' : '全部通过') + '（域 ' + domainIds.length + ' / 可见 ' + visible + '）')
process.exitCode = failed ? 1 : 0
