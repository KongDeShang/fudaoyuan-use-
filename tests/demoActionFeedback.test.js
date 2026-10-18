import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

function fnBody(src, name) {
  const start = src.indexOf(`async function ${name}`)
  if (start < 0) return ''
  const after = src.slice(start + `async function ${name}`.length)
  const next = after.search(/\n(?:async )?function /)
  const end = next < 0 ? after.length : next
  return after.slice(0, end)
}

describe('演示数据操作的反馈与防重复', () => {
  it('首页固定管理块的生成/清除有 busy、finally 复位，并走统一工作流', () => {
    const card = read('src/renderer/src/components/home/DemoWorkspaceCard.vue')
    const gen = fnBody(card, 'generate')
    const clear = fnBody(card, 'clear')
    expect(gen).toContain('demoBusy')
    expect(gen).toContain('generateDemoWorkspace(store)')
    expect(gen).toContain('finally')
    expect(clear).toContain('demoBusy')
    expect(clear).toContain('clearDemoWorkspace(store)')
    expect(clear).toContain('finally')
  })

  it('统一工作流负责成功、取消与失败提示，动态生成器仍按需加载', () => {
    const flow = read('src/renderer/src/utils/demoWorkspaceFlow.js')
    expect(flow).toContain("await import('./demo.js')")
    expect(flow).toContain('ElMessage.error')
    expect(flow).toContain('生成演示数据失败')
    expect(flow).toContain('清除演示数据失败')
  })

  it('命令面板生成/清除仍有 busy 与 finally，且复用同一工作流', () => {
    const palette = read('src/renderer/src/components/CommandPalette.vue')
    const gen = fnBody(palette, 'genDemo')
    const clear = fnBody(palette, 'clearDemo')
    expect(gen).toContain('demoBusy')
    expect(gen).toContain('generateDemoWorkspace')
    expect(gen).toContain('finally')
    expect(clear).toContain('demoBusy')
    expect(clear).toContain('clearDemoWorkspace')
    expect(clear).toContain('finally')
  })

  it('首次引导保留 busy 与 finally，生成动作也复用统一工作流', () => {
    const onboarding = read('src/renderer/src/components/startup/Onboarding.vue')
    expect(onboarding).toContain('demoBusy')
    expect(onboarding).toContain('finally')
    expect(onboarding).toContain('generateDemoWorkspace')
  })
})
