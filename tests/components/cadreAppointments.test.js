// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import { mount } from '@vue/test-utils'
import CadreAppointments from '../../src/renderer/src/views/CadreAppointments.vue'
import { useAppStore } from '../../src/renderer/src/stores/appStore'
import { appGlobal, makeRouter, installCanvasStub } from './helpers/mountView.js'

function seedStore({ withAccount = false } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useAppStore()
  store.students = [
    { id: 's1', name: '张伟', studentNo: '2024001', class: '机械2401班', gender: '男', phone: '13800000000' },
    { id: 's2', name: '李四', studentNo: '2024002', class: '机械2401班', gender: '女' }
  ]
  store.settings = {
    userName: '王老师',
    cadreAccounts: {
      version: 1,
      updatedAt: '',
      accounts: withAccount
        ? [{
            id: 'ca_1_2024001',
            studentNo: '2024001',
            name: '张伟',
            className: '机械2401班',
            position: '班长',
            organization: '班委会',
            status: 'active',
            mustChangePassword: true,
            assignedAt: '2026-12-02T08:00:00.000Z',
            credential: null
          }]
        : []
    }
  }
  return { store, pinia }
}

async function mountView(pinia) {
  const global = appGlobal()
  global.plugins = [ElementPlus, pinia, makeRouter()]
  const wrapper = mount(CadreAppointments, { global, attachTo: document.body })
  // onMounted 里的窄屏判断与 el-table 的行渲染都在首次 flush 之后
  await wrapper.vm.$nextTick()
  await wrapper.vm.$nextTick()
  return wrapper
}

let originalMatchMedia

beforeEach(() => {
  originalMatchMedia = window.matchMedia
  // Element Plus 的表格要读容器尺寸才会渲染行；jsdom 默认 0，必须补上。
  installCanvasStub()
})

afterEach(() => {
  window.matchMedia = originalMatchMedia
  document.body.innerHTML = ''
})

describe('班干部管理：点学生 → 学生资料视图', () => {
  it('点击学生行切换到资料视图，指定入口就在首屏', async () => {
    const { pinia } = seedStore()
    const wrapper = await mountView(pinia)

    // 列表态：明确写着「查看资料 · 指定」，不是藏在表格最右边的一个小链接
    expect(wrapper.text()).toContain('查看资料 · 指定')

    await wrapper.find('.cadre-table--clickable .el-table__row').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('返回学生名单')
    expect(wrapper.text()).toContain('班干部身份')
    expect(wrapper.text()).toContain('尚未指定为班干部')
    expect(wrapper.text()).toContain('指定为班干部')
    // 资料字段跟着切换
    expect(wrapper.text()).toContain('13800000000')
    // 名单和账号表不再同时占满页面
    expect(wrapper.find('.cadre-table--clickable').exists()).toBe(false)
  })

  it('已指定的学生点进去能调整职务、重置密码、停用，不用滚到底部账号表', async () => {
    const { pinia } = seedStore({ withAccount: true })
    const wrapper = await mountView(pinia)

    await wrapper.find('.cadre-table--clickable .el-table__row').trigger('click')
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('班长')
    expect(wrapper.text()).toContain('登录账号 2024001')
    expect(wrapper.text()).toContain('编辑组织与职务')
    expect(wrapper.text()).toContain('重置初始密码')
    expect(wrapper.text()).toContain('停用账号')
  })

  it('返回学生名单后保留班级与搜索词，不丢上下文', async () => {
    const { pinia } = seedStore()
    const wrapper = await mountView(pinia)

    const studentSearch = wrapper.findAll('.cadre-panel__search input')[1]
    await studentSearch.setValue('张伟')
    await wrapper.find('.cadre-table--clickable .el-table__row').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('返回学生名单')

    await wrapper.find('.cadre-detail__back').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.cadre-table--clickable').exists()).toBe(true)
    expect(wrapper.findAll('.cadre-panel__search input')[1].element.value).toBe('张伟')
  })

  it('新增班干部弹窗：组织自动等于所选班级，无需输入；未选职务时保存被拦下', async () => {
    const { pinia, store } = seedStore()
    const wrapper = await mountView(pinia)

    const addButton = wrapper.findAll('button').find((btn) => btn.text().includes('新增班干部'))
    expect(addButton).toBeTruthy()
    await addButton.trigger('click')
    await wrapper.vm.$nextTick()

    // 弹窗内容 teleport 到 body：组织只展示、不让填，自动等于班级
    const bodyText = document.body.textContent || ''
    expect(bodyText).toContain('所属组织')
    expect(bodyText).toContain('自动带出')
    expect(bodyText).not.toContain('选择组织')
    expect(wrapper.vm.identityClass).toBe('机械2401班')

    // 不选学生/职务直接保存：给出明确校验，不写入任何账号
    const save = [...document.body.querySelectorAll('button')].find((btn) => btn.textContent.trim() === '保存')
    expect(save).toBeTruthy()
    save.click()
    await wrapper.vm.$nextTick()
    expect(document.body.textContent).toContain('请选择或填写班干部职务')
    expect(store.settings.cadreAccounts.accounts.length).toBe(0)

    // 选班级 + 学生 + 职务后保存：组织自动写成班级名，全程没有组织输入框
    // jsdom 没有 WebCrypto.subtle，派生初始密码时换上 Node 的 webcrypto
    const { webcrypto } = await import('node:crypto')
    const savedCrypto = globalThis.crypto
    Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
    try {
      wrapper.vm.identityStudentKeys = ['s1']
      wrapper.vm.identityPosition = '班长'
      await wrapper.vm.submitIdentity()
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: savedCrypto, configurable: true })
    }
    expect(wrapper.vm.identityError).toBe('')
    const accounts = store.settings.cadreAccounts.accounts
    expect(accounts.length).toBe(1)
    expect(accounts[0].organization).toBe('机械2401班')
    expect(accounts[0].position).toBe('班长')
  })

  it('指定已有身份的学生：班级自动跳到他的班并带出现有职务，组织跟随班级', async () => {
    const { pinia } = seedStore({ withAccount: true })
    const wrapper = await mountView(pinia)

    // 勾选已有身份的张伟，批量指定入口打开弹窗
    const checkbox = wrapper.find('.cadre-table--clickable .el-table__row .el-checkbox')
    await checkbox.trigger('click')
    await wrapper.vm.$nextTick()

    const assignButton = wrapper.findAll('button').find((btn) => btn.text().includes('指定班干部'))
    expect(assignButton).toBeTruthy()
    await assignButton.trigger('click')
    await wrapper.vm.$nextTick()

    // 组织 = 他的班级（自动带出），职务 = 他现有的职务
    expect(wrapper.vm.identityClass).toBe('机械2401班')
    expect(wrapper.vm.identityOrgDisplay).toBe('机械2401班')
    expect(wrapper.vm.identityPosition).toBe('班长')
  })

  it('窄屏改用卡片列表，点卡片同样进入资料视图', async () => {
    window.matchMedia = () => ({
      matches: true,
      media: '(max-width: 720px)',
      addEventListener: () => {},
      removeEventListener: () => {}
    })
    const { pinia } = seedStore()
    const wrapper = await mountView(pinia)

    const cards = wrapper.findAll('.cadre-student-card')
    expect(cards.length).toBe(2)
    expect(cards[0].text()).toContain('去指定')

    await cards[0].trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('尚未指定为班干部')
    expect(wrapper.text()).toContain('指定为班干部')
  })
})
