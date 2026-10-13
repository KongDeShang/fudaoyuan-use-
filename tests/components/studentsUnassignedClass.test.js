// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { appGlobal, installCanvasStub, installElectronApi, makeStoreState } from './helpers/mountView.js'

/**
 * 审计 M18：「未分班」那张卡片点进去必须是**有人的**。
 *
 * 原先是分组用 `s.class || '未分班'`、过滤用 `s.class === filterClass.value` ——
 * 没填班级的学生 `class` 是空串，永远不等于 `'未分班'`，于是点进去看到的是
 * **空列表**，还配着"暂无学生数据 / 去设置导入学生名单"的空态：把"这个分组没匹配上"
 * 说成了"整个库没有学生"，用户照着这句话会去把同一批数据再导一遍。
 *
 * 这里真的挂载 Students.vue（不是读源码），点一下卡片，看学生卡片有没有出现。
 */

// 一个班的学生 + 一个没填班级的学生（真实数据里很常见：名单先导进来，班级后补）
const storeState = makeStoreState({
  students: [
    { id: 's1', name: '张伟', class: '计算机1班', gender: '男', status: '在读' },
    { id: 's2', name: '李娜', class: '', gender: '女', status: '在读' }
  ]
})

vi.mock('../../src/renderer/src/stores/appStore.js', () => ({ useAppStore: () => storeState }))
installElectronApi()
installCanvasStub()

const Students = (await import('../../src/renderer/src/views/Students.vue')).default

function mountStudents () {
  return mount(Students, { global: appGlobal() })
}

describe('学生页：「未分班」分组点得进去（审计 M18）', () => {
  it('班级总览里有一张「未分班」卡片（没填班级的学生自成一档）', async () => {
    const w = mountStudents()
    await w.vm.$nextTick()
    const titles = w.findAll('.class-card').map(c => c.text())
    expect(titles.join('|')).toContain('未分班')
  })

  it('点「未分班」→ 那个没填班级的学生**真的被列出来**', async () => {
    const w = mountStudents()
    await w.vm.$nextTick()

    // 找到写着「未分班」的那张卡片里的按钮/卡片本体并点它
    const card = w.findAll('.class-card').find(c => c.text().includes('未分班'))
    expect(card, '没找到「未分班」卡片').toBeTruthy()
    await card.trigger('click')
    await w.vm.$nextTick()

    const text = w.text()
    // 关键：李娜必须出现（修之前这里是空的）
    expect(text, '「未分班」点进去是空列表').toContain('李娜')
    // 而另一个班的学生不该混进来
    expect(text).not.toContain('张伟')
  })

  it('有学生、只是这一屏没匹配上时，**不说**"整个库没有学生"（那是两回事）', async () => {
    storeState.students = [
      { id: 's2', name: '李娜', class: '', gender: '女', status: '在读' }
    ]
    const w = mountStudents()
    await w.vm.$nextTick()
    // 进「未分班」，再用搜索把它筛空 —— 这就是"名单还在，只是这一屏没人"
    const card = w.findAll('.class-card').find(c => c.text().includes('未分班'))
    expect(card).toBeTruthy()
    await card.trigger('click')
    await w.vm.$nextTick()
    await w.find('input').setValue('查无此人')
    await w.vm.$nextTick()

    const text = w.text()
    expect(text, '指错方向的空态（名单就在库里）').not.toContain('暂无学生数据')
    expect(text).not.toContain('去设置导入学生名单')
    // 而要说清"是这个分组/条件没匹配上"，并给一条回得去的路
    expect(text).toContain('没有符合条件的学生')
    expect(text).toContain('返回班级总览')
  })

  it('整个库真的没有学生时，那句导入引导必须还在（新装用户）', async () => {
    storeState.students = []
    const w = mountStudents()
    await w.vm.$nextTick()
    // 空库落在班级总览视图上，引导语在那里（与我改的那处是同一份措辞的两个位置）
    expect(w.text()).toContain('去设置导入学生名单')
  })
})
