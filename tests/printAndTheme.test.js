import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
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

/**
 * 审计 U1：设置页的「显示模式」与顶栏主题必须读**同一个**状态。
 *
 * 原先设置页自己 `ref(readMirror())`，只在 setup 时读一次 localStorage：
 * 停在设置页用顶栏太阳/月亮换主题 → 三选一仍高亮旧模式；再点一下那个已经
 * 不对的旧选项，会把主题**切回去**。共用的 localStorage 让两边在重新加载之后
 * 一致，当场不一致才是最难受的地方。
 */
describe('U1 深浅偏好只有一份状态（设置页与顶栏共用）', () => {
  const theme = readFileSync(resolve(root, 'src/renderer/src/utils/theme.js'), 'utf8')
  const settings = readFileSync(resolve(root, 'src/renderer/src/views/Settings.vue'), 'utf8')

  it('theme.js 导出共享的「当前选中项」，applyPref 会更新它', () => {
    expect(theme).toContain('export function useThemePref()')
    expect(theme).toMatch(/prefRef\.value = pref/)
  })

  it('设置页用的是共享 ref，不再自己读一次 localStorage', () => {
    expect(settings).toContain('useThemePref()')
    expect(settings).not.toMatch(/const themePref = ref\(readMirror\(\)\)/)
    expect(settings).not.toContain('readMirror')
  })
})

/**
 * 审计 U2：`el-radio-button` 的 `label=` 是 Element Plus 已废弃的用法。
 *
 * 项目自己的标准写在 Scores.vue 里（"用 value 不用 label"）：2.14 会回落到 label
 * 所以现在还能用，但 3.0 起回落被移除后那两个按钮会**直接失灵** ——
 * 而"点了没反应"是最难被当成 bug 报告的一类。
 */
describe('U2 单选按钮一律用 value，不用已废弃的 label', () => {
  const dir = resolve(root, 'src/renderer/src')

  it('全库没有 <el-radio-button label= / <el-radio label=', () => {
    const offenders = []
    const walk = (d) => {
      for (const name of readdirSync(d)) {
        const full = resolve(d, name)
        if (statSync(full).isDirectory()) walk(full)
        else if (name.endsWith('.vue')) {
          const src = readFileSync(full, 'utf8')
          if (/<el-radio(-button)?\s+[^>]*\blabel=/.test(src)) offenders.push(full.replace(root, ''))
        }
      }
    }
    walk(dir)
    expect(offenders, '这些文件还在用废弃的 label=').toEqual([])
  })
})
