import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')

describe('批次 A：基础视觉一致性', () => {
  it('将 Element Plus 浮层阴影映射到项目 token', () => {
    const css = read('src/renderer/src/styles/tokens.css')
    for (const name of [
      '--el-box-shadow: var(--sh)',
      '--el-box-shadow-light: var(--sh-sm)',
      '--el-box-shadow-lighter: var(--sh-xs)',
      '--el-box-shadow-dark: var(--sh-lg)'
    ]) {
      expect(css).toContain(name)
    }
    expect(css.match(/--el-box-shadow-light:\s*var\(--sh-sm\)/g)?.length).toBeGreaterThanOrEqual(2)
  })

  it('不再依赖未使用的 GSAP', () => {
    const pkg = JSON.parse(read('package.json'))
    expect(pkg.dependencies?.gsap).toBeUndefined()
    expect(pkg.devDependencies?.gsap).toBeUndefined()
  })

  it('常见动态数字使用等宽数字', () => {
    const css = read('src/renderer/src/styles/tokens.css')
    for (const selector of [
      '.stat-value',
      '.grad-stat__value',
      '.focus-stat__value',
      '.score-stat__value',
      '.talk-stat__value',
      '.warn-stat__value',
      '.attend-stat__value',
      '.task-stat__value',
      '.dp-kpi__value',
      '.stat-grid__value'
    ]) {
      expect(css).toContain(selector)
    }
  })
})
