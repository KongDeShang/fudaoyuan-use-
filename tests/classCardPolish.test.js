import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 班级卡片放大与形态（v2.5.3 批次 C）。
 *
 * 这类视觉改动改了不报错、只有画出来才看得见，照惯例钉在源码上：
 * 班少时卡片拉宽填满、每个班有稳定身份色、有男女比圆环、hover 不上浮。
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

  it('有男女数据时画 40px 圆环（conic-gradient），男女为空不画', () => {
    expect(card).toContain('class-card__ring')
    expect(card).toContain('conic-gradient')
    expect(card).toContain('ringVisible')
    expect(card).toContain('width: 40px')
  })

  it('hover 不上浮，只改边框与柔阴影', () => {
    expect(card).not.toContain('translateY(-2px)')
    expect(card).toContain('.class-card:hover')
    expect(card).toContain('border-color: var(--accent-line')
  })
})
