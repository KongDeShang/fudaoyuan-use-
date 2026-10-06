import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as ElementPlusIcons from '@element-plus/icons-vue'

/**
 * 模板里写的图标名必须真的存在。
 *
 * 为什么值得一条测试：图标名写错**不会报错**。`<CircleFilled />` 没被注册时，
 * Vue 只在控制台留一句 "Failed to resolve component"，界面上那一块就空着；
 * `icon="Shield"` 这种（EmptyState 里 `<component :is="icon">` 按名字取）连
 * 那句都没有，直接不画。于是"给新通知画个点"这种改动可以一路绿灯上到
 * 安装包，只有把界面真的画出来看才发现那个点从来没出现过
 * （2026-10-06 发现的两处就是这么来的：通知项的未读圆点、安全事件的空态图标）。
 *
 * 覆盖两种写法：
 *   ① `<el-icon><Xxx /></el-icon>` —— 直接作为组件用
 *   ② `icon="Xxx"`              —— 作为字符串交给 <component :is>
 * 扫描前先去掉 HTML 注释：注释里为了解释问题常会写出错的名字，那不是用法。
 */

const ROOT = fileURLToPath(new URL('../src/renderer/src/', import.meta.url))
const ICON_NAMES = new Set(Object.keys(ElementPlusIcons))

function vueFiles (dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = `${dir}/${entry}`
    if (statSync(full).isDirectory()) vueFiles(full, out)
    else if (entry.endsWith('.vue')) out.push(full)
  }
  return out
}

/** 注释里出现的标签不算用法（本文件上面就在注释里写了 CircleFilled） */
const stripComments = (src) => src.replace(/<!--[\s\S]*?-->/g, '')

/** @returns {Array<{name: string, where: string}>} */
function iconNamesUsed () {
  const found = []
  for (const file of vueFiles(ROOT)) {
    const src = stripComments(readFileSync(file, 'utf8'))
    const rel = file.slice(ROOT.length)
    // ① el-icon 里的组件标签（`<component :is>` 是动态的，跳过）
    for (const m of src.matchAll(/<el-icon\b[^>]*>\s*<(?!component\b)([A-Z][A-Za-z0-9]*)/g)) {
      found.push({ name: m[1], where: rel })
    }
    // ② 按名字传的图标（EmptyState 等）
    for (const m of src.matchAll(/\bicon="([A-Z][A-Za-z0-9]*)"/g)) {
      found.push({ name: m[1], where: rel })
    }
  }
  return found
}

describe('模板里的图标名都得是 @element-plus/icons-vue 真有的', () => {
  const used = iconNamesUsed()

  it('确实扫到了图标（规则没写歪，否则这条测试等于没跑）', () => {
    expect(used.length).toBeGreaterThan(30)
  })

  it('一个都不缺', () => {
    const missing = used.filter((u) => !ICON_NAMES.has(u.name))
    const detail = missing.map((m) => `${m.where} 用了不存在的图标 ${m.name}`)
    // 名字不对只会在控制台留一句话、界面上空一块，所以宁可在这里拦住
    expect([...new Set(detail)]).toEqual([])
  })

  it('未读圆点不再依赖图标名（改成自己画的点了）', () => {
    const header = stripComments(readFileSync(`${ROOT}components/layout/AppHeader.vue`, 'utf8'))
    expect(header).toContain('class="notify-item__dot"')
    expect(header).not.toMatch(/<el-icon[^>]*notify-item__dot/)
    // 点得有大小，不然 span 是 0×0 看不见
    const css = header.slice(header.indexOf('.notify-item__dot'))
    expect(css.slice(0, 200)).toMatch(/width:\s*8px/)
    expect(css.slice(0, 200)).toMatch(/border-radius:\s*50%/)
  })
})
