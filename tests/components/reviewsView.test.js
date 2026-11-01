// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { ElementPlus } from 'element-plus'
import { mount } from '@vue/test-utils'
import Reviews from '../../src/renderer/src/views/Reviews.vue'
import { useAppStore } from '../../src/renderer/src/stores/appStore'
import { appGlobal, makeRouter } from './helpers/mountView.js'

let pinia
function seedStore() {
  pinia = createPinia()
  setActivePinia(pinia)
  const store = useAppStore()
  store.reviewRounds = [
    { id: 'rd-1', module: 'honor', title: '2026 励志奖学金评议', className: '机械2401班', reviewDate: '2026-10-10', status: 'reviewed', committeeMembers: [{ name: 'A', role: '组长' }], term: '2026-2027学年第一学期' },
    { id: 'rd-2', module: 'finance', title: '贫困认定评议', className: '机械2401班', reviewDate: '2026-09-20', status: 'draft', committeeMembers: [], term: '' }
  ]
  store.honor = [
    { id: 'h-1', studentName: '张三', title: '国家奖学金', type: '奖学金', roundId: 'rd-1', revision: 1 },
    { id: 'h-2', studentName: '李四', title: '校级三好学生', type: '荣誉', roundId: '', revision: 1 }
  ]
  store.finance = [
    { id: 'f-1', studentName: '王五', type: '助学金', roundId: '', revision: 1 }
  ]
  store.attachments = []
  store.students = [
    { id: 's-1', name: '张三', className: '机械2401班' },
    { id: 's-2', name: '李四', className: '机械2401班' }
  ]
  return store
}

function mountReviews() {
  const g = appGlobal()
  const router = makeRouter()
  router.addRoute({ name: 'ReviewRound', path: '/reviews/:module/:id?', component: { template: '<div />' } })
  g.plugins = [ElementPlus, pinia, router]
  return mount(Reviews, { global: g })
}

describe('Reviews 评议总览页（P-4/Q-7）', () => {
  beforeEach(() => { seedStore() })

  it('不再渲染顶部四张 KPI 卡', () => {
    const w = mountReviews()
    expect(w.find('.rev-kpis').exists()).toBe(false)
    expect(w.text()).not.toContain('材料有缺项')
  })

  it('按评议视图用由上而下的长条时间线渲染批次', () => {
    const w = mountReviews()
    expect(w.find('.review-timeline--vertical').exists()).toBe(true)
    expect(w.find('.review-board__head').exists()).toBe(true)
    const cards = w.findAll('.review-timeline-card')
    expect(cards.length).toBe(2)
    expect(w.text()).toContain('2026 励志奖学金评议')
    expect(w.text()).toContain('贫困认定评议')
    expect(w.text()).toContain('评优')
    expect(w.text()).toContain('资助')
  })

  it('最新评议始终排在最上面，与数据插入顺序无关', () => {
    const store = seedStore()
    store.reviewRounds.reverse()
    const w = mountReviews()
    const cards = w.findAll('.review-timeline-card')
    expect(cards[0].text()).toContain('2026-10-10')
    expect(cards[0].text()).toContain('2026 励志奖学金评议')
    expect(cards[1].text()).toContain('2026-09-20')
  })

  it('把未归入评议的记录作为下一项工作，而不是留成整页空白', () => {
    const w = mountReviews()
    expect(w.find('.review-followup').exists()).toBe(true)
    expect(w.find('.review-followup').text()).toContain('2 条记录尚未关联评议')
    expect(w.find('.review-followup').text()).toContain('评优记录')
  })

  it('点击长条卡片跳转全页路由（不再打开抽屉）', async () => {
    const w = mountReviews()
    const router = w.vm.$router
    const push = vi.spyOn(router, 'push')
    await w.findAll('.review-timeline-card')[0].trigger('click')
    expect(push).toHaveBeenCalled()
    const target = push.mock.calls[0][0]
    expect(target.name).toBe('ReviewRound')
    expect(target.params).toMatchObject({ module: 'honor', id: 'rd-1' })
  })

  it('按班级视图列出班级汇总与未归入', async () => {
    const w = mountReviews()
    const radio = w.find('input[value="classes"]')
    expect(radio.exists()).toBe(true)
    await radio.setValue()
    expect(w.text()).toContain('机械2401班')
    expect(w.text()).toContain('未归入')
  })
})
