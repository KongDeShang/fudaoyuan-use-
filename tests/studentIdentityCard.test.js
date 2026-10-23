// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import StudentIdentityCard from '../src/renderer/src/components/student/StudentIdentityCard.vue'

const global = {
  directives: {
    activate: {
      mounted (el, binding) {
        el.tabIndex = 0
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            binding.value ? binding.value() : el.click()
          }
        })
      }
    }
  },
  stubs: {
    AvatarChip: {
      props: ['name', 'gender', 'photo', 'showInfo', 'size'],
      template: '<span class="avatar-stub">{{ name }}</span>'
    }
  }
}

describe('StudentIdentityCard', () => {
  it('学生身份是唯一主标题，元信息合成一行', () => {
    const w = mount(StudentIdentityCard, {
      props: {
        identity: {
          name: '张伟',
          className: '计算机1班',
          studentNo: '202401023',
          gender: '男'
        }
      },
      global
    })
    expect(w.find('.student-identity-card__name').text()).toBe('张伟')
    expect(w.find('.student-identity-card__meta').text()).toContain('计算机1班')
    expect(w.find('.student-identity-card__meta').text()).toContain('202401023')
  })

  it('整卡点击和键盘都只发出一次 open', async () => {
    const w = mount(StudentIdentityCard, {
      props: { identity: { name: '张伟' } },
      global
    })
    await w.find('.student-identity-card').trigger('click')
    await w.find('.student-identity-card').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('open')).toHaveLength(2)
  })

  it('更多操作区域不会冒泡成打开档案', async () => {
    const w = mount(StudentIdentityCard, {
      props: { identity: { name: '张伟' } },
      slots: { actions: '<button class="card-more">⋯</button>' },
      global
    })
    await w.find('.card-more').trigger('click')
    expect(w.emitted('open')).toBeUndefined()
  })
})
