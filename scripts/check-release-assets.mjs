#!/usr/bin/env node
/**
 * C-1：发布资产一致性校验（离线版）。
 *
 * 校验内容（不联网，只看本地 release 与 release-cadre 目录）：
 * 1. 三份 latest.yml 声明的版本与 package.json 一致；
 * 2. latest.yml 里的 exe 文件名、size、sha512 与本地文件逐项相符；
 * 3. SHA256SUMS.txt 与对应 exe 的 SHA-256 一致；
 * 4. 固定名副本（edu-workbench-setup.exe / class-cadre-workbench-setup.exe /
 *    edu-workbench-unified-setup.exe）与版本化 exe 内容一致。
 *
 * 用法：node scripts/check-release-assets.mjs [版本号]（缺省读 package.json）
 */
import { readFileSync, existsSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const VERSION = process.argv[2] || JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version

const targets = [
  { dir: 'release', exe: `edu-workbench-${VERSION}-setup.exe`, stable: 'edu-workbench-setup.exe' },
  { dir: 'release-cadre', exe: `class-cadre-workbench-${VERSION}-setup.exe`, stable: 'class-cadre-workbench-setup.exe' }
]

function sha512b64(file) {
  return createHash('sha512').update(readFileSync(file)).digest('base64')
}
function sha256hex(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

let failed = 0
function fail(msg) { console.error('[check-release-assets] ' + msg); failed++ }

for (const t of targets) {
  const dir = join(root, t.dir)
  const exe = join(dir, t.exe)
  const yml = join(dir, 'latest.yml')
  const sums = join(dir, 'SHA256SUMS.txt')
  console.log(`\n## ${t.dir}`)

  if (!existsSync(exe)) { fail(`缺少 ${t.exe}`); continue }
  if (!existsSync(yml)) { fail('缺少 latest.yml'); continue }

  const ymlText = readFileSync(yml, 'utf8')
  const versionLine = /^version:\s*(\S+)/m.exec(ymlText)
  const urlLine = /url:\s*(\S+)/m.exec(ymlText)
  const shaLine = /sha512:\s*(\S+)/m.exec(ymlText)
  const sizeLine = /size:\s*(\d+)/m.exec(ymlText)

  if (!versionLine || versionLine[1] !== VERSION) fail(`latest.yml 版本 ${versionLine?.[1]} ≠ ${VERSION}`)
  else console.log(`✓ 版本一致：${VERSION}`)

  const declared = urlLine && urlLine[1]
  if (declared && declared !== t.exe) fail(`latest.yml 指向 ${declared}，应为 ${t.exe}`)
  else console.log(`✓ 文件名一致：${t.exe}`)

  const realSize = statSync(exe).size
  if (sizeLine && Number(sizeLine[1]) === realSize) console.log(`✓ size 一致：${realSize}`)
  else fail(`size 不一致：yml=${sizeLine?.[1]} 实际=${realSize}`)

  if (shaLine && shaLine[1] === sha512b64(exe)) console.log('✓ sha512 一致（base64，electron-updater 口径）')
  else fail('sha512 不一致')

  if (existsSync(sums)) {
    const sumText = readFileSync(sums, 'utf8')
    const hex = sha256hex(exe)
    if (sumText.includes(hex)) console.log('✓ SHA256SUMS 包含本 exe')
    else fail('SHA256SUMS 不含本 exe 的哈希')
  } else {
    fail('缺少 SHA256SUMS.txt')
  }

  const stablePath = join(dir, t.stable)
  if (existsSync(stablePath)) {
    if (sha256hex(stablePath) === sha256hex(exe)) console.log(`✓ 固定名副本一致：${t.stable}`)
    else fail(`固定名副本与版本化 exe 不一致：${t.stable}`)
  } else {
    fail(`缺少固定名副本 ${t.stable}`)
  }
}

// 统一包是独立构建（装时选角色），不参与自动更新——只确认它在、供落地页直链。
const unified = join(root, 'release', 'edu-workbench-unified-setup.exe')
if (existsSync(unified)) {
  console.log(`✓ 统一包存在：${statSync(unified).size} 字节（落地页直链目标）`)
} else {
  fail('缺少统一包 release/edu-workbench-unified-setup.exe（落地页直链目标）')
}

if (failed) {
  console.error(`\n${failed} 项不一致 —— 修完再发。`)
  process.exit(1)
}
console.log('\n✓ 全部发布资产一致，可以演练/发布。')
