import { describe, it, expect } from 'vitest'
import {
  filterBy, groupBy, topN, compare, joinStudent, trend,
  sumBy, avgBy, rate
} from '../src/renderer/src/utils/ai/query.js'

/**
 * 查询原语的边界行为。
 *
 * 这组用例的重点**不是**"能算对 3+5"，而是三条硬约定：
 *   1. 算不出来返回 null，绝不返回 NaN / Infinity（0 条记录的平均分是"没有数据"）；
 *   2. 取不到值的记录不静默消失（分组归入「（未填）」，排名按规则排除）；
 *   3. 输出顺序确定（否则同样的数据每次跑出不同顺序，测试和界面都没法依赖）。
 */

describe('sumBy / avgBy / rate', () => {
  const rows = [{ v: 0 }, { v: 10 }, { v: 20 }, { v: null }, { v: '30' }, {}]

  it('sumBy 只累加真正的有限数值，字符串不当数字用', () => {
    expect(sumBy(rows, 'v')).toBe(30)      // 0+10+20；'30'/null/undefined 都不算
    expect(sumBy([], 'v')).toBeNull()
    expect(sumBy([{ v: 'x' }], 'v')).toBeNull()
  })

  it('avgBy 没有可用值时返回 null，而不是 NaN', () => {
    expect(avgBy(rows, 'v')).toBe(10)
    expect(avgBy([], 'v')).toBeNull()
    // 这条是那个「平均分 1.87e+98」的同族：空集合算平均绝不能吐出数字
    const e = avgBy([], 'v')
    expect(Number.isNaN(e)).toBe(false)
    expect(e).toBeNull()
  })

  it('rate 返回百分数；分母为 0 时返回 null 而不是 0% 或 Infinity', () => {
    expect(rate(3, 4)).toBe(75)
    expect(rate(0, 4)).toBe(0)
    // "0/0" 是"没有数据"。返回 0 会被念成"完成率为零"，那是编出来的结论。
    expect(rate(0, 0)).toBeNull()
    expect(rate(5, null)).toBeNull()
  })

  it('支持 a.b 路径与取数函数两种形态', () => {
    const nested = [{ s: { n: 5 } }, { s: { n: 7 } }]
    expect(sumBy(nested, 's.n')).toBe(12)
    expect(sumBy(nested, x => x.s.n)).toBe(12)
  })
})

describe('filterBy', () => {
  it('按谓词筛选；谓词非法时原样返回副本', () => {
    const src = [1, 2, 3, 4]
    expect(filterBy(src, x => x % 2 === 0)).toEqual([2, 4])
    expect(filterBy(src, null)).toEqual(src)
    expect(filterBy(src, null)).not.toBe(src) // 副本，改它不该动到入参
  })
})

describe('groupBy', () => {
  const rows = [
    { cls: 'B班', n: 1 }, { cls: 'A班', n: 2 }, { cls: 'A班', n: 3 },
    { cls: '', n: 4 }, { n: 5 }
  ]

  it('按 key 升序分组，默认取条数', () => {
    const g = groupBy(rows, 'cls')
    expect(g.map(x => x.key)).toEqual(['A班', 'B班', '（未填）'])
    expect(g.find(x => x.key === 'A班').value).toBe(2)
  })

  it('取不到分组值的记录归入「（未填）」而不是被丢掉', () => {
    // 丢掉会让各组之和小于总数，"还有 2 条去哪了"是最难排查的一类问题
    const g = groupBy(rows, 'cls')
    expect(g.reduce((a, x) => a + x.items.length, 0)).toBe(rows.length)
  })

  it('可以自定义聚合', () => {
    const g = groupBy(rows, 'cls', items => sumBy(items, 'n'))
    expect(g.find(x => x.key === 'A班').value).toBe(5)
  })
})

describe('topN', () => {
  const rows = [
    { name: '甲', gpa: 2.5 }, { name: '乙', gpa: 3.9 }, { name: '丙', gpa: 1.2 },
    { name: '丁' }, { name: '戊', gpa: null }
  ]

  it('默认降序取前 n，并带上参与排序的值', () => {
    const t = topN(rows, 'gpa', 2)
    expect(t.map(x => x.item.name)).toEqual(['乙', '甲'])
    expect(t[0].value).toBe(3.9)
  })

  it('asc 取最低的', () => {
    expect(topN(rows, 'gpa', 1, 'asc').map(x => x.item.name)).toEqual(['丙'])
  })

  it('取不到数值的项被排除 —— 它们既不能算最高也不能算最低', () => {
    // 丁/戊没有可用 gpa。混进来会挤掉真正该上榜的人。
    const all = topN(rows, 'gpa', 99)
    expect(all.map(x => x.item.name)).toEqual(['乙', '甲', '丙'])
  })
})

describe('compare', () => {
  it('正常比较：给差值、百分数与方向', () => {
    const c = compare(12, 10)
    expect(c).toMatchObject({ a: 12, b: 10, abs: 2, dir: 'up' })
    expect(c.pct).toBeCloseTo(20)
  })

  it('**缺失不当 0**：只有一边有值时不给方向', () => {
    // 把"上月没有记录"算成 0，会得出"本月暴涨 100%"——那是编出来的结论
    const c = compare(12, null)
    expect(c.dir).toBe('na')
    expect(c.abs).toBeNull()
    expect(c.pct).toBeNull()
    expect(c.a).toBe(12)
  })

  it('两边都没有值 → 整个比较不成立', () => {
    expect(compare(null, null)).toBeNull()
    expect(compare(undefined, 'x')).toBeNull()
  })

  it('基数为 0 时不给百分比（避免 Infinity%）', () => {
    const c = compare(5, 0)
    expect(c.abs).toBe(5)
    expect(c.pct).toBeNull()
    expect(c.dir).toBe('up')
  })
})

describe('joinStudent', () => {
  const students = [
    { id: 's1', name: '张三', cls: 'A' },
    { id: 's2', name: '李四', cls: 'B' },
    { id: 's3', name: '王五', cls: 'A' },
    { id: 's4', name: '王五', cls: 'C' } // 重名
  ]

  it('优先按 studentId 关联（改了名也还能对上）', () => {
    const rows = [{ studentId: 's2', studentName: '李四（已改名）' }]
    expect(joinStudent(rows, students)[0].student.cls).toBe('B')
  })

  it('没有 id 时按姓名，唯一命中即关联', () => {
    expect(joinStudent([{ studentName: '张三' }], students)[0].student.id).toBe('s1')
  })

  it('重名时**不关联**并标记 ambiguous —— 宁可不关联也不能挑错人', () => {
    const r = joinStudent([{ studentName: '王五' }], students)[0]
    expect(r.student).toBeNull()
    expect(r.ambiguous).toBe(true)
  })

  it('关联不到就是 null，不算错', () => {
    const r = joinStudent([{ studentName: '赵六' }], students)[0]
    expect(r.student).toBeNull()
    expect(r.ambiguous).toBe(false)
  })

  it('可以只用指定字段关联', () => {
    const students2 = [{ id: 's1', name: '甲' }, { id: 's2', name: '乙' }]
    const r = joinStudent([{ who: 's2' }], students2, 'who')[0]
    expect(r.student.name).toBe('乙')
  })
})

describe('trend', () => {
  const now = new Date('2026-03-15T10:00:00')

  it('按月分桶，返回连续的桶且**保留空桶**', () => {
    const rows = [
      { date: '2026-03-02' }, { date: '2026-03-09' },
      { date: '2026-01-20' }
    ]
    const t = trend(rows, 'date', { buckets: 3, unit: 'month', now })
    expect(t.map(x => x.bucket)).toEqual(['2026-01', '2026-02', '2026-03'])
    // 2026-02 一条记录都没有，但这一格必须存在 ——
    // 手写实现最常见的错就是把它省掉，"上个月 0 次"于是凭空消失
    expect(t.map(x => x.count)).toEqual([1, 0, 2])
  })

  it('按日分桶', () => {
    const t = trend([{ date: '2026-03-15' }], 'date', { buckets: 2, unit: 'day', now })
    expect(t.map(x => x.bucket)).toEqual(['2026-03-14', '2026-03-15'])
    expect(t[1].count).toBe(1)
  })

  it('周桶对齐到周一', () => {
    // 2026-03-15 是周日 → 该周周一为 2026-03-09
    const t = trend([{ date: '2026-03-15' }], 'date', { buckets: 2, unit: 'week', now })
    expect(t[1].bucket).toBe('2026-03-09')
    expect(t[1].count).toBe(1)
    expect(t[0].bucket).toBe('2026-03-02')
  })

  it('窗口之外的记录不计入，非法日期不炸', () => {
    const rows = [{ date: '2020-01-01' }, { date: '不是日期' }, { date: '' }, {}]
    const t = trend(rows, 'date', { buckets: 2, unit: 'month', now })
    expect(t.reduce((a, x) => a + x.count, 0)).toBe(0)
  })

  it('由旧到新排列', () => {
    const t = trend([], 'date', { buckets: 4, unit: 'month', now })
    expect(t.map(x => x.bucket)).toEqual(['2025-12', '2026-01', '2026-02', '2026-03'])
  })
})
