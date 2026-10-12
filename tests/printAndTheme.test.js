import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * C 批（2.3.4）· C1 打印样式 / C4 主题切换过渡 —— 都是"删了/改了不报错、
 * 只有 Ctrl+P 或切一次主题才看得见"的改动，照惯例钉在源码上。
 * C3（骨架屏）/C5（错误重试）经核实不适用：本应用数据在内存里同步渲染，
 * 列表页没有加载态；装载失败走 dbError 弹窗 + 「重试迁移」，已有重试入口。
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

describe('C1 打印样式：藏界面件、表格补线、解高度锁', () => {
  const css = readFileSync(resolve(root, 'src/renderer/src/styles/layout.css'), 'utf8')
  it('存在 @media print 且三件套都在', () => {
    const block = css.slice(css.indexOf('@media print'))
    expect(css).toContain('@media print')
    expect(block).toContain('.app-aside')
    expect(block).toContain('.app-header')
    expect(block).toContain('.el-button')
    expect(block).toContain('border-bottom: 1px solid')
    expect(block).toContain('overflow: visible')
  })
})

describe('C4 主题切换过渡：只在切换瞬间挂 theme-switching', () => {
  const css = readFileSync(resolve(root, 'src/renderer/src/styles/tokens.css'), 'utf8')
  const theme = readFileSync(resolve(root, 'src/renderer/src/utils/theme.js'), 'utf8')
  it('applyPref 与系统自动切换都挂过渡类', () => {
    expect((theme.match(/withSwitchTransition\(/g) || []).length).toBeGreaterThanOrEqual(2)
  })
  it('CSS 只认 theme-switching 作用域，不带 !important 的常驻全局过渡不许出现', () => {
    expect(css).toContain('html.theme-switching')
    expect(css).not.toMatch(/^\s*\*\s*\{[^}]*transition:/m)
  })
})

describe('C2 空态引导：guide prop 与至少两处接线', () => {
  const es = readFileSync(resolve(root, 'src/renderer/src/components/feedback/EmptyState.vue'), 'utf8')
  it('EmptyState 有 guide prop 与引导列表渲染', () => {
    expect(es).toMatch(/guide:\s*\{\s*type:\s*Array/)
    expect(es).toContain('empty-state__guide')
  })
  it('Students / Talks 已接线', () => {
    const st = readFileSync(resolve(root, 'src/renderer/src/views/Students.vue'), 'utf8')
    const tk = readFileSync(resolve(root, 'src/renderer/src/views/Talks.vue'), 'utf8')
    expect(st).toContain(':guide=')
    expect(tk).toContain(':guide=')
  })
})
