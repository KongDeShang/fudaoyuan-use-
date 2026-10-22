import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 全局动效降噪（批次 G）。
 *
 * 这些样式改了不报错、只有"鼠标划过页面、切换路由"时才看得见，照惯例钉在源码上：
 * 普通卡片不再整卡上浮 / 缩放，页面切换只做淡入 + ≤8px 的小位移。
 */

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')
const layout = read('src/renderer/src/styles/layout.css')
const tokens = read('src/renderer/src/styles/tokens.css')

/** 全渲染层源码的 .vue / .css 清单（含业务页样式） */
function styleFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry)
    if (statSync(full).isDirectory()) {
      if (!entry.startsWith('.')) styleFiles(full, out)
    } else if (/\.(vue|css)$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}
const srcDir = fileURLToPath(new URL('../src/renderer/src/', import.meta.url))
const ALL_STYLE_FILES = styleFiles(srcDir)

describe('普通卡片不再上浮 / 位移', () => {
  it('普通卡片 hover 不再整卡上浮', () => {
    expect(layout).not.toMatch(/\.app-main \.el-card:hover\s*\{[^}]*translateY\(-2px\)/)
  })

  it('卡片不声明 will-change: transform（常驻合成层是浪费）', () => {
    expect(layout).not.toContain('will-change: transform')
  })

  it('普通卡片 active 不再整卡 scale（那类广选择器已删）', () => {
    expect(tokens).not.toContain('.app-main .el-card:active')
    expect(tokens).not.toContain('scale(0.98)')
  })

  it('真正的按钮仍保留按压反馈', () => {
    expect(tokens).toContain('.el-button:not(.is-disabled):active')
    expect(tokens).toContain('scale(0.97)')
  })
})

describe('页面切换只做淡入 + 小位移', () => {
  it('进入态位移 ≤8px 且不带缩放', () => {
    const m = /\.page-fade-enter-from\s*\{([^}]*)\}/.exec(layout)
    expect(m, '找不到 page-fade-enter-from').toBeTruthy()
    expect(m[1]).toContain('translateY(6px)')
    expect(m[1]).not.toContain('scale')
  })

  it('离开态位移是幅度 2–8px 的小幅退场，不带缩放', () => {
    const m = /\.page-fade-leave-to\s*\{([^}]*)\}/.exec(layout)
    expect(m, '找不到 page-fade-leave-to').toBeTruthy()
    const y = /translateY\((-?\d+)px\)/.exec(m[1])
    expect(y, '离开态没有 translateY').toBeTruthy()
    expect(Math.abs(Number(y[1]))).toBeGreaterThanOrEqual(2)
    expect(Math.abs(Number(y[1]))).toBeLessThanOrEqual(8)
    expect(m[1]).not.toContain('scale')
  })
})

describe('业务页不再残留卡片上浮 / 整卡按压缩放', () => {
  /** 悬浮球、回到最新这类"按钮"允许轻量上浮；普通卡片一律不许 */
  const HOVER_FLOAT_ALLOW = new Set(['ai-dock__btn', 'chat-jump-latest'])

  it('没有普通卡片的 :hover 再 translateY(-1px/-2px)', () => {
    const offenders = []
    for (const f of ALL_STYLE_FILES) {
      const src = readFileSync(f, 'utf8')
      for (const m of src.matchAll(/\.([\w-]+):hover\s*\{[^}]*\}/g)) {
        if (/translateY\(-/.test(m[0]) && !HOVER_FLOAT_ALLOW.has(m[1])) {
          offenders.push(`${relative(srcDir, f)} .${m[1]}:hover`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('没有普通卡片的 :active 再整卡 scale（按钮按压缩放除外）', () => {
    const offenders = []
    for (const f of ALL_STYLE_FILES) {
      const src = readFileSync(f, 'utf8')
      for (const m of src.matchAll(/\.([\w-]+):active\s*\{[^}]*\}/g)) {
        if (/scale\(/.test(m[0]) && m[1] !== 'el-button') {
          offenders.push(`${relative(srcDir, f)} .${m[1]}:active`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
