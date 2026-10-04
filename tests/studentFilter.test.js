import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 模块 1a：学生档案筛选 / 列表查询。
 *
 * 改之前「学生」只答在册人数与班级概况（buildOverview）；这一批新增学生档案
 * 筛选意图 —— 按籍贯 / 民族 / 政治面貌 / 宿舍 / 关注等级 / 贫困等级 / 班委职务 /
 * 班级 / 性别筛出学生名单与人数，并支持按班级分组视角。
 *
 * 三条约定与 queryFilters 同源：
 *   ① 只认真正有把握的说法（抽不出来不猜）；
 *   ② 抽出来的条件要能回显（"符合「籍贯 云南」"）；
 *   ③ 筛完一条不剩必须说"筛完没有记录"，与"本来就没数据"区分开。
 */

describe('① 学生档案筛选：属性条件作用到名单与人数', () => {
  it('籍贯：云南籍学生（数据驱动词表）', () => {
    const store = makeStore()
    const a = answerQuestion('云南籍的学生有几个', store)
    // 假 store 4 人全是 云南·X
    expect(a.plain).toContain('符合「籍贯 云南」的学生有 4 名')
  })

  it('籍贯 + 性别：两个条件是与', () => {
    const store = makeStore()
    const a = answerQuestion('云南籍的女生有几个', store)
    expect(a.plain).toContain('符合「性别 女 · 籍贯 云南」的学生有 2 名')
  })

  it('民族：彝族学生', () => {
    const store = makeStore()
    const a = answerQuestion('彝族的学生有几个', store)
    expect(a.plain).toContain('符合「民族 彝族」的学生有 1 名')
    expect(a.plain).toContain('李四')
  })

  it('政治面貌：中共党员学生', () => {
    const store = makeStore()
    const a = answerQuestion('中共党员的学生有谁', store)
    expect(a.plain).toContain('符合「政治面貌 中共党员」的学生有 1 名')
    expect(a.plain).toContain('丁一')
  })

  it('政治面貌短词：团员也能筛（数据值是共青团员）', () => {
    const store = makeStore()
    const a = answerQuestion('团员的学生有几个', store)
    expect(a.plain).toContain('符合「政治面貌 团员」的学生有 2 名')
  })

  it('关注等级：只说「重点关注」→ 归 focus 域（重点学生列表 + L 分级）', () => {
    const store = makeStore()
    const a = answerQuestion('重点关注的学生有谁', store)
    expect(a.id).toBe('focus')
    expect(a.plain).toContain('重点关注共 3 人')
    expect(a.plain).toContain('一级关注')
  })

  it('关注等级：L1 精确到级', () => {
    const store = makeStore()
    const a = answerQuestion('L1重点关注的学生有哪些', store)
    expect(a.plain).toContain('关注等级 L1')
    expect(a.plain).toContain('1 名')
    expect(a.plain).toContain('张伟')
  })

  it('班委职务：团支书', () => {
    const store = makeStore()
    const a = answerQuestion('团支书有谁', store)
    expect(a.plain).toContain('职务 团支书')
    expect(a.plain).toContain('1 名')
    expect(a.plain).toContain('丁一')
  })

  it('宿舍楼：2号楼', () => {
    const store = makeStore()
    const a = answerQuestion('2号楼的学生有哪些', store)
    expect(a.plain).toContain('宿舍 2号楼')
    expect(a.plain).toContain('2 名')
  })

  it('班级 + 性别组合', () => {
    const store = makeStore()
    const a = answerQuestion('计算机1班的男生', store)
    expect(a.plain).toContain('符合「班级 计算机1班 · 性别 男」的学生有 2 名')
    expect(a.plain).toContain('张伟')
  })

  it('筛完一条不剩：计算机2班的党员', () => {
    const store = makeStore()
    const a = answerQuestion('计算机2班的党员', store)
    expect(a.plain).toContain('筛完没有记录')
  })
})

describe('② 学生筛选与别的域的分工', () => {
  it('「有多少党员」没有学生语境 → 落党团记录，不落学生筛选', () => {
    const store = makeStore()
    const a = answerQuestion('有多少党员', store)
    expect(a.plain).not.toContain('符合「政治面貌 党员」')
    expect(a.plain).toContain('党团发展')
  })

  it('「班里有多少团员」有语境 → 按学生档案政治面貌答', () => {
    const store = makeStore()
    const a = answerQuestion('班里有多少团员', store)
    expect(a.plain).toContain('符合「政治面貌 团员」的学生有 2 名')
  })
})

describe('③ 名单与分组形态', () => {
  it('名单 ≤10 个全列，更多只列前 10 + 收尾', () => {
    const big = makeStore()
    big.students = Array.from({ length: 12 }, (_, i) => ({
      id: 'x' + i, name: '学生' + (i + 1), class: '计算机1班', gender: '男',
      nation: '汉族', politicalStatus: '共青团员', hometown: '云南·昆明'
    }))
    const a = answerQuestion('计算机1班的学生有哪些', big)
    expect(a.plain).toContain('符合「班级 计算机1班」的学生有 12 名')
    expect(a.plain).toContain('学生10')
    expect(a.plain).toContain('另有 2 人')
  })

  it('分组视角：云南籍学生按班级分组', () => {
    const store = makeStore()
    const a = answerQuestion('云南籍的学生按班级分组', store)
    expect(a.shapeMode).toBe('group')
    expect(a.plain).toContain('计算机1班')
  })

  it('否定：不是计算机1班的女生 → 反向筛选，回显带「非」', () => {
    const store = makeStore()
    const a = answerQuestion('不是计算机1班的女生有几个', store)
    expect(a.plain).toContain('筛选条件：班级 非计算机1班 · 性别 女')
    expect(a.plain).toContain('学生有')
    // 计算机2班两位女生（李四/王芳）都应命中
    expect(a.plain).toContain('李四')
    expect(a.plain).toContain('王芳')
  })
})
