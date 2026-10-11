import { describe, it, expect } from 'vitest'
import { buildFirstMatchIndex, buildFlagIndex } from '../src/renderer/src/utils/studentIndex.js'

/**
 * 学生关联记录的索引（评审 2.3c）。
 *
 * 这两条索引是拿性能换来的抽象，**等价性就是它唯一的价值** —— 所以这里除了常规情况，
 * 重点是把它与 Array.find / Array.some 放在一起对拍：同样的数据，两种实现必须给出
 * 同样的结果。尤其是「按名字命中的记录排在按 id 命中的记录之前」那种，最容易做错。
 */

const KEY = { idOf: (r) => r.studentId, nameOf: (r) => r.studentName }

/** 原谓词：id 相同 或 名字相同 */
const matches = (r, s) => r.studentId === s.id || r.studentName === s.name

describe('buildFirstMatchIndex：与 Array.find 等价', () => {
  const records = [
    { id: 'r1', studentId: 's2' },
    { id: 'r2', studentName: '张伟' },
    { id: 'r3', studentId: 's1', studentName: '张伟' },
    { id: 'r4', studentId: 's1' }
  ]
  const idx = buildFirstMatchIndex(records, KEY)

  it('常规：按 id 命中', () => {
    expect(idx.lookup({ id: 's2', name: '李四' }).id).toBe('r1')
  })

  it('常规：只有名字能对上时按名字命中', () => {
    expect(buildFirstMatchIndex([{ id: 'r9', studentName: '王五' }], KEY).lookup({ id: 's9', name: '王五' }).id).toBe('r9')
  })

  it('**两条各自命中时取下标更靠前的那条**（find 扫的是数组顺序，不是先看 id）', () => {
    const tricky = [
      { id: 'byName', studentName: '张伟' },   // 下标 0：按名字命中
      { id: 'byId', studentId: 's1' }          // 下标 1：按 id 命中
    ]
    const s = { id: 's1', name: '张伟' }
    const i = buildFirstMatchIndex(tricky, KEY)
    expect(i.lookup(s).id).toBe('byName')
    expect(i.lookup(s).id).toBe(tricky.find(r => matches(r, s)).id)   // 与 find 对拍
  })

  it('第一条命中就返回（后来的重复不覆盖）', () => {
    expect(idx.lookup({ id: 's1', name: '张伟' }).id).toBe('r2')
  })

  it('空 id / 空名字不算命中（否则会跨学生乱配）', () => {
    const i = buildFirstMatchIndex([{ id: 'x', studentId: '', studentName: '' }], KEY)
    expect(i.lookup({ id: '', name: '' })).toBe(null)
    expect(i.lookup({ id: 's1', name: '张伟' })).toBe(null)
  })

  it('查不到就是 null；学生为空也返回 null', () => {
    expect(idx.lookup({ id: 'nope', name: '查无此人' })).toBe(null)
    expect(idx.lookup(null)).toBe(null)
    expect(idx.lookup({})).toBe(null)
  })

  it('非数组输入不抛', () => {
    expect(buildFirstMatchIndex(null, KEY).lookup({ id: 's1' })).toBe(null)
    expect(buildFirstMatchIndex(undefined, KEY).lookup({ id: 's1' })).toBe(null)
  })
})

describe('buildFlagIndex：与 Array.some 等价', () => {
  const isBad = (r) => r.bad === true
  const records = [
    { id: 'r1', studentId: 's1', bad: false },
    { id: 'r2', studentId: 's1', bad: true },   // 同一个人：第一条不算、第二条算
    { id: 'r3', studentName: '李四', bad: false }
  ]
  const idx = buildFlagIndex(records, { ...KEY, where: isBad })

  it('**任意一条**命中就算（不是只看第一条）—— some 的语义', () => {
    expect(idx.has({ id: 's1', name: '张伟' })).toBe(true)
  })

  it('where 不成立的记录不进索引', () => {
    expect(idx.has({ id: 's3', name: '李四' })).toBe(false)
  })

  it('名字与 id 任一对上都算', () => {
    const byName = buildFlagIndex([{ id: 'x', studentName: '王五', bad: true }], { ...KEY, where: isBad })
    expect(byName.has({ id: 'whatever', name: '王五' })).toBe(true)
    const byId = buildFlagIndex([{ id: 'x', studentId: 's7', bad: true }], { ...KEY, where: isBad })
    expect(byId.has({ id: 's7', name: '随便' })).toBe(true)
  })

  it('与 some 对拍：每个人的结果都必须一致', () => {
    const students = [
      { id: 's1', name: '张伟' },
      { id: 's3', name: '李四' },
      { id: 'sX', name: '不在名单里' }
    ]
    for (const s of students) {
      const direct = records.some(r => matches(r, s) && isBad(r))
      expect(idx.has(s), s.name).toBe(direct)
    }
  })

  it('学生为空、非数组输入都不抛', () => {
    expect(idx.has(null)).toBe(false)
    expect(buildFlagIndex(null, { ...KEY, where: isBad }).has({ id: 's1' })).toBe(false)
  })

  it('不给 where 时所有记录都进索引（调用方自己负责过滤）', () => {
    expect(buildFlagIndex(records, KEY).has({ id: 's3', name: '李四' })).toBe(true)
  })
})
