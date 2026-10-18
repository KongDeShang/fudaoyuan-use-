import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const home = read('src/renderer/src/views/Home.vue')
const card = read('src/renderer/src/components/home/DemoWorkspaceCard.vue')

describe('首页固定演示数据管理块', () => {
  it('首页始终挂载独立管理块，顶部欢迎区不再散落按钮或警告横幅', () => {
    expect(home).toContain('<DemoWorkspaceCard ref="demoCardRef" @tour="openTour" />')
    expect(home).toContain("import DemoWorkspaceCard from '../components/home/DemoWorkspaceCard.vue'")
    expect(home).not.toContain('class="demo-banner"')
    expect(home).not.toContain('v-if="!store.students.length"')
    expect(home).not.toContain('async function generateDemo')
    expect(home).not.toContain('async function clearDemo')
  })

  it('管理块固定提供生成与清除两个动作，并说明当前状态', () => {
    expect(card).toContain('演示数据')
    expect(card).toContain('当前为正式工作区，没有演示数据')
    expect(card).toContain('当前包含演示数据，统计和问答可能包含演示记录')
    expect(card).toContain('生成演示数据快速体验')
    expect(card).toContain('清除演示数据')
    expect(card).toContain('当前没有可清除的演示数据')
  })

  it('清除动作只在演示工作区可用，两个动作都走统一流程并防止重复点击', () => {
    expect(card).toContain(':disabled="!demoActive"')
    expect(card).toContain(':loading="demoBusy"')
    expect(card).toContain('generateDemoWorkspace(store)')
    expect(card).toContain('clearDemoWorkspace(store)')
  })

  it('演示工作区可从管理块重新打开演练清单', () => {
    expect(card).toContain("const emit = defineEmits(['tour'])")
    expect(card).toContain("emit('tour')")
    expect(card).toContain('查看演练清单')
    expect(home).toContain('function openTour()')
  })
})
