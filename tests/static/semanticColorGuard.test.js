import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * v2.5.6 · 语义色 token 守卫。
 *
 * 规则刻意**精确**，避免误伤后被人整体注释掉：
 *   · 只扫 `<style>` 块（`:style` 之外的图表调色板常量不算）；
 *   · 先整体去掉 `var(...)`（含 `var(--x, #fallback)` 的兜底），剩下的 hex 才算"写死"；
 *   · 纯白/纯黑也走 token（`--accent-contrast`），所以不设颜色白名单。
 *
 * 同时钉住新增 token 在浅色/深色两套里都存在 —— 只定义浅色是这类改动最常见的漏项。
 */

const root = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')

const VIEWS = readdirSync(join(root, '../../src/renderer/src/views'))
  .filter((f) => f.endsWith('.vue'))
  // Health / ModelHub 是纯路由外壳（只渲染共享面板），没有自己的样式块。
  .filter((f) => readFileSync(join(root, '../../src/renderer/src/views', f), 'utf8').includes('<style'))
  .map((f) => f.replace(/\.vue$/, ''))
  .sort()

function componentStyles(dir, out = []) {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, name.name)
    if (name.isDirectory()) {
      // 启动/锁屏是固定画布，不参与工作台深浅色系统。
      if (name.name === 'startup') continue
      componentStyles(full, out)
    } else if (name.name.endsWith('.vue')) {
      const src = readFileSync(full, 'utf8')
      if (src.includes('<style')) out.push({ path: full, src })
    }
  }
  return out
}

const COMPONENTS = componentStyles(join(root, '../../src/renderer/src/components'))

function styleOf(name) {
  const src = read(`../../src/renderer/src/views/${name}.vue`)
  const start = src.indexOf('<style')
  const end = src.lastIndexOf('</style>')
  expect(start, `${name} 没有 <style>`).toBeGreaterThan(-1)
  return src.slice(start, end)
}

describe('语义色 token 守卫', () => {
  for (const name of VIEWS) {
    it(`${name} 的 <style> 里没有裸 hex（var 兜底除外）`, () => {
      // 先去掉 CSS 注释（注释里会出现 #fafafa 这类说明文字，不是值），
      // 再去掉整个 var(...)（含兜底色），剩下的才是真正写死的 hex。
      const cleaned = styleOf(name)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/var\([^)]*\)/g, '')
      const bare = [...cleaned.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0])
      expect(bare, `${name}: ${bare.join(', ')}`).toEqual([])
    })
  }

  it('非启动画面组件也不写死十六进制颜色', () => {
    const offenders = []
    for (const { path: file, src } of COMPONENTS) {
      const start = src.indexOf('<style')
      const end = src.lastIndexOf('</style>')
      const cleaned = src.slice(start, end)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/var\([^)]*\)/g, '')
      const bare = [...cleaned.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0])
      if (bare.length) offenders.push(`${file}: ${[...new Set(bare)].join(', ')}`)
    }
    expect(offenders).toEqual([])
  })
})

describe('token 定义：深浅两态都要有', () => {
  const css = read('../../src/renderer/src/styles/tokens.css')
  const count = (name) => (css.match(new RegExp(`${name.replace(/[-]/g, '\\-')}:`, 'g')) || []).length

  it('新增的标签 / 图表 / 标记 token 各定义两次', () => {
    for (const name of [
      '--tag-male-ink', '--tag-male-bg', '--tag-female-ink', '--tag-female-bg',
      '--chart-1', '--chart-6', '--chart-best-bg', '--chart-best-line',
      '--marker-now-from', '--marker-now-ink', '--marker-now-glow'
    ]) {
      expect(count(name), `${name} 只定义了一次（深色没覆盖？）`).toBe(2)
    }
  })

  it('原有语义 soft / line 也补齐了深色覆盖', () => {
    for (const name of [
      '--danger-soft', '--warn-soft', '--ok-soft', '--info-soft',
      '--danger-line', '--warn-line', '--ok-line', '--info-line'
    ]) {
      expect(count(name), `${name} 只定义了一次（深色没覆盖？）`).toBe(2)
    }
  })
})
