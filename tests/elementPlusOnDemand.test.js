import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Element Plus 按需引入守卫（v2.5.3 批次 E）。
 *
 * 全量引入的写法是 `app.use(ElementPlus)` / `import ElementPlus from 'element-plus'`，
 * 会整套组件打进包（vendor-element 暴涨）。本项目的组件走 unplugin-vue-components
 * 按需解析，服务（ElMessage 等）按名引入 —— 这条守卫钉住"整包入口没有偷偷回来"。
 */

const srcDir = fileURLToPath(new URL('../src/renderer/src/', import.meta.url))

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry)
    if (statSync(full).isDirectory()) {
      if (!entry.startsWith('.')) walk(full, out)
    } else if (/\.(vue|js)$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

describe('Element Plus 只有按需 / 命名引入', () => {
  const files = walk(srcDir)
  // 注释里会解释"为什么不用 app.use(ElementPlus)"，那不算真用法，先剥掉再查
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ')

  it('没有 app.use(ElementPlus) 这种整包安装', () => {
    for (const f of files) {
      expect(strip(readFileSync(f, 'utf8')), relative(srcDir, f)).not.toMatch(/app\.use\(\s*ElementPlus/)
    }
  })

  it('没有 import ElementPlus from 这种默认整包引入', () => {
    for (const f of files) {
      expect(readFileSync(f, 'utf8'), relative(srcDir, f)).not.toMatch(/import\s+ElementPlus\s+from/)
    }
  })

  it('确认扫描不是空跑（源文件足够多）', () => {
    expect(files.length).toBeGreaterThan(100)
  })
})
