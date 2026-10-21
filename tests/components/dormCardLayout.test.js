// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal } from './helpers/mountView.js'

const h = vi.hoisted(() => {
  const students = [
    { id: 's2', name: '李四', studentNo: '20240002', class: '机械1班', gender: '男' },
    { id: 's1', name: '张三', studentNo: '20240001', class: '机械1班', gender: '男' }
  ]
  const byName = new Map(students.map(s => [s.name, s]))
  return {
    state: {
      students,
      dorm: [
        {
          id: 'd1', building: '1号楼', room: '101', capacity: 4,
          members: '李四、张三', leader: '张三', date: '2026-10-20'
        },
        {
          id: 'd2', building: '1号楼', room: '102', capacity: 4,
          members: '李四', date: '2026-10-20'
        }
      ],
      org: [],
      settings: {},
      classList: ['机械1班'],
      classOf: name => byName.get(name)?.class || '',
      studentByName: name => byName.get(name) || null,
      studentLabel: name => {
        const s = byName.get(name)
        return s ? `${s.name} · ${s.class}` : name
      },
      genderOf: name => byName.get(name)?.gender || '',
      markDirty: vi.fn()
    }
  }
})

vi.mock('../../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => h.state
}))

import Dorm from '../../src/renderer/src/views/Dorm.vue'

describe('Dorm 宿舍卡片版式', () => {
  it('每张卡都保留宿舍长行，空值也有固定占位', () => {
    const wrapper = mount(Dorm, { global: appGlobal() })
    const cards = wrapper.findAll('.dorm-card')
    expect(cards).toHaveLength(2)
    expect(cards[0].find('.dorm-card__leader').text()).toContain('张三')
    expect(cards[1].find('.dorm-card__leader').text()).toContain('未设置')
    wrapper.unmount()
  })

  it('宿舍成员默认按学号升序展示', () => {
    const wrapper = mount(Dorm, { global: appGlobal() })
    const firstCardMembers = wrapper.findAll('.dorm-card')[0].findAll('.dorm-member-tag')
    expect(firstCardMembers.map(x => x.text())).toEqual([
      '张三 · 机械1班',
      '李四 · 机械1班'
    ])
    wrapper.unmount()
  })
})
