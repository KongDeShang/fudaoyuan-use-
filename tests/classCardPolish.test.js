import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 班级卡片放大与形态（v2.5.3 批次 C）。
 *
 * 这类视觉改动改了不报错、只有画出来才看得见，照惯例钉在源码上：
 * 班少时卡片拉宽填满、每个班有稳定身份色、性别只做文字 chip、hover 不上浮。
 */

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')
const grid = read('src/renderer/src/components/class/ClassGrid.vue')
const card = read('src/renderer/src/components/class/ClassCard.vue')

describe('ClassGrid：班少时拉宽填满', () => {
  it('用 auto-fit（不是 auto-fill）避免留空列，最小列宽升到 260px', () => {
    expect(grid).toContain('repeat(auto-fit, minmax(260px, 1fr))')
  })
})

describe('ClassCard：身份色与形状', () => {
  it('每个班有稳定身份色（顶部色条 + 班名色点），来自班名哈希', () => {
    expect(card).toContain('class-card__bar')
    expect(card).toContain('class-card__dot')
    expect(card).toContain('CLASS_PALETTE')
    expect(card).toMatch(/codePointAt/)
    expect(card).toContain(':style="{ background: accent }"')
  })

  it('不再画男女比圆环，性别只在文字 chip 中出现', () => {
    expect(card).not.toContain('class-card__ring')
    expect(card).not.toContain('conic-gradient')
    expect(card).toContain('`男 ${props.male}`')
    expect(card).toContain('`女 ${props.female}`')
  })

  it('hover 不上浮，只改边框与柔阴影', () => {
    expect(card).not.toContain('translateY(-2px)')
    expect(card).toContain('.class-card:hover')
    expect(card).toContain('border-color: var(--accent-line')
  })
})
