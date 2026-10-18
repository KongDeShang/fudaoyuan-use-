import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const home = read('src/renderer/src/views/Home.vue')
const card = read('src/renderer/src/components/home/DemoWorkspaceCard.vue')
const checklist = read('src/renderer/src/components/home/DemoTourChecklist.vue')

describe('首页顶部轻量化', () => {
  it('日期使用一行标题式 M月D日 · 周X，不再渲染 76px 日期方块', () => {
    expect(home).toContain('{{ todayDateStr }}')
    expect(home).toContain('todayDateStr')
    expect(home).not.toContain('home-brief__day')
    expect(home).not.toContain('home-brief__meta')
    expect(home).not.toContain('dateParts')
  })

  it('问候和每日一句降为标题下的轻量文本，顶部不放操作按钮', () => {
    expect(home).toContain('home-brief__greeting')
    expect(home).toContain('home-brief__quote')
    expect(home).toContain('home-brief__by')
    expect(home).not.toContain('home-brief__actions')
  })
})

describe('首次空状态两条路径', () => {
  it('保留三步辅助说明，同时把正式导入和先体验做成两个明确动作', () => {
    expect(home).toContain('还没有学生档案')
    expect(home).toContain('导入正式名单')
    expect(home).toContain('先用演示数据快速体验')
    expect(home).toMatch(/① 填学校与班级/)
    expect(home).toMatch(/② 下载模板/)
    expect(home).toMatch(/③ 导入名单/)
    expect(home).toContain('focusDemoCard')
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

describe('演示演练清单', () => {
  it('首页挂载清单，管理块可重新打开它，工作总结由首页面板承接', () => {
    expect(home).toContain('<DemoTourChecklist')
    expect(home).toContain('@tour="openTour"')
    expect(home).toContain('@summary="workSummaryVisible = true"')
    expect(card).toContain("emit('tour')")
    expect(card).toContain('查看演练清单')
  })

  it('包含六个两分钟体验步骤，并能定位画像、任务、预警、AI 和清除动作', () => {
    expect(checklist).toContain('查看一名学生的完整画像')
    expect(checklist).toContain('查看本周任务和学期安排')
    expect(checklist).toContain('查看学业预警')
    expect(checklist).toContain('本月哪些学生需要重点关注？')
    expect(checklist).toContain('生成一份工作总结')
    expect(checklist).toContain('清除演示数据')
    expect(checklist).toContain("path: '/students'")
    expect(checklist).toContain("profile: studentId")
    expect(checklist).toContain("path: '/tasks'")
    expect(checklist).toContain("path: '/warnhelp'")
    expect(checklist).toContain("path: '/ai'")
    expect(checklist).toContain('ask: DEMO_QUESTION')
    expect(checklist).toContain("emit('summary')")
    expect(checklist).toContain('clearDemoWorkspace(store)')
  })

  it('只在演示数据存在且未关闭时出现，完成和关闭状态写入 settings.demoGuide', () => {
    expect(checklist).toContain('v-if="visible"')
    expect(checklist).toContain('hasDemoData(store)')
    expect(checklist).toContain('completeDemoGuideStep')
    expect(checklist).toContain('dismissDemoGuide')
    expect(checklist).toContain("store.markDirty('settings')")
    expect(checklist).toContain('defineExpose({ open })')
  })
})
