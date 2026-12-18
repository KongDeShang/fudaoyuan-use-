#!/usr/bin/env node
/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 版本回滚（本地资产层，S1-3 / P1-6）。
 *
 * 发布前/后如果发现某版本有阻断问题，需要把「自动更新通道」指回上一稳定版。
 *
 * 本脚本**只做本地文件操作**，绝不触碰远端仓库、GitHub Release、标签或 CI：
 *   · 扫描指定 release 目录（release / release-cadre / release-unified）里
 *     的版本化安装包（`<名称>-<版本>-setup.exe`）；
 *   · 把 latest.yml 重写为指向「目录里版本次新的那一份」；
 *   · 保留当前 latest.yml 到 latest.yml.pre-rollback 作为留痕。
 *
 * 核心边界：真正的回滚 = 先下架问题版本（GitHub 侧操作，需人工） + 本地 latest.yml
 * 指回旧版。本脚本只承担「生成回退后的 latest.yml 并给出核对清单」这一部分。
 * 因为 electron-updater 的 latest.yml 必须与 .blockmap 同时上线，本地生成前会
 * 校验目标安装包对应的 .blockmap 是否存在，缺失则中止。
 *
 * 用法：
 *   node scripts/rollback-release.mjs [release|release-cadre|release-unified] [--dry-run]
 */

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const dryRun = argv.includes('--dry-run')
// --dir 允许指定绝对/相对路径覆盖默认目录，便于测试与打包机自定义落点。
const dirOverrideIdx = argv.indexOf('--dir')
const dirOverride = dirOverrideIdx >= 0 ? argv[dirOverrideIdx + 1] : null
const dirName = dirOverride || argv.find(a => !a.startsWith('--') && a !== '--dir') || 'release'
const outDir = path.isAbsolute(dirName) ? dirName : path.join(root, dirName)

const VERSION_RE = /-(\d+\.\d+\.\d+)-setup\.exe$/
const UNINSTALLER_RE = /uninstaller/i

function fail(msg) {
  console.error(`✗ ${msg}`)
  process.exit(1)
}

function sha512Base64(file) {
  return crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64')
}

function listVersionedExes(dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir)
    .filter(f => f.endsWith('.exe') && !UNINSTALLER_RE.test(f))
    .map(f => {
      const m = f.match(VERSION_RE)
      return { file: f, version: m ? m[1] : null }
    })
    .filter(item => item.version)
    .sort((a, b) => compareVersion(b.version, a.version)) // 新在前
}

function compareVersion(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i]
  }
  return 0
}

function readLatestVersion(dir) {
  const yml = path.join(dir, 'latest.yml')
  if (!fs.existsSync(yml)) return null
  const text = fs.readFileSync(yml, 'utf8')
  const m = text.match(/^version:\s*(.+)$/m)
  return m ? m[1].trim() : null
}

function blockmapOf(exe) {
  return exe + '.blockmap'
}

function buildLatestYmlFor(exe, dir) {
  const stat = fs.statSync(path.join(dir, exe))
  const sha = sha512Base64(path.join(dir, exe))
  return [
    'version: ' + (exe.match(VERSION_RE)[1]),
    'files:',
    `  - url: ${exe}`,
    `    sha512: ${sha}`,
    `    size: ${stat.size}`,
    'path: ' + exe,
    'sha512: ' + sha,
    'releaseDate: ' + new Date().toISOString()
  ].join('\n') + '\n'
}

function main() {
  if (!fs.existsSync(outDir)) {
    if (dryRun) {
      console.log(`[dry-run] 目录不存在：${outDir}（无产物，本地无法回滚；请先在打包机构建旧版再看）`)
      return 0
    }
    fail(`目录不存在：${outDir}（无产物可回滚）`)
  }

  const exes = listVersionedExes(outDir)
  const current = readLatestVersion(outDir)

  console.log(`目录：${outDir}`)
  console.log(`当前 latest.yml 指向：${current || '（无）'}`)
  console.log(`目录内版本化安装包：${exes.length ? exes.map(e => e.version).join('、') : '（无）'}`)

  if (exes.length < 2) {
    console.log('\n本地只有一份版本化安装包，无法在本地完成回退。')
    console.log('回退需要：')
    console.log('  1. 从 GitHub Release 下载上一稳定版本的安装包与 .blockmap 到本目录；')
    console.log('  2. 重跑本脚本，让它把 latest.yml 指回旧版。')
    console.log('也可直接按 docs/runbooks/6.x-rollback-runbook.md 做手工回退。')
    return dryRun ? 0 : 1
  }

  // exes 已按版本新→旧排序，exes[1] 即「次新版本」= 回退目标。
  const target = exes[1]
  const currentExe = current ? exes.find(e => e.version === current) : null

  if (!currentExe) {
    fail('latest.yml 指向的版本不在本地安装包清单里，无法确定回退目标，请先核对产物')
  }

  const targetBlock = path.join(outDir, blockmapOf(target.file))
  if (!fs.existsSync(targetBlock)) {
    const msg = `回退目标 ${target.file} 缺少 .blockmap（差分更新必需），无法安全回退`
    if (dryRun) {
      console.log(`\n[dry-run] ${msg}`)
      return 1
    }
    fail(msg)
  }

  const ymlText = buildLatestYmlFor(target.file, outDir)
  const ymlPath = path.join(outDir, 'latest.yml')

  console.log(`\n回退目标：${target.file}（从 ${current} 回退到 ${target.version}）`)

  if (dryRun) {
    console.log('[dry-run] 将改写 latest.yml 为：')
    console.log(ymlText.split('\n').map(l => '  ' + l).join('\n'))
    console.log(`[dry-run] 会保留旧 latest.yml 到 latest.yml.pre-rollback`)
    console.log('[dry-run] 未做任何改动')
    return 0
  }

  // 留痕当前 latest.yml
  if (fs.existsSync(ymlPath)) {
    fs.copyFileSync(ymlPath, ymlPath + '.pre-rollback')
  }
  fs.writeFileSync(ymlPath, ymlText)
  console.log(`\n✓ latest.yml 已指回 ${target.file}`)
  console.log(`✓ 旧 latest.yml 保留在 latest.yml.pre-rollback`)
  console.log('\n⚠️ 本地 latest.yml 已回退，但**远端未动**：')
  console.log('  仍需人工（或由维护者）在 GitHub 侧下架问题版本、上传回退后的 latest.yml 与 .blockmap。')
  return 0
}

process.exit(main())
