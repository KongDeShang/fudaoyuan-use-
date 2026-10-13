import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rankWithTies } from '../src/renderer/src/utils/rankAssign.js'

/**
 * 名次分配（审计 M4）。
 *
 * 这是 `studentRank.js` 与 `zongceRank.js` **共用**的那一份规则：同分并列同名次、
 * 并列之后跳号（1、1、3）。抽出来的理由写在 rankAssign.js 的文件头 ——
 * 同一份规则两处各写一遍会分家，而这个项目已经因为"两处各一份"吃过几次亏
 * （及格线、日期口径、档位表）。
 */

const here = fileURLToPath(new URL('.', import.meta.url))
const read = (rel) => readFileSync(join(here, '..', 'src', 'renderer', 'src', 'utils', rel), 'utf8')

/** 把 Map 转成好断言的形状：`{ 甲: 1, 乙: 1 }` */
const ranks = (scored) => Object.fromEntries(rankWithTies(scored))

describe('rankWithTies：名次分配', () => {
  it('无并列就是 1、2、3', () => {
    expect(ranks([{ n: '甲', v: 90 }, { n: '乙', v: 80 }, { n: '丙', v: 70 }]))
      .toEqual({ 甲: 1, 乙: 2, 丙: 3 })
  })

  it('同分并列同名次，并列之后**跳号**（1、1、3）', () => {
    // 稀疏排名而不是密集排名：能直接读出"前面有几个人"，
    // 而把 90/90/80 写成第 1/第 1/第 2 会让人以为前面只有一个人
    expect(ranks([{ n: '甲', v: 90 }, { n: '乙', v: 90 }, { n: '丙', v: 80 }]))
      .toEqual({ 甲: 1, 乙: 1, 丙: 3 })
  })

  it('三个人同分 → 都是第 1 名，下一个是第 4 名', () => {
    expect(ranks([
      { n: '甲', v: 90 }, { n: '乙', v: 90 }, { n: '丙', v: 90 }, { n: '丁', v: 60 }
    ])).toEqual({ 甲: 1, 乙: 1, 丙: 1, 丁: 4 })
  })

  it('**名次与该数组的顺序无关**（原先谁在前取决于学生表的导入顺序）', () => {
    const people = [{ n: '甲', v: 90 }, { n: '乙', v: 90 }, { n: '丙', v: 80 }]
    const a = ranks(people)
    const b = ranks([people[2], people[1], people[0]])
    expect(a).toEqual(b)
    // 把同分的两个人对调也一样
    expect(ranks([people[1], people[0], people[2]])).toEqual(a)
  })

  it('取值不是有限数的条目**不占名次**（null / NaN / 空字符串都不是"0 分"）', () => {
    expect(ranks([
      { n: '甲', v: 90 },
      { n: '乙', v: null },
      { n: '丙', v: NaN },
      { n: '丁', v: undefined },
      { n: '戊', v: Infinity },
      { n: '己', v: 80 }
    ])).toEqual({ 甲: 1, 己: 2 })
  })

  it('真 0 分要算进去（那是"考了 0 分"，不是"没有数据"）', () => {
    expect(ranks([{ n: '甲', v: 90 }, { n: '乙', v: 0 }])).toEqual({ 甲: 1, 乙: 2 })
  })

  it('同名同学只占**一个**名次：取高分那条，且不把别人挤后一名', () => {
    // 原先那两处只做"不覆盖"，重复项仍然吃掉一个名次序号 ⇒ 乙会被排到第 3 名，
    // 而实际只有甲一个人在他前面
    expect(ranks([{ n: '甲', v: 95 }, { n: '甲', v: 60 }, { n: '乙', v: 70 }]))
      .toEqual({ 甲: 1, 乙: 2 })
    // 高分那条在后面也一样（归并取 max，不看顺序）
    expect(ranks([{ n: '甲', v: 60 }, { n: '甲', v: 95 }, { n: '乙', v: 70 }]))
      .toEqual({ 甲: 1, 乙: 2 })
    // 同名且同分（按姓名查出来的同一份数据）→ 归并成一条，别人不受影响
    expect(ranks([{ n: '甲', v: 88 }, { n: '甲', v: 88 }, { n: '乙', v: 70 }]))
      .toEqual({ 甲: 1, 乙: 2 })
  })

  it('空表 / 非数组 → 空 Map，不抛', () => {
    expect(rankWithTies([]).size).toBe(0)
    expect(rankWithTies(null).size).toBe(0)
    expect(rankWithTies(undefined).size).toBe(0)
    expect(rankWithTies({}).size).toBe(0)
  })

  it('不修改传入的数组（它是调用方的数据，不是我们的草稿纸）', () => {
    const input = [{ n: '甲', v: 60 }, { n: '乙', v: 90 }]
    const copy = JSON.parse(JSON.stringify(input))
    rankWithTies(input)
    expect(input).toEqual(copy)
  })
})

describe('rankWithTies：两个名次模块必须共用它', () => {
  it('studentRank.js / zongceRank.js 都从 rankAssign 取分配器', () => {
    for (const f of ['studentRank.js', 'zongceRank.js']) {
      expect(read(f), `${f} 没有引用共享分配器`).toContain("from './rankAssign'")
    }
  })

  it('两个模块里都不许再出现"排序 + 下标 + 1"式的名次分配', () => {
    for (const f of ['studentRank.js', 'zongceRank.js']) {
      const src = read(f)
      // 老写法的形状：按 v 降序排完再 `set(key, i + 1)`
      expect(src, `${f} 里又手写了一遍名次分配`).not.toMatch(/set\(\s*key\s*,\s*i\s*\+\s*1\s*\)/)
      expect(src, `${f} 里还在手写降序排序`).not.toMatch(/sort\(\(a,\s*b\)\s*=>\s*b\.v\s*-\s*a\.v\)/)
    }
  })
})
