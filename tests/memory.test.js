import { describe, it, expect } from 'vitest'
import {
  MEMORY_KINDS, MAX_VALUE_CHARS, createMemory, remember, forget, clearMemory,
  normalizeMemory, readMemory, writeMemory, memoryLines, groupMemory
} from '../src/renderer/src/utils/ai/memory.js'
import { extractMemories, absorbTurn } from '../src/renderer/src/utils/ai/memoryExtract.js'

/**
 * 长期记忆（第 4 期 4c）。
 *
 * 记忆会进**每一轮**的 prompt，所以这里重点钉三件事：
 * 垃圾输入不能让它炸（settings 会被手改、被旧版本写过、被备份覆盖）、
 * 名额与字数是硬的（3B 的上下文很紧）、以及**只记用户说过的**（抽取器那一组）。
 */

const capOf = (k) => MEMORY_KINDS.find(x => x.kind === k).cap

describe('记与忘', () => {
  it('新记忆是空的', () => {
    expect(createMemory().items).toEqual([])
  })
  it('记同一件事是累加次数，不是重复占位', () => {
    let m = remember(createMemory(), 'class', '计算机1班', 100)
    m = remember(m, 'class', '计算机1班', 200)
    expect(m.items).toHaveLength(1)
    expect(m.items[0].count).toBe(2)
    expect(m.items[0].at).toBe(200)
  })
  it('不认识的那一类、空值：直接不记（不是记一条空的）', () => {
    const m = remember(createMemory(), '不存在', 'x')
    expect(m.items).toEqual([])
    expect(remember(createMemory(), 'class', '   ').items).toEqual([])
  })
  it('超出名额要淘汰 —— 淘汰的是**用得最少**的，不是最早来的', () => {
    const cap = capOf('class')
    let m = createMemory()
    // 第一个班反复问 3 次，后面填满名额
    for (let i = 0; i < 3; i++) m = remember(m, 'class', '计算机1班', 10 + i)
    for (let i = 1; i <= cap; i++) m = remember(m, 'class', '计算机' + (i + 1) + '班', 100 + i)
    expect(m.items.filter(x => x.kind === 'class')).toHaveLength(cap)
    expect(m.items.some(x => x.value === '计算机1班')).toBe(true)   // 常用的一定留
    expect(m.items.some(x => x.value === '计算机2班')).toBe(false)  // 最早来、只问过一次的先走
  })
  it('forget 只忘点名的那一条；clearMemory 整块清掉', () => {
    let m = remember(remember(createMemory(), 'class', 'A'), 'class', 'B')
    m = forget(m, 'class', 'A')
    expect(m.items.map(i => i.value)).toEqual(['B'])
    expect(clearMemory().items).toEqual([])
  })
})

describe('normalizeMemory：任何垃圾都收成一份能用的记忆，绝不抛', () => {
  it('null / 字符串 / 数组 / 数字 → 空记忆', () => {
    for (const bad of [null, undefined, 'x', 42, [], true]) {
      expect(normalizeMemory(bad).items).toEqual([])
    }
  })
  it('坏条目被跳过，好条目留下（不是整块作废）', () => {
    const m = normalizeMemory({ items: [
      { kind: 'class', value: '计算机1班' },
      { kind: '不存在', value: 'x' },
      { kind: 'class', value: '   ' },
      null, 'x',
      { kind: 'student', value: '张伟' }
    ] })
    expect(m.items.map(i => i.value)).toEqual(['计算机1班', '张伟'])
  })
  it('重复条目并成一条；值去掉多余空白并截到上限', () => {
    const long = '很'.repeat(MAX_VALUE_CHARS + 20)
    const m = normalizeMemory({ items: [
      { kind: 'class', value: ' 计算机1班 ' },
      { kind: 'class', value: '计算机1班' },
      { kind: 'note', value: long }
    ] })
    expect(m.items.filter(i => i.kind === 'class')).toHaveLength(1)
    expect(m.items.find(i => i.kind === 'class').value).toBe('计算机1班')
    expect(m.items.find(i => i.kind === 'note').value).toHaveLength(MAX_VALUE_CHARS)
  })
  it('count / at 是垃圾值时退成默认（1 / 0），不是 NaN', () => {
    const m = normalizeMemory({ items: [
      { kind: 'class', value: 'A', count: 'x', at: 'y' },
      { kind: 'class', value: 'B', count: 0, at: -5 }
    ] })
    expect(m.items[0]).toMatchObject({ count: 1, at: 0 })
    expect(m.items[1]).toMatchObject({ count: 1, at: 0 })
  })
})

describe('读写 settings（存储复用 settings，与方案一致）', () => {
  it('没记过就是空记忆', () => {
    expect(readMemory({}).items).toEqual([])
    expect(readMemory(undefined).items).toEqual([])
  })
  it('写回时**返回新对象**，不动原来那份（写入只能走 store 那一个口子）', () => {
    const settings = { userName: '王老师' }
    const next = writeMemory(settings, remember(createMemory(), 'class', '计算机1班'))
    expect(settings.aiMemory).toBe(undefined)
    expect(next.userName).toBe('王老师')
    expect(readMemory(next).items[0].value).toBe('计算机1班')
  })
})

describe('memoryLines：有界、按常用排序、少列了要说出来', () => {
  const build = () => {
    let m = createMemory()
    m = remember(m, 'class', '计算机1班', 3)
    m = remember(m, 'class', '计算机1班', 4)
    m = remember(m, 'class', '计算机2班', 5)
    return m
  }
  it('常用的排前面', () => {
    const lines = memoryLines(build())
    expect(lines[0]).toContain('计算机1班')
    expect(lines[0].indexOf('计算机1班')).toBeLessThan(lines[0].indexOf('计算机2班'))
  })
  it('每类最多列几条，剩下的**说明还有几条**（不能悄悄少）', () => {
    let m = createMemory()
    for (let i = 0; i < 2; i++) {
      for (const v of ['A班', 'B班', 'C班', 'D班']) m = remember(m, 'class', v, i)
    }
    const line = memoryLines(m, { maxPerKind: 2 })[0]
    expect(line).toContain('另有 2 条')
  })
  it('总字数到顶就停止追加（3B 的上下文很紧）', () => {
    let m = createMemory()
    for (let i = 0; i < 8; i++) m = remember(m, 'class', '很长的班级名字第' + i + '号', i)
    m = remember(m, 'student', '张伟')
    const lines = memoryLines(m, { maxChars: 12 })
    expect(lines).toHaveLength(1)          // 最常用的那一类不能因为装不下就消失
    expect(lines[0].length).toBeLessThanOrEqual(12)   // 但仍然不许超上限
  })
  it('空记忆不给任何行（不给模型塞一句空的）', () => {
    expect(memoryLines(createMemory())).toEqual([])
  })
})

/* ══════════════════ 抽取：只记用户说过的 ══════════════════ */

const STORE = {
  students: [
    { id: 's1', name: '张伟', class: '计算机1班' },
    { id: 's2', name: '李四', class: '计算机1班' },
    { id: 's3', name: '王五', class: '计算机2班' }
  ]
}

describe('extractMemories：班级与学生必须在名册里', () => {
  it('名册里有的班记得下', () => {
    const got = extractMemories({ question: '计算机1班的考勤怎么样', store: STORE })
    expect(got).toContainEqual({ kind: 'class', value: '计算机1班' })
    expect(got).toContainEqual({ kind: 'topic', value: '考勤' })
  })
  it('**名册里没有的班一个字都不记**（宁可少记，不能让编出来的名字进每一轮 prompt）', () => {
    const got = extractMemories({ question: '计算机9班的成绩怎么样', store: STORE })
    expect(got.some(x => x.kind === 'class')).toBe(false)
  })
  it('「我们班」解析不出来就不记', () => {
    const got = extractMemories({ question: '我们班考勤怎么样', store: STORE })
    expect(got.some(x => x.kind === 'class' || x.kind === 'student')).toBe(false)
  })
  it('学生名要在名册里，且一轮最多记 3 个', () => {
    expect(extractMemories({ question: '张伟最近怎么样', store: STORE }))
      .toContainEqual({ kind: 'student', value: '张伟' })
    expect(extractMemories({ question: '赵六怎么样', store: STORE }).some(x => x.kind === 'student')).toBe(false)
    const many = { students: ['A一', 'B二', 'C三', 'D四'].map((n, i) => ({ id: 'x' + i, name: n })) }
    const got = extractMemories({ question: 'A一 B二 C三 D四 都怎么样', store: many })
    expect(got.filter(x => x.kind === 'student')).toHaveLength(3)
  })
  it('单个字的名字不记（「王老师」不是学生王）', () => {
    const one = { students: [{ id: 'x', name: '王' }] }
    expect(extractMemories({ question: '王在吗', store: one }).some(x => x.kind === 'student')).toBe(false)
  })
  it('没有名册时，不依赖名册的那几类照常抽', () => {
    const got = extractMemories({ question: '这学期的预警任务有哪些' })
    expect(got).toContainEqual({ kind: 'range', value: '这学期' })
    expect(got).toContainEqual({ kind: 'topic', value: '预警' })
  })
  it('主题与时间范围各取第一个命中的', () => {
    const got = extractMemories({ question: '本月的考勤和成绩' })
    expect(got.filter(x => x.kind === 'topic')).toEqual([{ kind: 'topic', value: '考勤' }])
    expect(got.filter(x => x.kind === 'range')).toEqual([{ kind: 'range', value: '本月' }])
  })
  it('形态与页面由调用方传入，原样记下', () => {
    const got = extractMemories({ question: 'x', shape: '排名', page: 'attendance' })
    expect(got).toContainEqual({ kind: 'shape', value: '排名' })
    expect(got).toContainEqual({ kind: 'habit', value: '考勤' })
  })
  it('「记住 X」是用户明确要求记的', () => {
    expect(extractMemories({ question: '记住 小王这学期休学了' }))
      .toContainEqual({ kind: 'note', value: '小王这学期休学了' })
  })
  it('空问句不抽任何东西', () => {
    expect(extractMemories({ question: '' })).toEqual([])
    expect(extractMemories({})).toEqual([])
  })
})

describe('absorbTurn：抽取与记忆在这一处合上', () => {
  it('把一轮吸收进记忆，返回新对象（不改原来那份）', () => {
    const before = createMemory()
    const after = absorbTurn(before, { question: '计算机1班的考勤怎么样', store: STORE }, 999)
    expect(before.items).toEqual([])
    expect(after.items.map(i => i.value)).toContain('计算机1班')
    expect(after.updatedAt).toBe(999)
  })
  it('同一个班问三次 → 次数是 3（否则淘汰时会把它当"少用的"扔掉）', () => {
    let m = createMemory()
    for (let i = 0; i < 3; i++) m = absorbTurn(m, { question: '计算机1班考勤怎么样', store: STORE }, i)
    expect(m.items.find(x => x.value === '计算机1班').count).toBe(3)
  })
})

describe('groupMemory：设置页那一组口径', () => {
  it('按声明的类别顺序分组，空类别不出现', () => {
    let m = remember(createMemory(), 'note', '小王这学期休学')
    m = remember(m, 'class', '计算机1班')
    const g = groupMemory(m)
    // MEMORY_KINDS 里 class 在 note 前面 —— 分组顺序跟着声明走，不跟着写入顺序
    expect(g.map(x => x.kind)).toEqual(['class', 'note'])
    expect(g[0].label).toBe('常问班级')
  })
  it('类别内按用得多的在前', () => {
    let m = remember(createMemory(), 'class', '计算机1班')
    m = remember(m, 'class', '计算机2班')
    m = remember(m, 'class', '计算机2班')
    expect(groupMemory(m)[0].items.map(i => i.value)).toEqual(['计算机2班', '计算机1班'])
  })
  it('空记忆 / 垃圾输入 → 空数组，不抛', () => {
    expect(groupMemory(createMemory())).toEqual([])
    expect(groupMemory(null)).toEqual([])
    expect(groupMemory('x')).toEqual([])
  })
})