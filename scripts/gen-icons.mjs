// @ts-check
import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scanUsedIcons } from './scan-icons.mjs'

/**
 * 根据代码里实际用到的图标，生成 `iconRegistry.generated.js`。
 *
 * 用法：`node scripts/gen-icons.mjs`。生成文件会被提交进仓库；
 * 新增了一个图标而忘了重跑，会被 `tests/iconRegistry.test.js` 拦住
 * （扫描结果 ⊆ 注册清单）。
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'src', 'renderer', 'src')
const outFile = join(srcDir, 'utils', 'iconRegistry.generated.js')

const names = scanUsedIcons(srcDir)
const imports = names.join(', ')
const entries = names.map(n => `  ${n}`).join(',\n')

const body = `/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check
// ⚠️ 本文件由 scripts/gen-icons.mjs 生成，不要手改。改动图标后重跑生成器。
// 这里只注册"代码里真的用到的"图标，main.js 用它做全局注册，
// 未使用的图标不再进包（此前是全量注册 293 个）。

import { ${imports} } from '@element-plus/icons-vue'

export const ICONS = {
${entries}
}
`

writeFileSync(outFile, body)
console.log(`已生成 ${outFile.replace(root + '\\', '')}（${names.length} 个图标）`)
