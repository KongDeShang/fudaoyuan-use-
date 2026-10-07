#!/usr/bin/env node
/**
 * 发布脚本（1.4）
 *
 *   npm run release            → 门禁 + 构建离线包 + 构建在线包 + 产物校验 + latest.yml + 说明
 *   npm run release -- --only offline   → 只构建离线包
 *   npm run release -- --only online    → 只构建在线包
 *   npm run release -- --notes-only     → 只按现有产物重出 RELEASE_NOTES.md（不跑门禁、不构建、不校验）
 *
 * 流程（每步失败即中止）：
 *   1. 质量门禁：eslint . + vitest run（全量）
 *   2. 构建：离线包（含模型，electron-builder.yml）与在线包（不含模型，electron-builder.online.yml）
 *   3. 产物校验：复用 scripts/verify-package.mjs
 *   4. 生成发布物：latest.yml（版本号/sha512/文件信息）+ RELEASE_NOTES.md
 *
 * `--notes-only` 是为一个具体的事故加的：`release-changes.js` 是在**进程启动时**
 * require 进来的，所以「构建跑完了才想起去改本次变更列表」时，改了也进不了这一版的
 * 说明（2026-10-07 实测：包已经是新的，RELEASE_NOTES.md 里少了两条）。以前只能整个
 * 再跑一遍十五分钟，或者手工编辑一份**由脚本生成**的文件（下次生成又被覆盖）。
 *
 * 更新源（electron-updater 的 publish）发布前最终定：
 *   GitHub Releases / OSS / 自建静态目录三选一，把 electron-builder.yml 与
 *   electron-builder.online.yml 里的 `publish` 段解注释并填入真实 URL 后，
 *   构建会自动生成 app-update.yml；latest.yml 始终由本脚本生成，二者配合即完成在线更新。
 */
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { changesFor, hasChanges } = require('./release-changes.js')

const root = path.resolve(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const VERSION = pkg.version

const argv = process.argv.slice(2)
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null
const notesOnly = argv.includes('--notes-only')

function run(cmd, args, opts = {}) {
  console.log(`\n> ${cmd} ${args.join(' ')}`)
  // Windows 下 npx / npm 是 .cmd 包装，必须 shell 执行才能找到；
  // 其它平台 shell:true 同样安全（spawnSync 会正确转义参数）。
  const r = spawnSync(cmd, args, { stdio: 'inherit', cwd: root, shell: process.platform === 'win32', ...opts })
  if (r.status !== 0) {
    console.error(`\n✗ ${cmd} 失败（exit ${r.status}）`)
    process.exit(r.status || 1)
  }
}

function sha512Base64(file) {
  return crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64')
}

function latestYmlFor(files, dir) {
  const main = files.find(f => f.endsWith('-setup.exe')) || files[0]
  const stat = fs.statSync(path.join(dir, main))
  const size = stat.size
  const sha = sha512Base64(path.join(dir, main))
  return [
    'version: ' + VERSION,
    'files:',
    `  - url: ${main}`,
    `    sha512: ${sha}`,
    `    size: ${size}`,
    'path: ' + main,
    'sha512: ' + sha,
    'releaseDate: ' + new Date().toISOString()
  ].join('\n') + '\n'
}

// ── 1. 质量门禁 ─────────────────────────────────────────────
if (notesOnly) {
  console.log('══ 只重出发布说明（--notes-only）：跳过门禁、构建与产物校验 ══')
} else {
  console.log('══ 1/5 质量门禁（eslint + 全量单测）══')
  run('npx', ['eslint', '.'])
  run('npx', ['vitest', 'run'])

  // ── 2. 构建 ─────────────────────────────────────────────
  console.log('══ 2/5 构建安装包 ══')
  if (only !== 'online') {
    console.log('── 离线包（含内置模型）──')
    run('npm', ['run', 'electron:build:win'])
  }
  if (only !== 'offline') {
    console.log('── 在线包（不含模型，体积小）──')
    run('npm', ['run', 'electron:build:online:win'])
  }

  // ── 3. 产物校验 ─────────────────────────────────────────────
  console.log('══ 3/5 产物校验 ══')
  if (only !== 'online') run('npm', ['run', 'verify:package', '--', 'release', '--models'])
  if (only !== 'offline') run('npm', ['run', 'verify:package', '--', 'release-online', '--no-models'])
}

// ── 4. latest.yml + 校验和 ─────────────────────────────
console.log(notesOnly ? '══ 按现有产物重出 RELEASE_NOTES.md ══' : '══ 4/5 生成 latest.yml / SHA256 / RELEASE_NOTES ══')
const releases = {}
if (only !== 'online') {
  const dir = path.join(root, 'release')
  const exe = fs.readdirSync(dir).filter(f => f.endsWith('.exe') && !f.includes('uninstaller'))
  if (exe.length) {
    // --notes-only 只读这些目录：latest.yml 里的 releaseDate/sha512 是跟着**产物**走的，
    // 重出说明不该顺手把它们的时间戳改掉（那份文件对应的是已经构建好的包）。
    if (!notesOnly) {
      fs.writeFileSync(path.join(dir, 'latest.yml'), latestYmlFor(exe, dir))
      fs.writeFileSync(path.join(dir, 'SHA256SUMS.txt'), exe.map(f =>
        `${crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex')}  ${f}`).join('\n') + '\n')
      console.log('release/latest.yml 与 SHA256SUMS.txt 已生成')
    }
    releases.offline = { exe, version: VERSION }
  }
}
if (only !== 'offline') {
  const dir = path.join(root, 'release-online')
  const exe = fs.readdirSync(dir).filter(f => f.endsWith('.exe') && !f.includes('uninstaller'))
  if (exe.length) {
    if (!notesOnly) {
      fs.writeFileSync(path.join(dir, 'latest.yml'), latestYmlFor(exe, dir))
      fs.writeFileSync(path.join(dir, 'SHA256SUMS.txt'), exe.map(f =>
        `${crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex')}  ${f}`).join('\n') + '\n')
      console.log('release-online/latest.yml 与 SHA256SUMS.txt 已生成')
    }
    releases.online = { exe, version: VERSION }
  }
}

// 「本次变更」按版本号从 scripts/release-changes.js 取 —— 写死的列表会随着
// 版本号升上去而悄悄过期（2026-10-06 实测：包已是 2.0.0，说明里还是 1.1–1.4 的功能）。
if (!hasChanges(VERSION)) {
  console.warn(`⚠️ scripts/release-changes.js 里没有 ${VERSION} 的「本次变更」——` +
    '发布说明会写成"待填写"，别就这么发出去。')
}
/**
 * 「构建时间」说的是**这些包是什么时候构建出来的**，不是这份说明什么时候生成。
 *
 * 正常发布时两者本来就隔几分钟，写当前时间够用；`--notes-only` 时两者可以差很远
 * —— 重出一次说明就把它改成现在，等于把一份半小时前构建的包说成刚出炉的
 * （2026-10-07 实测：包是 23:12 的，说明改成 23:23）。所以这一档沿用已有的那
 * 一行；读不到就退回产物本身的 mtime，那是这个时间唯一真实的来源。
 */
function buildTimeLabel () {
  const notesPath = path.join(root, 'RELEASE_NOTES.md')
  if (notesOnly) {
    try {
      const prev = fs.readFileSync(notesPath, 'utf8').match(/^- 构建时间：(.*)$/m)
      if (prev && prev[1].trim()) return prev[1].trim()
    } catch (_) { /* 还没有说明文件，退回产物时间 */ }
    const stamps = Object.keys(releases).flatMap(k =>
      releases[k].exe.map(f => fs.statSync(path.join(root, k === 'offline' ? 'release' : 'release-online', f)).mtimeMs))
    if (stamps.length) return new Date(Math.max(...stamps)).toLocaleString('zh-CN')
  }
  return new Date().toLocaleString('zh-CN')
}

const notes = [
  `# 教育工作台 v${VERSION} 发布说明`,
  '',
  `- 版本：${VERSION}`,
  `- 构建时间：${buildTimeLabel()}`,
  '',
  '## 安装包',
  ...Object.entries(releases).map(([k, v]) =>
    `- ${k === 'offline' ? '离线包（含内置 0.5B 模型）' : '在线包（不含模型，体积小）'}：${v.exe.join(', ')}`),
  '',
  '## 本次变更',
  ...changesFor(VERSION).map((line) => `- ${line}`),
  '',
  '## 更新源',
  'latest.yml 已生成。将对应目录整体上传到更新服务器（GitHub Releases / OSS / 自建静态目录），',
  '并同步在 electron-builder*.yml 的 publish 段填入真实地址（发布前完成）。'
].join('\n')
fs.writeFileSync(path.join(root, 'RELEASE_NOTES.md'), notes + '\n')
console.log('RELEASE_NOTES.md 已生成')

console.log(notesOnly ? '══ 完成（只重出了发布说明）══' : '══ 5/5 完成 ══')
console.log('发布物：')
if (releases.offline) console.log(`  - release/（离线包${notesOnly ? '' : ' + latest.yml + SHA256SUMS.txt'}）`)
if (releases.online) console.log(`  - release-online/（在线包${notesOnly ? '' : ' + latest.yml + SHA256SUMS.txt'}）`)
console.log('  - RELEASE_NOTES.md')
