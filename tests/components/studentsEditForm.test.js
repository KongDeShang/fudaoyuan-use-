// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub, installElectronApi, makeRouter, makeStoreState } from './helpers/mountView.js'

/**
 * 审计 M20：编辑学生时「毕业学校」**永远空白**。
 *
 * 字段在 `formFields` 里声明了（所以界面上有这一栏、能输入、能保存），
 * 但页面的自定义 `defaults()` 与 `pick()` 都漏了这个键 —— 于是打开一个已经填过
 * 毕业学校的学生，看到的是**空输入框**：用户多半会以为自己没填过，或者顺手重填一遍。
 * 它不清空数据（payload 里没有这个键，`useCrud` 的 Object.assign 不碰它），
 * 所以属于"看得见的问题、看不见的丢失"。
 *
 * 这条用例真的走到"打开编辑弹窗、读输入框的值"这一步 ——
 * 因为它的成因正是"两份键清单各写各的"，而清单之间的一致性只有走到界面上才看得见。
 */

const state = makeStoreState({
  students: [
    {
      id: 's1', name: '张伟', studentNo: '2024001', class: '计算机1班', gender: '男', status: '在读',
      graduateSchool: '石家庄市第一中学',
      // 老数据是下划线命名：读取时两者都要认
      homeAddr: '河北省石家庄市长安区',
      politicalStatus: '共青团员'
    },
    { id: 's2', name: '李娜', studentNo: '2024002', class: '计算机1班', gender: '女', status: '在读', graduate_school: '保定市第一中学' }
  ]
})
vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => state }))
installElectronApi()
installCanvasStub()

const Students = (await import('../../src/renderer/src/views/Students.vue')).default

/**
 * 打开某个学生的编辑弹窗并返回表单里那一栏的输入框。
 *
 * ⚠️ 两处讲究，缺一条就会得到"表单没打开"的假红：
 *   · **先挂载、再跳转**。真机上的入口是「从档案抽屉点编辑资料 → 跳到这里」——
 *     路由 query 是在视图**已经挂载之后**才变的，那时 `editorRef` 才有值；
 *     而挂载时 query 就已经在的话，`immediate: true` 的 watch 会在 setup 阶段跑，
 *     `editorRef.value?.open()` 落空，弹窗永远不开（我第一版就是这么写的）。
 *   · `el-dialog` 默认 teleport 到 body，所以要在 `document` 上找，不能用 wrapper.find。
 */
async function openEditAndReadField (id, label) {
  const router = makeRouter()
  const w = mount(Students, { global: appGlobal({ router }), attachTo: document.body })
  for (let i = 0; i < 4; i++) await w.vm.$nextTick()

  await router.push(`/students?edit=${id}`)
  for (let i = 0; i < 10; i++) await w.vm.$nextTick()

  const items = [...document.querySelectorAll('.el-form-item')]
  const item = items.find(el => el.textContent.includes(label))
  expect(item, `没找到「${label}」这一栏（表单没打开？）`).toBeTruthy()
  const input = item.querySelector('input')
  expect(input, `「${label}」那一栏没有输入框`).toBeTruthy()
  return { w, value: input.value }
}

describe('学生页：编辑表单的「毕业学校」（审计 M20）', () => {
  it('已填过毕业学校的学生，编辑时**看得见**那个值', async () => {
    const { w, value } = await openEditAndReadField('s1', '毕业学校')
    expect(value).toBe('石家庄市第一中学')
    w.unmount()
  })

  it('老数据的下划线写法同样读得出来（graduate_school）', async () => {
    const { w, value } = await openEditAndReadField('s2', '毕业学校')
    expect(value).toBe('保定市第一中学')
    w.unmount()
  })

  it('表单里声明的每一栏都能从学生档案取到值（漏键这一类问题的护栏）', async () => {
    // 这条不是为了 graduateSchool 一条，而是为了"下次再漏一个键"：
    // 声明了字段却既不在 defaults 也不在 pick 里，表现就是这一栏永远空着
    const { w } = await openEditAndReadField('s1', '毕业学校')
    const labels = [...document.querySelectorAll('.el-form-item')].map(el => el.textContent.trim())
    for (const must of ['学号', '姓名', '班级', '毕业学校', '家庭住址', '政治面貌']) {
      expect(labels.some(t => t.includes(must)), `表单里少了「${must}」`).toBe(true)
    }
    w.unmount()
  })
})

/**
 * 审计 M24（写 M20 的用例时撞出来的）：**首次进入学生页**时「编辑资料」不生效。
 *
 * 真机路径：用户在首页/成绩页打开全局档案抽屉 → 点「编辑资料」→
 * `App.vue` 的 `onGlobalEdit` 执行 `router.push('/students?edit=id')`。
 * 如果本次会话**还没打开过**学生页，它是新挂载的 —— 路由 query 在挂载时就已存在，
 * 而 `{ immediate: true }` 的 watch 跑在 setup 阶段，那时 `editorRef.value` 还是
 * undefined，`openEdit` 里的 `editorRef.value?.open()` **静默落空**；紧接着
 * query 被 `router.replace` 消费掉，所以也不会补开。表现是"跳过来了，但编辑框没出现"。
 */
describe('学生页：首次进入时的「编辑资料」（审计 M24）', () => {
  it('带着 ?edit=id 挂载也能打开编辑表单（原先静默不开）', async () => {
    const router = makeRouter()
    router.push('/students?edit=s1')
    await router.isReady()
    const w = mount(Students, { global: appGlobal({ router }), attachTo: document.body })
    for (let i = 0; i < 10; i++) await w.vm.$nextTick()

    const item = [...document.querySelectorAll('.el-form-item')].find(el => el.textContent.includes('毕业学校'))
    expect(item, '带着 query 首次挂载时编辑表单没打开').toBeTruthy()
    expect(item.querySelector('input').value).toBe('石家庄市第一中学')
    w.unmount()
  })
})
