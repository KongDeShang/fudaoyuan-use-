#!/usr/bin/env node
/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ==================================================
 *
 * 渲染规模静态审计（2.3.1 · P2 性能）
 * ------------------------------------
 * 作用：在**不启动应用**的前提下，用静态特征估算每个视图的渲染规模，
 *       找出"数据量大且全量渲染"的热点视图 —— 这类视图才是分页/虚拟化
 *       该优先落的地方。它不测运行时性能，只做**规模扫描**：
 *       把"哪里可能卡"变成一张可排序的表，而不是一句"感觉卡"。
 *
 * 用法：node scripts/audit-ux.mjs
 * 输出：控制台 Markdown 表 + docs-archive/ux-audit.md（含口径说明）。
 *
 * 口径（写在报告里，防误导）：
 *   · `v-for 计数`：视图模板里 `v-for` 出现次数 —— 每多一层循环，DOM 量
 *     就多一个数量级（卡片里再套一排标签就是 O(n×m)）。
 *   · `el-table`：全量渲染行；几千条记录时行数就是 DOM 节点数，最该分页。
 *   · `数据源`：视图直接消费 store 的哪个集合（students / records 等）。
 *   · 这是**静态规模**，不是运行时帧率；结论是"该优先优化谁"，不是"谁已经卡"。
 */

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const VIEWS_DIR = join(ROOT, 'src', 'renderer', 'src', 'views')

/** store 集合名 → 用户视角名（口径：这些集合就是各视图的主要数据源） */
const COLLECTION_LABEL = {
  students: '学生',
  records: '记录',
  classes: '班级',
  logs: '日志'
}

function scanView(file) {
  const code = readFileSync(file, 'utf8')
  const name = file.split(/[\\/]/).pop().replace(/\.vue$/, '')
  // v-for 计数（含嵌套；多层循环在 `nesting` 里体现）
  const forMatches = code.match(/v-for\s*=/g) || []
  const vforCount = forMatches.length
  // 有多层嵌套循环 = O(n×m)：同一行里 `v-for` 出现 ≥2 次的近似（标签属性常同行）
  const multilineFor = (code.match(/v-for\s*=[^\n]*v-for\s*=/g) || []).length
  const hasTable = /el-table\b|<RecordTable/.test(code)
  const hasVirtual = /el-table-v2|virtual|VirtualList|scroll:{|y:\s*[0-9]/.test(code)
  // 数据源：引用哪个 store 集合
  const sources = Object.keys(COLLECTION_LABEL).filter(k =>
    new RegExp(`store\\.(students|records|classes|logs)\\b|\\b${k}\\b`).test(code)
  )
  // 卡片/行级组件（每张卡片 = 一个重复的 DOM 块）
  const cardComponents = (code.match(/<(ClassCard|StudentCard|RecordCard|CardRow|StatusCard)[\s>]/g) || []).length
  // 规模分：启发式，只用于排序（v-for 越多、有 table、无虚拟化 → 越高）
  const score =
    (hasTable ? 40 : 0) +
    vforCount * 8 +
    (multilineFor > 0 ? 16 : 0) +
    (cardComponents > 0 ? 6 : 0) +
    (hasVirtual ? -20 : 0)

  return {
    view: name,
    vforCount,
    nestedLoops: multilineFor,
    elTable: hasTable,
    virtualized: hasVirtual,
    cardBlocks: cardComponents,
    sources: sources.map(k => COLLECTION_LABEL[k]).join('、') || '—',
    score
  }
}

const rows = readdirSync(VIEWS_DIR)
  .filter(f => f.endsWith('.vue'))
  .map(f => scanView(join(VIEWS_DIR, f)))
  .sort((a, b) => b.score - a.score)

const lines = []
lines.push('# 渲染规模静态审计（2.3.1 · P2）')
lines.push('')
lines.push('> 口径：本报告由 `node scripts/audit-ux.mjs` 生成，只做**静态规模**扫描——')
lines.push('> 不是运行时帧率测试。`v-for 计数` 每多一层循环 DOM 量就多一个数量级；')
lines.push('> `el-table` 全量渲染行，几千条记录时行数即 DOM 节点数，最该分页/虚拟化；')
lines.push('> `规模分` 仅用于排序（启发式），结论是"该优先优化谁"，不是"谁已经卡"。')
lines.push('')
lines.push('| 视图 | v-for 计数 | 嵌套循环 | el-table | 已虚拟化 | 卡片块 | 数据源 | 规模分 |')
lines.push('|---|---|---|---|---|---|---|---|')
for (const r of rows) {
  lines.push(`| ${r.view} | ${r.vforCount} | ${r.nestedLoops} | ${r.elTable ? '是' : '—'} | ${r.virtualized ? '是' : '—'} | ${r.cardBlocks} | ${r.sources} | ${r.score} |`)
}
lines.push('')
const hot = rows.filter(r => r.score >= 40)
lines.push(`**热点视图（规模分 ≥ 40，优先做分页/虚拟化）**：${hot.length ? hot.map(h => h.view).join('、') : '无'}`)
lines.push('')
lines.push('修复指引：')
lines.push('- `el-table` 视图（Discipline 等）：给 RecordTable 传 `pageSize` 走切片分页，或迁 el-table-v2。')
lines.push('- 高 `v-for` 且多嵌套的视图：检查卡片块是否可虚拟滚动（参考 Students 的哨兵分页）。')
lines.push('- 已 `virtualized` 的视图（如 Students）无需重复优化。')

const md = lines.join('\n') + '\n'
const out = join(ROOT, 'docs-archive', 'ux-audit.md')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, md, 'utf8')
console.log(md)
console.log(`\n报告已写入 docs-archive/ux-audit.md`)
