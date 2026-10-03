import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore } from '../src/renderer/src/stores/appStore.js'

/**
 * 姓名索引（C2）是**缓存**，缓存出错的典型症状是"某个学生的名字突然变回原名"
 * 或者"毕业归档之后这个人查不到了" —— 只在特定操作顺序下复现，最难查。
 *
 * 所以这里不测"索引建得对不对"，只测**查询语义与索引化之前逐条一致**，
 * 以及"数据变了之后索引确实跟着变"。
 */

const stu = (id, name, cls, gender) => ({ id, name, class: cls, gender })
const alumniRec = (id, name, cls) => ({ id, name, class: cls, status: '毕业' })

/**
 * 等 0ms 的防抖落盘跑完。
 *
 * `graduateStudents` 会 markDirty，而 flush 是 setTimeout(…, 0)。测试结束得太快，
 * 那个定时器就落到了 afterEach 之后 —— 那时 localStorage 已被清掉，于是打印一段
 * "读取本地数据失败"的噪音（不是产品行为，是测试自己的时序）。
 */
const settle = () => new Promise(r => setTimeout(r, 30))

describe('studentByName / studentLabel 走索引后语义不变', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    globalThis.localStorage = {
      getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {}
    }
  })
  afterEach(() => {
    // 不删 globalThis.localStorage：万一还有一次防抖落盘排在后面，删掉它会
    // 在 afterEach 之后抛 ReferenceError，看起来像是产品在报错。
    vi.restoreAllMocks()
  })

  it('在读生里找到就直接返回；找不到返回 null', () => {
    const store = useAppStore()
    store.students = [stu('s1', '张伟', '软件2201', '男'), stu('s2', '李娜', '软件2201', '女')]
    expect(store.studentByName('张伟')?.id).toBe('s1')
    expect(store.studentByName('查无此人')).toBeNull()
    expect(store.studentByName('')).toBeNull()
  })

  it('在读生优先于往届：同名时返回在读的那份（原来是 find(students) || find(alumni)）', () => {
    const store = useAppStore()
    store.students = [stu('s1', '张伟', '软件2201', '男')]
    store.alumni = [alumniRec('a1', '张伟', '软件2101')]
    expect(store.studentByName('张伟').id).toBe('s1')
  })

  it('在读生里查不到时才落到往届', () => {
    const store = useAppStore()
    store.students = [stu('s1', '李娜', '软件2201', '女')]
    store.alumni = [alumniRec('a1', '王强', '软件2101')]
    expect(store.studentByName('王强')?.id).toBe('a1')
  })

  it('同名重复时取表里靠前的那条（不是最后一条）', () => {
    const store = useAppStore()
    store.students = [stu('first', '张伟', 'A班', '男'), stu('second', '张伟', 'B班', '男')]
    expect(store.studentByName('张伟').id).toBe('first')
  })

  it('没有姓名的记录不会被索引成 key，也不会被穷举时误命中', () => {
    const store = useAppStore()
    store.students = [stu('s0', '', 'A班', '男'), undefined, stu('s1', '张伟', 'A班', '男')]
    expect(store.studentByName('')).toBeNull()
    expect(store.studentByName('张伟')?.id).toBe('s1')
  })

  it('studentLabel 只查在读生：往届生显示原名（这是它原来的行为，别顺手"修"掉）', () => {
    const store = useAppStore()
    store.students = [stu('s1', '张伟', '软件2201', '男')]
    store.alumni = [alumniRec('a1', '王强', '软件2101')]
    expect(store.studentLabel('张伟')).toBe('张伟 · 软件2201 · 男')
    expect(store.studentLabel('王强')).toBe('王强')
    expect(store.studentLabel('查无此人')).toBe('查无此人')
    expect(store.studentLabel('')).toBe('')
  })

  it('数据变了索引跟着变：新加的学生立刻可查', () => {
    const store = useAppStore()
    store.students = [stu('s1', '张伟', 'A班', '男')]
    expect(store.studentByName('李娜')).toBeNull()
    store.students = [...store.students, stu('s2', '李娜', 'A班', '女')]
    expect(store.studentByName('李娜')?.id).toBe('s2')
    expect(store.studentLabel('李娜')).toBe('李娜 · A班 · 女')
  })

  it('毕业归档之后，这个人仍能通过往届查到（索引必须随之失效）', async () => {
    const store = useAppStore()
    store.students = [stu('s1', '张伟', '软件2201', '男'), stu('s2', '李娜', '软件2201', '女')]
    expect(store.graduateStudents(['软件2201'], '2026届')).toBe(2)
    await settle() // 归档会 markDirty，让这次落盘在 localStorage 还在的时候跑完
    expect(store.students).toHaveLength(0)
    expect(store.studentByName('张伟')?.status).toBe('毕业')
    expect(store.studentByName('张伟')?.graduateBatch).toBe('2026届')
    // studentLabel 只看在读生 —— 归档后应回到原名
    expect(store.studentLabel('张伟')).toBe('张伟')
  })

  it('改学生信息后（转班）索引给出的是新值，不是建索引那一刻的旧值', () => {
    const store = useAppStore()
    store.students = [stu('s1', '张伟', '软件2201', '男')]
    expect(store.studentLabel('张伟')).toContain('软件2201')
    store.students = [stu('s1', '张伟', '软件2202', '男')]
    expect(store.studentLabel('张伟')).toContain('软件2202')
    expect(store.studentByName('张伟')?.class).toBe('软件2202')
  })

  it('查询次数是常数级：几千个学生里查一个人不需要遍历（索引不是每次现建）', () => {
    const store = useAppStore()
    const big = []
    for (let i = 0; i < 3000; i++) big.push(stu(`s${i}`, `学生${i}`, 'A班', '男'))
    store.students = big

    // 把 find 换成计数器：索引命中时它一次都不该被调用
    let findCalls = 0
    const realFind = Array.prototype.find
    Array.prototype.find = function (...args) {
      findCalls++
      return realFind.apply(this, args)
    }
    try {
      expect(store.studentByName('学生2999')?.id).toBe('s2999')
      expect(store.studentLabel('学生1500')).toContain('学生1500')
    } finally {
      Array.prototype.find = realFind
    }
    // 重建索引时不用 find（用的是 Map 直写），查询路径上也不该有 find
    expect(findCalls).toBe(0)
  })
})
