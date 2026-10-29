/**
 * Windows 安装包构建器。
 *
 * electron-builder 生成卸载器时，会先在输出目录运行一个临时安装器。项目放在部分
 * D: 盘工作区时，Windows 会拒绝这个临时安装器执行（退出码 2），而同一文件从系统
 * 临时目录运行正常。这里把“生成应用目录”和“生成 NSIS 安装包”拆成两步：
 *
 *   1. 在系统临时目录一次完成 win-unpacked、NSIS 安装包和更新元数据；
 *   2. 校验这一批产物来自同一次构建；
 *   3. 把 win-unpacked、安装包、blockmap 和 latest.yml 回填到产品发布目录。
 *
 * 最终产物位置不变，两个产品仍分别使用自己的配置、身份和更新源。
 */
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const editionName = String(process.argv[2] || 'counselor').trim()

const products = {
  counselor: {
    config: 'electron-builder.yml',
    output: 'release'
  },
  cadre: {
    config: 'electron-builder.cadre.yml',
    output: 'release-cadre'
  },
  unified: {
    config: 'electron-builder.unified.yml',
    output: 'release-unified'
  }
}

/**
 * ADR-010 统一包：先出班委端渲染产物到 dist-cadre，再出辅导员端到 dist，
 * 然后只跑一次 counselor 配置的 electron-builder —— 一个安装包同时携带双端入口，
 * 安装向导选角色、主进程按 edition.json 决定加载哪份。
 */
const isUnified = editionName === 'unified'
if (isUnified) {
  const runVite = (edition) => {
    const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
    const r = spawnSync(process.execPath, [viteBin, 'build'], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, EDU_APP_EDITION: edition }
    })
    if (r.status !== 0) process.exit(r.status == null ? 1 : r.status)
  }
  console.log('\n## 构建班委端渲染产物（dist-cadre）')
  runVite('cadre')
  const cadreDist = path.join(root, 'dist-cadre')
  if (fs.existsSync(cadreDist)) fs.rmSync(cadreDist, { recursive: true, force: true })
  fs.renameSync(path.join(root, 'dist'), cadreDist)
  console.log('\n## 构建辅导员端渲染产物（dist）')
  runVite('counselor')
}

// 单独打班委更新包时（electron:build:cadre 先跑过 npm run build:cadre），
// 渲染产物按 vite 配置落在 dist/（入口 cadre.html）；而 electron-builder.cadre.yml
// 收集的是 dist-cadre/。这里把新产物镜像过去，避免打包时带上盘上残留的旧 dist-cadre
// —— 2026-10-29 v5.0.0 班委更新包正是因此带了旧渲染产物（运行时加载旧 UI）。
// 用「复制」而不是「改名」：verify-package 的 mtime/逐字节比对读的是 dist/，
// 把 dist 移走会让它 ENOENT（5.1.0 发布实测）。
if (editionName === 'cadre') {
  const dist = path.join(root, 'dist')
  const cadreDist = path.join(root, 'dist-cadre')
  if (fs.existsSync(path.join(dist, 'cadre.html'))) {
    if (fs.existsSync(cadreDist)) fs.rmSync(cadreDist, { recursive: true, force: true })
    fs.cpSync(dist, cadreDist, { recursive: true })
    console.log('\n## 班委端渲染产物已镜像到 dist-cadre')
  } else {
    console.log('\n## 未发现 dist/cadre.html，沿用现有 dist-cadre（请先 npm run build:cadre）')
  }
}

const product = isUnified ? products.unified : products[editionName]
if (!product) {
  console.error(`未知产品 edition：${editionName}`)
  process.exit(2)
}

const builderCli = require.resolve('electron-builder/cli.js')
const outputDir = path.join(root, product.output)

function runBuilder(args, label) {
  console.log(`\n## ${label}`)
  const result = spawnSync(process.execPath, [builderCli, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: process.env
  })
  if (result.error) {
    console.error(result.error.message)
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status || 1)
}

// B5-2：构建前烘焙当前提交号到 resources/git-head.json（随 extraResources 进包）。
// 失败不中止 —— 拿不到提交号只影响崩溃报告的可定位性，不影响产物可用性。
{
  const wh = spawnSync(process.execPath, [path.join(root, 'scripts', 'write-git-head.mjs')], {
    cwd: root,
    stdio: 'inherit'
  })
  if (wh.status !== 0) console.warn('⚠️ write-git-head 失败，提交号将为空（不影响构建）')
}

const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), `edu-${editionName}-installer-`))
console.log(`\nNSIS 临时目录：${stageDir}`)

try {
  runBuilder(
    [
      '--config', product.config,
      '--win',
      `--config.directories.output=${stageDir}`
    ],
    `在系统临时目录生成 ${editionName} 安装包`
  )

  const stageFiles = fs.readdirSync(stageDir)
  const installers = stageFiles.filter(name => /setup\.exe$/i.test(name) && !/uninstaller/i.test(name))
  const stagedUnpacked = path.join(stageDir, 'win-unpacked')
  if (!fs.existsSync(path.join(stagedUnpacked, 'resources', 'app.asar'))) {
    console.error('临时产物里没有 win-unpacked/resources/app.asar')
    process.exitCode = 1
  } else if (!fs.existsSync(path.join(stagedUnpacked, 'resources', 'app-update.yml'))) {
    console.error('临时产物里没有 win-unpacked/resources/app-update.yml')
    process.exitCode = 1
  } else if (installers.length !== 1) {
    console.error(`临时目录里应有且只有一个正式安装器，实际：${installers.join('、') || '无'}`)
    process.exitCode = 1
  } else {
    const installer = installers[0]
    const artifacts = [
      installer,
      `${installer}.blockmap`,
      'latest.yml'
    ]
    const missing = artifacts.filter(name => !fs.existsSync(path.join(stageDir, name)))
    if (missing.length) {
      console.error(`安装包产物不完整，缺少：${missing.join('、')}`)
      process.exitCode = 1
    } else {
      const finalUnpacked = path.join(outputDir, 'win-unpacked')
      if (!outputDir.startsWith(`${root}${path.sep}`) || path.basename(outputDir) !== product.output) {
        throw new Error(`拒绝写入意外的发布目录：${outputDir}`)
      }
      fs.mkdirSync(outputDir, { recursive: true })
      if (fs.existsSync(finalUnpacked)) fs.rmSync(finalUnpacked, { recursive: true, force: true })
      fs.cpSync(stagedUnpacked, finalUnpacked, { recursive: true })
      for (const name of artifacts) {
        fs.copyFileSync(path.join(stageDir, name), path.join(outputDir, name))
      }
      console.log(`\n已复制到 ${outputDir}：`)
      console.log('  - win-unpacked/')
      for (const name of artifacts) console.log(`  - ${name}`)
    }
  }
} finally {
  if (!process.exitCode) {
    fs.rmSync(stageDir, { recursive: true, force: true })
  } else {
    console.error(`构建失败，保留临时目录以便诊断：${stageDir}`)
  }
}
