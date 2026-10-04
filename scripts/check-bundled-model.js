#!/usr/bin/env node
/**
 * 离线包构建前置检查：随包模型的**存在性 + 体积 + SHA-256**。
 *
 * ── 为什么需要这个脚本 ────────────────────────────────────────────
 * `resources/models/` 在 .gitignore 里（470MB 的 GGUF 不进 git），而
 * electron-builder 的 extraResources 只是"有就拷、没有就跳过"。
 * 两个事实撞在一起是个**静默失败**：一台干净的机器上 `npm run electron:build:win`
 * 会顺利产出一个 1.1.0-setup.exe —— 名字、图标、功能全都正常，
 * 只是里面没有模型。它会被当成"离线包"交给用户，而用户那边装完打开
 * 「本地模型」页才发现一个档位都用不了（离线环境连下载都没得下）。
 * 构建日志里没有任何异常，谁都不会注意到。
 *
 * 所以把它变成**构建前的红灯**：缺文件、体积不对、哈希不对，一律退出码 1，
 * 并且把"少了什么、该放哪儿、期望值是多少"打出来。
 *
 * 体积与哈希的**唯一真相**：ModelRegistry.TIERS（sizeBytes / 文件名）
 * 与 modelManager 的内置清单（sha256，下载那个档位时校验的就是这个值）。
 * 这里不另抄一份 —— 抄一份的那天起，两边就会不一致。
 *
 * 用法：
 *   node scripts/check-bundled-model.js            # 检查并打印结论
 *   node scripts/check-bundled-model.js --quiet    # 只在失败时输出
 *
 * 退出码：0 = 通过；1 = 不通过（离线包不能构建）
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const { TIERS } = require('../src/main/llm/ModelRegistry')
const { _FALLBACK_MANIFEST } = require('../src/main/llm/modelManager')

const ROOT = path.resolve(__dirname, '..')
// EDU_MODELS_DIR 只为自检/CI 而留：把检查指向一个临时目录，
// 才能在不搬动 470MB 真文件的前提下验证"缺文件 / 体积不对"确实会红灯。
const MODELS_DIR = path.resolve(process.env.EDU_MODELS_DIR || path.join(ROOT, 'resources', 'models'))

const quiet = process.argv.includes('--quiet')
const log = (...a) => { if (!quiet) console.log(...a) }

/** 逐块读，避免把 470MB 一次性读进内存 */
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    const stream = fs.createReadStream(file)
    stream.on('data', (c) => hash.update(c))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

function human(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(0)}MB`
}

/** 目录下所有 .gguf（递归，与 extraResources 的 '**\/*.gguf' 同口径） */
function listGguf(dir) {
  const out = []
  const walk = (d) => {
    let entries
    try { entries = fs.readdirSync(d, { withFileTypes: true }) } catch (_) { return }
    for (const e of entries) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.name.toLowerCase().endsWith('.gguf')) out.push(p)
    }
  }
  walk(dir)
  return out
}

async function main() {
  const manifestByTier = new Map((_FALLBACK_MANIFEST.models || []).map((m) => [m.tier, m]))
  const tierByFile = new Map(TIERS.map((t) => [t.file, t]))
  const problems = []

  const found = listGguf(MODELS_DIR)
  log(`模型目录：${MODELS_DIR}`)
  if (!found.length) {
    problems.push(
      `resources/models/ 里一个 .gguf 都没有 —— 这样构建出来的是"名字叫离线包、里面没有模型"的安装包。\n` +
      `    放模型：把 ${TIERS[0].file}（约 ${human(TIERS[0].sizeBytes)}）放到\n` +
      `      ${path.join(MODELS_DIR, TIERS[0].id, TIERS[0].file)}\n` +
      '    只需要在线包时改用：npm run electron:build:online:win'
    )
  }

  for (const file of found) {
    const rel = path.relative(ROOT, file)
    const name = path.basename(file)
    const stat = fs.statSync(file)
    const tier = tierByFile.get(name)
    if (!tier) {
      // 名字对不上 = 会被打进安装包，但主进程永远找不到它（按 <tier.id>/<tier.file> 定位）
      problems.push(`${rel}：文件名不在档位表里，打了包也不会被加载（检查大小写与文件名）`)
      continue
    }
    if (stat.size !== tier.sizeBytes) {
      problems.push(
        `${rel}：体积不对（实际 ${stat.size} B，档位表登记 ${tier.sizeBytes} B）` +
        ' —— 多为下载中断留下的半个文件'
      )
      continue
    }
    const manifest = manifestByTier.get(tier.id)
    const expected = manifest && manifest.sha256
    if (!expected) {
      // 没登记校验值就等于没有校验；这条也当问题报出来，别让"没人登记"伪装成"通过"
      problems.push(`${rel}：内置清单里没有 ${tier.id} 的 sha256，无法校验`)
      continue
    }
    const t0 = Date.now()
    const actual = await sha256File(file)
    if (actual !== expected) {
      problems.push(
        `${rel}：SHA-256 不匹配\n      期望 ${expected}\n      实际 ${actual}` +
        '\n      （文件损坏，或被换成了另一份权重 —— 模型的来源与许可因此也无法确认）'
      )
      continue
    }
    log(`✓ ${rel}  ${human(stat.size)}  sha256 ${actual.slice(0, 12)}…  (${Date.now() - t0}ms)`)
  }

  // 档位表里有、但目录里没有的"应当内置"档位：目前只有 light 是随包内置的，
  // 其余的按设计走下载，所以这里只提醒不报错。
  const presentTiers = new Set(found.map((f) => (tierByFile.get(path.basename(f)) || {}).id).filter(Boolean))
  const notable = TIERS.filter((t) => !presentTiers.has(t.id))
  if (notable.length && !quiet) {
    log('（未随包内置，按设计在「本地模型」页下载：' + notable.map((t) => `${t.id} ${human(t.sizeBytes)}`).join('、') + '）')
  }

  if (problems.length) {
    console.error('\n✗ 随包模型检查不通过，离线包不能构建：\n')
    for (const p of problems) console.error('  · ' + p)
    console.error('')
    process.exit(1)
  }
  log('\n✓ 随包模型检查通过')
}

main().catch((e) => {
  console.error('✗ 检查脚本自身出错：' + ((e && e.message) || e))
  process.exit(1)
})
