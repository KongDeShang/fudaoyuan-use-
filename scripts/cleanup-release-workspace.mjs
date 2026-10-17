#!/usr/bin/env node
/**
 * 清理发布工作区的保守脚本。
 *
 * 默认只预演，不删除任何文件。真正清理必须显式传 `--apply`：
 *   node scripts/cleanup-release-workspace.mjs
 *   node scripts/cleanup-release-workspace.mjs --apply
 *
 * 清理范围只覆盖可以重建或已经过期的发布产物：
 *   - release/ 里低于 latest.yml 版本的安装包与 blockmap
 *   - release/old-versions/
 *   - release-rebuild/
 *   - 根目录 release-v*.log / smoke-v*.log
 *   - release/build-*.log
 *
 * 最新版本的 versioned setup、blockmap、latest.yml、SHA256SUMS.txt 和
 * edu-workbench-setup.exe 永远不会被本脚本列入清理清单。
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const RELEASE_CLEANUP_KEEP_NAMES = new Set([
  'latest.yml',
  'SHA256SUMS.txt',
  'edu-workbench-setup.exe'
])

const VERSIONED_SETUP = /^edu-workbench-(\d+\.\d+\.\d+)-setup\.exe(?:\.blockmap)?$/i
const ROOT_LOG = /^(release|smoke)-v\d+\.\d+\.\d+\.log$/i

export function parseVersionFromName(name) {
  const m = VERSIONED_SETUP.exec(String(name || ''))
  return m ? m[1] : ''
}

export function compareVersions(a, b) {
  const pa = String(a || '').split('.').map(n => Number(n) || 0)
  const pb = String(b || '').split('.').map(n => Number(n) || 0)
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0)
  }
  return 0
}

function readLatestVersion(releasePath) {
  const latest = join(releasePath, 'latest.yml')
  if (!existsSync(latest)) return ''
  const text = readFileSync(latest, 'utf8')
  const m = /^version:\s*([0-9]+\.[0-9]+\.[0-9]+)\s*$/m.exec(text)
  return m ? m[1] : ''
}

function newestVersionInRelease(releasePath) {
  if (!existsSync(releasePath)) return ''
  const versions = readdirSync(releasePath)
    .map(parseVersionFromName)
    .filter(Boolean)
  return versions.sort(compareVersions).at(-1) || ''
}

function sizeOf(path) {
  const st = statSync(path)
  if (!st.isDirectory()) return st.size
  let total = 0
  for (const name of readdirSync(path)) total += sizeOf(join(path, name))
  return total
}

function rel(root, path) {
  return relative(root, path).split(sep).join('/')
}

function safeInside(root, target) {
  const r = resolve(root)
  const t = resolve(target)
  return t === r || t.startsWith(r + sep)
}

function addItem(items, root, path, reason) {
  if (!existsSync(path)) return
  if (!safeInside(root, path)) throw new Error(`清理目标越界：${path}`)
  items.push({
    path,
    relativePath: rel(root, path),
    reason,
    bytes: sizeOf(path)
  })
}

export function createReleaseCleanupPlan({
  root = resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  releaseDir = 'release',
  rebuildDir = 'release-rebuild',
  latestVersion
} = {}) {
  const base = resolve(root)
  const releasePath = resolve(base, releaseDir)
  const rebuildPath = resolve(base, rebuildDir)
  const version = latestVersion || readLatestVersion(releasePath) || newestVersionInRelease(releasePath)
  const items = []
  const kept = []

  if (existsSync(releasePath)) {
    for (const name of readdirSync(releasePath)) {
      const full = join(releasePath, name)
      const st = statSync(full)
      if (st.isDirectory()) {
        if (name === 'old-versions') addItem(items, base, full, '旧版本安装包归档目录')
        else kept.push(rel(base, full))
        continue
      }
      const fileVersion = parseVersionFromName(name)
      if (fileVersion) {
        if (fileVersion === version) kept.push(rel(base, full))
        else addItem(items, base, full, `旧版本安装包产物（${fileVersion} < ${version || 'latest'}）`)
        continue
      }
      if (/^build-.*\.log$/i.test(name)) {
        addItem(items, base, full, '发布目录构建日志')
      } else {
        kept.push(rel(base, full))
      }
    }
  }

  if (existsSync(rebuildPath)) addItem(items, base, rebuildPath, '临时重打包输出目录')

  for (const name of existsSync(base) ? readdirSync(base) : []) {
    if (ROOT_LOG.test(name)) addItem(items, base, join(base, name), '根目录发布日志')
  }

  const latestSetup = version ? `release/edu-workbench-${version}-setup.exe` : ''
  const latestBlockmap = version ? `release/edu-workbench-${version}-setup.exe.blockmap` : ''
  for (const mustKeep of [latestSetup, latestBlockmap, 'release/latest.yml', 'release/SHA256SUMS.txt', 'release/edu-workbench-setup.exe']) {
    if (mustKeep && existsSync(join(base, mustKeep.replace(/\//g, sep))) && !kept.includes(mustKeep)) kept.push(mustKeep)
  }

  const cleanSet = new Set(items.map(i => i.relativePath))
  for (const name of RELEASE_CLEANUP_KEEP_NAMES) {
    const p = `release/${name}`
    if (cleanSet.has(p)) throw new Error(`保留文件被列入清理：${p}`)
  }
  if (latestBlockmap && cleanSet.has(latestBlockmap)) throw new Error(`最新版 blockmap 被列入清理：${latestBlockmap}`)

  return {
    root: base,
    latestVersion: version,
    items,
    kept: [...new Set(kept)].sort(),
    totalBytes: items.reduce((sum, item) => sum + item.bytes, 0)
  }
}

export function applyReleaseCleanupPlan(plan) {
  const root = resolve(plan.root)
  const items = [...(plan.items || [])].sort((a, b) => b.path.length - a.path.length)
  for (const item of items) {
    if (!safeInside(root, item.path)) throw new Error(`清理目标越界：${item.path}`)
    rmSync(item.path, { recursive: true, force: true })
  }
  return items.length
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${n} B`
}

function printPlan(plan, { apply }) {
  console.log(`发布工作区清理${apply ? '' : '（预演）'}`)
  console.log(`最新版本：${plan.latestVersion || '未识别'}`)
  console.log(`可清理：${plan.items.length} 项，约 ${formatBytes(plan.totalBytes)}`)
  if (!plan.items.length) {
    console.log('没有需要清理的发布产物。')
    return
  }
  for (const item of plan.items) {
    console.log(`- ${item.relativePath}  ${formatBytes(item.bytes)}  ${item.reason}`)
  }
  if (!apply) console.log('\n未执行删除。确认无误后加 --apply。')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const apply = args.includes('--apply')
  const json = args.includes('--json')
  const rootArg = args.find(a => a.startsWith('--root='))
  const root = rootArg ? rootArg.slice('--root='.length) : undefined
  const plan = createReleaseCleanupPlan({ root })
  if (json) console.log(JSON.stringify(plan, null, 2))
  else printPlan(plan, { apply })
  if (apply) {
    const removed = applyReleaseCleanupPlan(plan)
    if (!json) console.log(`\n已清理 ${removed} 项。`)
  }
}
