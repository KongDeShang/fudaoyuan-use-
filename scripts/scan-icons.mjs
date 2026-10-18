// @ts-check
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import * as ElementPlusIcons from '@element-plus/icons-vue'

/**
 * 扫描"代码里实际用到的 Element Plus 图标名"（超集口径）。
 *
 * 为什么是超集：图标有两种用法 —— 模板里 `<Warning />` 这种**组件标签**，以及
 * 侧边栏 / KPI / 命令面板里 `icon: 'Warning'`、`icon="Calendar"` 这种
 * **字符串**（交给 `<component :is>` 按名字取）。后者藏在任意 .js / .vue 脚本里，
 * 手写清单必漏。所以这里把"所有长得像图标名的组件标签 + 所有引号字符串"都抓出来，
 * 再筛一遍 `@element-plus/icons-vue` 的真名 —— 宁可多注册几个，绝不漏注册：
 * 漏注册的后果是界面上静默空一块，而多注册只多几 KB。
 *
 * 生成器（gen-icons.mjs）与守卫测试（tests/iconRegistry.test.js）都用这一个函数，
 * 两处不会各写一把尺。
 */

const ICON_NAMES = new Set(Object.keys(ElementPlusIcons))

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (!entry.startsWith('.')) walk(full, out)
    } else if (entry.endsWith('.vue') || entry.endsWith('.js')) {
      out.push(full)
    }
  }
  return out
}

/**
 * @param {string} rootDir 渲染层源码目录（如 D:\edu-workbench\src\renderer\src）
 * @returns {string[]} 去重、升序的图标名
 */
export function scanUsedIcons(rootDir) {
  const used = new Set()
  for (const file of walk(rootDir)) {
    const src = readFileSync(file, 'utf8')
    // ① 模板组件标签：<Warning /> / <Warning> ...（与 <ClassCard> 这类业务组件同形，筛过即可）
    for (const m of src.matchAll(/<([A-Z][A-Za-z0-9]*)\b/g)) {
      if (ICON_NAMES.has(m[1])) used.add(m[1])
    }
    // ② 成对引号里的 PascalCase 串：icon: 'Warning'、icon="Calendar"、`Search`
    for (const m of src.matchAll(/(['"`])([A-Z][A-Za-z0-9]*)\1/g)) {
      if (ICON_NAMES.has(m[2])) used.add(m[2])
    }
  }
  return [...used].sort()
}
