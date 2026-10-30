import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const home = read('src/renderer/src/views/Home.vue')
const card = read('src/renderer/src/components/home/DemoWorkspaceCard.vue')

describe('首页顶部轻量化', () => {
  it('日期使用一行标题式 M月D日 · 周X，不再渲染 76px 日期方块', () => {
    expect(home).toContain('{{ todayDateStr }}')
    expect(home).toContain('todayDateStr')
    expect(home).not.toContain('home-brief__day')
    expect(home).not.toContain('home-brief__meta')
    expect(home).not.toContain('dateParts')
  })

  it('问候和每日一句降为标题下的轻量文本，顶部不放操作按钮', () => {
    expect(home).toContain('home-brief__head')
    expect(home).toContain('home-brief__greeting')
    expect(home).toContain('home-brief__quote')
    expect(home).toContain('home-brief__by')
    expect(home).not.toContain('home-brief__actions')
  })
})

describe('首次空状态与首屏密度', () => {
  it('空库给出三步导入引导，主动作直达批量导入，演示入口保持次级', () => {
    expect(home).toContain('先把你的工作台搭起来')
    expect(home).toContain('导入学生名单')
    expect(home).toContain('home-onboarding__steps')
    expect(home).toContain('生成演示数据')
    expect(home).toContain('先设置学校与班级')
    expect(home).not.toContain('focusDemoCard')
    // B-2：生成入口移到空态操作行；演示管理卡只在已有演示数据时显示。
    expect(home).toContain('v-if="demoActive"')
    expect(home).not.toContain('!store.students.length || demoActive')
  })

  it('U-8：KPI 两端常驻四卡（0 值也给次级动作），首页班级默认最多 4 个', () => {
    expect(home).toContain('v-for="item in visibleKpiItems"')
    expect(home).toContain('return kpiItems.value')
    expect(home).toContain('myClasses.slice(0, 4)')
    expect(home).toContain('全部班级')
  })

  it('KPI hover 不再上浮，只保留安静的边框/背景反馈', () => {
    expect(home).not.toContain('transform: translateY(-1px)')
    expect(home).toContain('.ws-cap:hover')
    expect(home).toContain('border-color: var(--accent-line)')
  })

  it('快捷操作有一个主操作，其余保持普通权重', () => {
    expect(home).toContain('class="quick-action quick-action--primary"')
  })
})

describe('演练清单已删除', () => {
  it('首页不再挂载清单，演示管理块只保留生成与清除', () => {
    expect(home).not.toContain('DemoTourChecklist')
    expect(home).not.toContain('@tour="openTour"')
    expect(card).not.toContain('查看演练清单')
    expect(card).not.toContain("emit('tour')")
  })
})
