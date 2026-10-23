import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')
const grid = read('src/renderer/src/components/class/ClassGrid.vue')
const card = read('src/renderer/src/components/class/ClassCard.vue')
const tokens = read('src/renderer/src/styles/tokens.css')

describe('ClassGrid：稳定列宽，不拉伸少量卡片', () => {
  it('使用 auto-fill + 最大列宽，并左对齐内容', () => {
    expect(grid).toContain('repeat(auto-fill, minmax(190px, 220px))')
    expect(grid).toContain('justify-content: start')
    expect(grid).not.toContain('auto-fit')
  })
})

describe('ClassCard：班级档案夹与分组语义', () => {
  it('支持 class / group 两种语义', () => {
    expect(card).toContain("variant: { type: String, default: 'class'")
    expect(card).toContain('.class-card--group')
  })

  it('身份色来自 token，不在组件里写裸 hex', () => {
    expect(card).toContain('--class-tone-')
    expect(card).not.toContain('CLASS_PALETTE')
    expect(card).not.toMatch(/#[0-9a-fA-F]{3,8}/)
    for (let i = 1; i <= 6; i++) expect(tokens).toContain(`--class-tone-${i}`)
  })

  it('卡面只保留三层信息，不再渲染男女与班主任 footer', () => {
    expect(card).not.toContain('class-card__chips')
    expect(card).not.toContain('class-card__foot')
    expect(card).not.toContain('male')
    expect(card).not.toContain('female')
    expect(card).not.toContain('headTeacher')
    expect(card).toContain('class-card__status')
  })

  it('使用 min-height，不写死高度且 hover 不位移', () => {
    expect(card).toContain('min-height')
    expect(card).not.toMatch(/\.class-card\s*\{[^}]*[^-]height:\s*\d+px/s)
    expect(card).not.toContain('translateY')
  })
})
