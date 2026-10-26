// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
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
  g.plugins = [ElementPlus, pinia, makeRouter()]
  return mount(Reviews, { global: g })
}

describe('Reviews 评议总览页（C3）', () => {
  beforeEach(() => { seedStore() })

  it('KPI 与按评议列表渲染批次', () => {
    const w = mountReviews()
    expect(w.text()).toContain('评议批次')
    expect(w.text()).toContain('2026 励志奖学金评议')
    expect(w.text()).toContain('贫困认定评议')
    expect(w.text()).toContain('评优')
    expect(w.text()).toContain('资助')
  })

  it('未归入评议 bucket 统计正确', () => {
    const w = mountReviews()
    expect(w.text()).toContain('未归入评议的记录')
    // KPI 数字：未归入 h-2 + f-1 = 2
    const kpi = w.find('.rev-kpi--warn')
    expect(kpi.text()).toContain('2')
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

