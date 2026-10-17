import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

/**
 * Phase 2 · 2.2：命令面板 / 快捷键帮助 / 学生档案抽屉的加载与失败兜底。
 *
 * 这三个全局浮层都是本地 chunk，正常情况下加载很快；但"很快"不等于"不需要
 * 反馈"——低端磁盘上首次 Ctrl+K 会有一段空白，chunk 因文件缺失或 CSP 被拦时
 * 又会完全静默。这里给三条路径都补上 loading 与 error 兜底，同时守住按需加载。
 */

describe('全局异步浮层的兜底', () => {
  it('三个全局浮层都配了 loading 与 error 兜底', () => {
    const app = read('src/renderer/src/App.vue')
    expect(app).toContain('loadingComponent')
    expect(app).toContain('errorComponent')
  })

  it('加载失败会自动重试，不一次失败就静默', () => {
    const app = read('src/renderer/src/App.vue')
    expect(app).toMatch(/withAutoRetry/)
  })

  it('三个重组件仍按 v-if + 动态 import 挂载，不回首屏', () => {
    const app = read('src/renderer/src/App.vue')
    expect(app).toContain("import('./components/CommandPalette.vue')")
    expect(app).toContain("import('./components/ShortcutHelp.vue')")
    expect(app).toContain("import('./components/student/StudentProfileDrawer.vue')")
    expect(app).not.toContain("import CommandPalette from './components/CommandPalette.vue'")
  })
})
