import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const header = readFileSync(new URL('../src/renderer/src/components/layout/AppHeader.vue', import.meta.url), 'utf8')

describe('顶栏演示数据全局角标', () => {
  it('演示数据存在时显示低调角标，点击回首页管理', () => {
    expect(header).toContain("import { hasDemoData } from '../../utils/demoState'")
    expect(header).toContain('const demoActive = computed(() => hasDemoData(store))')
    expect(header).toContain('v-if="demoActive"')
    expect(header).toContain('class="demo-pill"')
    expect(header).toMatch(/>\s*演示\s*<\/button>/)
    expect(header).toContain('aria-label="当前包含演示数据，前往管理"')
    expect(header).toContain("router.push('/home')")
  })

  it('使用浅黄柔色而不是危险红，且角标不参与收缩挤压', () => {
    expect(header).toContain('.demo-pill {')
    expect(header).toContain('var(--warn-soft)')
    expect(header).toContain('var(--warn-line)')
    expect(header).toContain('var(--warn-ink)')
    expect(header).toContain('flex: 0 0 auto')
    expect(header).not.toContain('var(--danger-soft)')
  })
})
