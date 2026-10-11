#!/usr/bin/env node
/**
 * 给 src/** 源码批量加版权头（幂等）。
 * 用法：node tools/add-copyright-header.mjs
 */
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../src', import.meta.url))
const MARK = '石家庄铁道大学 机械工程学院 孔德尚'

const BANNER = `/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */`

const EXTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.vue', '.css', '.scss'])
// node_modules / 生成目录 / 已在产物里的不做
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'out', 'release', 'win-unpacked'])

function collect(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(name)) out.push(...collect(p))
    } else if (EXTS.has(extname(p).toLowerCase())) {
      out.push(p)
    }
  }
  return out
}

let changed = 0, skipped = 0, errs = []
for (const file of collect(ROOT)) {
  try {
    let src = readFileSync(file, 'utf8')
    if (src.includes(MARK)) { skipped++; continue }
    let head = ''
    // 保留 shebang（把版权头插到它后面）
    if (src.startsWith('#!')) {
      const nl = src.indexOf('\n')
      head = src.slice(0, nl + 1)
      src = src.slice(nl + 1)
    }
    src = head + BANNER + '\n\n' + src
    writeFileSync(file, src, 'utf8')
    changed++
  } catch (e) {
    errs.push(`${file}: ${e.message}`)
  }
}
console.log(`copyright-header: changed=${changed} skipped=${skipped} errors=${errs.length}`)
if (errs.length) console.log(errs.join('\n'))
