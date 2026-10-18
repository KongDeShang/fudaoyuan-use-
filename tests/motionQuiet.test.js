import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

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

describe('普通卡片不再上浮 / 位移', () => {
  it('卡片 hover 只有阴影与边框反馈，没有 translateY(-2px)', () => {
    const block = layout.slice(layout.indexOf('.app-main .el-card:hover'), layout.indexOf('C1（2.3.4）'))
    expect(block).toContain('box-shadow:')
    expect(block).not.toContain('transform: translateY(-2px)')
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

  it('离开态位移也在 6–8px 区间内', () => {
    const m = /\.page-fade-leave-to\s*\{([^}]*)\}/.exec(layout)
    expect(m, '找不到 page-fade-leave-to').toBeTruthy()
    expect(m[1]).toContain('translateY(-8px)')
  })
})
