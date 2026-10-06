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
const material = read('views/Material.vue')
const alumni = read('views/Alumni.vue')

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

describe('Material · 空态分两种', () => {
  it('筛空了的说法与"一条都没有"不同，且带上筛的那个分类', () => {
    expect(material).toMatch(/hasFilter \? `没有「\$\{filterCategory\}」分类的素材` : '暂无工作素材'/)
    expect(material).toContain('换个分类看看')
  })

  it('筛空时给的是"清除筛选"，不是把人赶去新增', () => {
    const empty = material.slice(material.indexOf('<EmptyState'), material.indexOf('</EmptyState>'))
    expect(empty).toMatch(/v-if="hasFilter" @click="filterCategory = ''"/)
    expect(empty).toContain('清除筛选')
    // 新增按钮两种情形都留着（想新增也说得通），但不再是唯一出口
    expect(empty).toContain('@click="openAdd"')
  })

  it('判据只看那一个筛选项（材料页只有分类）', () => {
    expect(material).toContain('const hasFilter = computed(() => !!filterCategory.value)')
  })
})

describe('Alumni · 两级空态都要分得开', () => {
  it('卡片层：筛空了 = 清筛选，而不是"去设置归档"', () => {
    const block = alumni.slice(alumni.indexOf('alumni-groups'), alumni.indexOf('<!-- 学生卡片 -->'))
    expect(block).toMatch(/hasFilter \? '没有符合筛选条件的毕业生' : '暂无往届毕业生'/)
    expect(block).toContain('@click="clearFilters"')
    expect(block).toContain("$router.push('/settings')")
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
