// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const h = vi.hoisted(() => ({
  students: {
    '张伟': { id: 's1', name: '张伟', class: '计算机1班', gender: '男', photo: 'data:image/png;base64,AAA' },
    '李娜': { id: 's2', name: '李娜', class: '计算机1班', gender: '女', photo: '' }
  }
}))

vi.mock('../../src/renderer/src/stores/appStore', () => ({
  useAppStore: () => ({
    studentByName: (name) => h.students[name] || null
  })
}))

import AvatarChip from '../../src/renderer/src/components/input/AvatarChip.vue'

describe('AvatarChip：自动使用学生档案里的照片', () => {
  it('调用方不用显式传 photo，也能显示档案照片', () => {
    const w = mount(AvatarChip, { props: { name: '张伟', showInfo: false } })
    expect(w.find('.avatar-chip__photo').attributes('src')).toBe('data:image/png;base64,AAA')
    expect(w.text()).not.toContain('张')
  })

  it('没有照片时才回落到姓氏首字', () => {
    const w = mount(AvatarChip, { props: { name: '李娜', showInfo: false } })
    expect(w.find('.avatar-chip__photo').exists()).toBe(false)
    expect(w.text()).toBe('李')
  })
})
