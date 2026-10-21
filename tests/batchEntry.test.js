import { describe, it, expect } from 'vitest'
import { applyBatchEntry, batchStudentOptions } from '../src/renderer/src/utils/batchEntry.js'

/**
 * 批量录入的落地那一步（审查 C5）。
 *
 * 「多选学生 → 填一份公共字段 → 每人一条记录」这件事界面上一眼看不出对错：
 * 条数是对的、提示语是"已为 12 名学生登记"，**错的是名单** ——
 * 十二条记录全挂在第一个人名下（或者全成了「未分班」幽灵记录）。
 * 所以这里逐条钉住那三件容易写错的事：每个名字生成一条、每条带**自己的**
 * 姓名、id 互不相同，外加"日志只记一条汇总"。
 */

/** 够用的假 store：applyBatchEntry 只用到集合数组、markDirty、addLog */
function fakeStore(collections = ['honor']) {
  const store = {
    logs: [],
    dirty: [],
    markDirty(key) { store.dirty.push(key) },
    addLog(entry) { store.logs.push(entry) }
  }
  for (const c of collections) store[c] = []
  return store
}

/** 按顺序发 id 的 make，模拟各页真实用的 `uid(前缀)` */
function seqMake(prefix = 'x') {
  let n = 0
  return (v) => ({ ...v, id: `${prefix}${++n}` })
}

describe('C5 applyBatchEntry —— 每个学生一条，各带各的姓名', () => {
  it('3 个名字 → 3 条记录，每条记录上是**自己**的姓名', () => {
    const store = fakeStore()
    const created = applyBatchEntry(store, {
      collection: 'honor',
      names: ['张伟', '李娜', '王强'],
      values: { type: '国家奖学金', date: '2026-10-01' },
      make: seqMake('honor')
    })
    expect(created).toHaveLength(3)
    expect(store.honor).toHaveLength(3)
    // 这是整套东西存在的理由：姓名不能是循环外拼一次再用 N 次
    expect(store.honor.map(r => r.studentName)).toEqual(['张伟', '李娜', '王强'])
    // 公共字段每个人都要有
    expect(store.honor.every(r => r.type === '国家奖学金')).toBe(true)
  })

  it('id 互不相同（共用 id 会让列表 key 冲突、删一条连带删掉别人）', () => {
    const store = fakeStore()
    applyBatchEntry(store, {
      collection: 'honor',
      names: ['张伟', '李娜', '王强'],
      values: {},
      make: seqMake('honor')
    })
    const ids = store.honor.map(r => r.id)
    expect(new Set(ids).size).toBe(3)
  })

  it('同名同姓的两个人各记一条（按 id 选的名单，不是按名字去重）', () => {
    const store = fakeStore()
    store.students = [{ id: 'd1', name: '张伟' }, { id: 'd2', name: '张伟' }]
    const created = applyBatchEntry(store, {
      collection: 'honor', names: ['张伟', '张伟'], ids: ['d1', 'd2'], values: {}, make: seqMake()
    })
    expect(created).toHaveLength(2)
    expect(new Set(store.honor.map(r => r.id)).size).toBe(2)
    expect(store.honor.map(r => r.studentId)).toEqual(['d1', 'd2'])
  })

  it('只给姓名且同名学生 → 拒绝，不猜第一个', () => {
    const store = fakeStore()
    store.students = [{ id: 'd1', name: '张伟' }, { id: 'd2', name: '张伟' }]
    expect(() => applyBatchEntry(store, {
      collection: 'honor', names: ['张伟'], values: {}, make: seqMake()
    })).toThrow(/同名/)
  })

  it('返回真正落库的那批记录，供提示语说对数字', () => {
    const store = fakeStore()
    const created = applyBatchEntry(store, {
      collection: 'honor', names: ['张伟', '李娜'], values: {}, make: seqMake()
    })
    expect(created).toHaveLength(2)
    // 是同一批对象（不是副本）：改 store 里那条就等于改返回的这条
    expect(created.every((r, i) => store.honor[i] === r)).toBe(true)
  })

  it('公共字段里的 studentName 会被选中的人覆盖掉（不能反过来）', () => {
    const store = fakeStore()
    applyBatchEntry(store, {
      collection: 'honor',
      names: ['张伟'],
      values: { studentName: '', type: '优秀团员' },
      make: seqMake()
    })
    expect(store.honor[0].studentName).toBe('张伟')
  })
})

describe('C5 日志与脏标记', () => {
  it('日志只记**一条汇总**，条数写在 count 里（40 人不是 40 条日志）', () => {
    const store = fakeStore()
    applyBatchEntry(store, {
      collection: 'honor',
      names: ['张伟', '李娜', '王强'],
      values: { type: '国家奖学金' },
      make: seqMake()
    })
    expect(store.logs).toHaveLength(1)
    expect(store.logs[0].count).toBe(3)
    expect(store.logs[0].action).toBe('添加')
    // 目标写成参与者名单：日志页那一行要能看出这次批量动了谁
    expect(store.logs[0].target).toContain('张伟')
    expect(store.logs[0].target).toContain('王强')
  })

  it('markDirty 只叫一次，键是集合名', () => {
    const store = fakeStore()
    applyBatchEntry(store, { collection: 'honor', names: ['a', 'b', 'c'], values: {}, make: seqMake() })
    expect(store.dirty).toEqual(['honor'])
  })

  it('store 上没有 addLog（单测里的假 store）也不影响记录落库', () => {
    const store = fakeStore()
    delete store.addLog
    const created = applyBatchEntry(store, { collection: 'honor', names: ['a'], values: {}, make: seqMake() })
    expect(created).toHaveLength(1)
    expect(store.dirty).toEqual(['honor'])
  })
})

describe('C5 空名单与出错时不留半批', () => {
  it('没选人 / 全是空白姓名 → 一条不建、不记日志、不标脏', () => {
    for (const names of [[], ['', '   ', null, undefined], null]) {
      const store = fakeStore()
      expect(applyBatchEntry(store, { collection: 'honor', names, values: {}, make: seqMake() })).toEqual([])
      expect(store.honor).toHaveLength(0)
      expect(store.logs).toHaveLength(0)
      expect(store.dirty).toEqual([])
    }
  })

  it('姓名的前后空白不影响建档，但记录里存的是原样的名字', () => {
    const store = fakeStore()
    applyBatchEntry(store, { collection: 'honor', names: [' 张伟 '], values: {}, make: seqMake() })
    expect(store.honor[0].studentName).toBe(' 张伟 ')
  })

  it('make 抛错时**一条都不落库**（不留"前 20 个进去了、后 20 个没有"的半批）', () => {
    const store = fakeStore()
    let n = 0
    const make = (v) => {
      if (++n === 3) throw new Error('第 3 条造不出来')
      return { ...v, id: `x${n}` }
    }
    expect(() => applyBatchEntry(store, {
      collection: 'honor', names: ['a', 'b', 'c'], values: {}, make
    })).toThrow('第 3 条造不出来')
    expect(store.honor).toHaveLength(0)
    expect(store.logs).toHaveLength(0)
    expect(store.dirty).toEqual([])
  })

  it('make 忘了给 id → 当场抛错，而不是让 N 条记录共用一个空 id', () => {
    const store = fakeStore()
    expect(() => applyBatchEntry(store, {
      collection: 'honor', names: ['a', 'b'], values: {}, make: (v) => ({ ...v })
    })).toThrow(/id/)
    expect(store.honor).toHaveLength(0)
  })

  it('集合名写错 → 抛错（而不是静默 push 到一个不存在的数组上）', () => {
    const store = fakeStore()
    expect(() => applyBatchEntry(store, {
      collection: 'nope', names: ['a'], values: {}, make: seqMake()
    })).toThrow(/nope/)
  })

  it('没给 make → 抛错说清楚', () => {
    const store = fakeStore()
    expect(() => applyBatchEntry(store, { collection: 'honor', names: ['a'], values: {} })).toThrow(/make/)
  })
})

describe('C5 batchStudentOptions —— 六个页面共用的一份学生选项', () => {
  it('映射出 BatchBar 要的四个字段，缺失的班级/性别退成空串', () => {
    const store = {
      students: [
        { id: 's2', name: '李娜', studentNo: '20240002' },
        { id: 's1', name: '张伟', studentNo: '20240001', class: '计科1班', gender: '男' }
      ]
    }
    expect(batchStudentOptions(store)).toEqual([
      { id: 's1', name: '张伟', class: '计科1班', gender: '男' },
      { id: 's2', name: '李娜', class: '', gender: '' }
    ])
  })

  it('没有学生数据时给空数组，不抛', () => {
    expect(batchStudentOptions({})).toEqual([])
    expect(batchStudentOptions({ students: null })).toEqual([])
  })
})
