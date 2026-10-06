import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 交互收口（审查 D6）里那几处**只在模板/组合式函数里**能改的地方。
 *
 * node 环境没有 DOM，`.vue` 只能按源码核 —— 所以这里核的是"接线"而不是"渲染"：
 * 该出现的入口在不在、判据是不是同一份、旧写法有没有回来。
 * 每条断言都对着界面上一种**具体样子**，不是对着变量名。
 */

const read = (p) => readFileSync(new URL(`../src/renderer/src/${p}`, import.meta.url), 'utf8')

const party = read('views/Party.vue')
const alumni = read('views/Alumni.vue')
const settings = read('views/Settings.vue')

describe('Party · 历史记录要能改', () => {
  // 列表 `latestOf` 只留每名学生的最新一条（当前阶段），所以"录错的那条"
  // 多半只出现在阶段时间线抽屉里。抽屉里没有入口 = 那条记录永远改不掉：
  // 页面上根本找不到它。
  const drawer = party.slice(
    party.indexOf('<!-- 学生阶段时间线抽屉 -->'),
    party.indexOf('</el-drawer>', party.indexOf('<!-- 学生阶段时间线抽屉 -->'))
  )

  it('时间线每一条都能编辑、能删除', () => {
    expect(drawer).toContain('studentTimeline')
    expect(drawer).toMatch(/@click="openEdit\(r\)"/)
    expect(drawer).toMatch(/@click="confirmDelete\(r\)"/)
    // 传的是这一条（r），不是画在别处的当前记录
    expect(drawer).toMatch(/v-for="r in studentTimeline"/)
  })

  it('那两个入口是 useCrud 给的（确认文案点名对象 + 可撤销），不是另写一套', () => {
    expect(party).toMatch(/const \{[^}]*openEdit[^}]*confirmDelete[^}]*\} = useCrud\(store, \{/)
    expect(party).toContain("collection: 'party'")
    expect(party).toContain("subject: '党团记录'")
  })

  it('抽屉列的是**全部**记录，不能也被 latestOf 收成一条', () => {
    const tl = party.slice(party.indexOf('const studentTimeline'), party.indexOf('function openTimeline'))
    expect(tl).toContain('store.party')
    expect(tl).not.toContain('latestOf')
  })

  it('操作按钮那一行有样式（否则会挤在阶段徽标后面看不见）', () => {
    expect(party).toMatch(/\.honor-tl-actions \{[^}]*margin-left: auto/)
  })
})

// Material 的空态断言随栏目一起删了（2026-10-06 撤掉「工作素材」「学习助手」）。

describe('Alumni · 两级空态都要分得开', () => {
  it('卡片层：筛空了 = 清筛选；库里空 = 就地开归档弹窗，不跳去设置页', () => {
    const block = alumni.slice(alumni.indexOf('alumni-groups'), alumni.indexOf('<!-- 学生卡片 -->'))
    expect(block).toMatch(/hasFilter \? '没有符合筛选条件的毕业生' : '暂无往届毕业生'/)
    expect(block).toContain('@click="clearFilters"')
    // 归档入口 2026-10-06 从设置页搬进本页：空态按钮开的是弹窗，不再是路由跳转
    expect(block).not.toContain("$router.push('/settings')")
    expect(block).toContain('@click="archiveVisible = true"')
  })

  it('钻取层：搜索词把人都筛掉时，不能写成"该班级暂无毕业生"', () => {
    expect(alumni).toMatch(/searching \? '该班级没有匹配的学生' : '该班级暂无毕业生'/)
    expect(alumni).toMatch(/v-if="searching" @click="search = ''"/)
  })

  it('两个判据与一次清空都是同一份', () => {
    expect(alumni).toContain('const searching = computed(() => !!search.value.trim())')
    expect(alumni).toContain('const hasFilter = computed(() => !!filterBatch.value || searching.value)')
    const fn = alumni.slice(alumni.indexOf('function clearFilters'), alumni.indexOf('const groups'))
    expect(fn).toContain("filterBatch.value = ''")
    expect(fn).toContain("search.value = ''")
  })
})

describe('毕业归档 · 入口在往届毕业生页，设置页不再有', () => {
  it('顶部有归档按钮，弹窗挂在根 div 里', () => {
    expect(alumni).toContain('archiveVisible = true')
    expect(alumni).toContain('<GraduateArchiveDialog v-model="archiveVisible" />')
    // 弹窗必须紧挨着根 .alumni-view 的收尾（即**在根节点内部**）：挂到根外面就是
    // 多根视图，<transition mode="out-in"> 的离开动画永不结束，切页后内容区只剩
    // 空白 —— 首页 2026-10-06 刚踩过。tests/singleRootViews.test.js 也守这条。
    expect(alumni).toMatch(/<GraduateArchiveDialog v-model="archiveVisible" \/>\s*<\/div>\s*<\/template>/)
  })

  it('归档弹窗持有那套表单与唯一的写入口，不再各写一份', () => {
    const dialog = read('components/student/GraduateArchiveDialog.vue')
    expect(dialog).toContain('store.graduateStudents(')
    expect(dialog).toContain('毕业届别')
    expect(dialog).toContain('确认毕业并归档')
  })

  it('归档成功就收起来，关掉时清空上一次的勾选', () => {
    // 这两条是"从常驻的卡变成弹窗"才有的新要求：卡一直摆在页面上，
    // 表单里的勾选是可见的；弹窗默认收起折叠面板，上一次的勾选看不见，
    // 留着它下次点确认会连上一轮挑的班一起归掉。
    const dialog = read('components/student/GraduateArchiveDialog.vue')
    expect(dialog).toMatch(/ElMessage\.success[\s\S]{0,120}emit\('update:modelValue', false\)/)
    expect(dialog).toMatch(/@close="reset"/)
    expect(dialog).toMatch(/function reset\(\) \{\s*classes\.value = \[\]\s*batch\.value = ''/)
  })

  it('设置页那张卡与它的脚本都删干净了（否则会有两个入口、两处文案）', () => {
    // 只断言"接线"没了 —— 页面上留着一条指路注释是好事，不该被这条挡住。
    expect(settings).not.toContain('confirmGraduate')
    expect(settings).not.toContain('graduateClasses')
    expect(settings).not.toContain('graduateBatch')
    expect(settings).not.toContain('🎓 毕业归档')
  })
})
