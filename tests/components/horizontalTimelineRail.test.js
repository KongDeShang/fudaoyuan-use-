// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import HorizontalTimelineRail from '../../src/renderer/src/components/common/HorizontalTimelineRail.vue'

const items = [
  { key: '2026-11', label: '2026年11月', count: 5 },
  { key: '2026-10', label: '2026年10月', count: 22 },
  { key: '2026-09', label: '2026年9月', count: 17 }
]

describe('HorizontalTimelineRail', () => {
  it('点击节点和全部入口都通过 v-model 更新选择', async () => {
    const w = mount(HorizontalTimelineRail, {
      props: { items, modelValue: '', allLabel: '全部', ariaLabel: '摸排时间节点' }
    })
    await w.findAll('[role="tab"]')[0].trigger('click')
    expect(w.emitted('update:modelValue')?.[0]).toEqual(['2026-11'])
    expect(w.emitted('activate')?.[0]).toEqual(['2026-11'])
    await w.find('.timeline-rail__all').trigger('click')
    expect(w.emitted('update:modelValue')?.[1]).toEqual([''])
  })

  it('方向键在当前时间线内移动焦点和选择', async () => {
    const w = mount(HorizontalTimelineRail, {
      props: { items, modelValue: '2026-11', ariaLabel: '摸排时间节点' }
    })
    const tabs = w.findAll('[role="tab"]')
    await tabs[0].trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual(['2026-10'])
  })

  it('空数组不渲染轨道', () => {
    const w = mount(HorizontalTimelineRail, { props: { items: [], modelValue: '' } })
    expect(w.find('.timeline-rail').exists()).toBe(false)
  })
})
