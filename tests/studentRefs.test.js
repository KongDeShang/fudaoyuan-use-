import { describe, it, expect } from 'vitest'
import {
  buildNameIndex, buildNameIndexFromRosters, linkifyNames, studentProfileRefs, classRefs
} from '../src/renderer/src/utils/ai/studentRefs.js'
import { makeStore } from './fixtures/aiStore.js'
import { buildScope, scopedStoreForAi } from '../src/renderer/src/ai-core/classScope.js'

/**
 * 批次一「精准跳转」的判定层。
 *
 * 这一层错了的样子和"没链接"完全不一样：**链错一个人**。用户点开"张伟"，
 * 看到的是李四的档案，而界面上没有任何地方说他点错了 —— 他只会以为
 * 自己记错了，或者以为系统里的数据乱了。所以下面大半的用例是**否定**用例：
 * 什么时候**不该**把两个字认成一个人名。
 */

const idx = (names, ids = {}) =>
  buildNameIndex(names, n => ({ id: ids[n] || n.toLowerCase(), name: n }))

describe('姓名索引', () => {
  it('长的在前（最长优先不是优化，是正确性：短名先试会把长名咬掉一截）', () => {
    const { names } = buildNameIndex(['小明', '王小明', '李四'])
    expect(names[0]).toBe('王小明')
  })

  it('去重，且空串/空白不进名单（空串进名单会让每个位置都"命中"）', () => {
    const { names } = buildNameIndex(['张伟', '张伟', '', '  ', null, undefined])
    expect(names).toEqual(['张伟'])
  })

  it('单字姓名不参与链接，但仍能从索引里查到', () => {
    const { names, map } = buildNameIndex(['明', '张伟'])
    expect(names).toEqual(['张伟'])
    expect(map.has('明')).toBe(true)
  })
})

describe('正文切段', () => {
  it('拼起来逐字等于原文（漏字 = 界面上正文少一块，而正文是唯一权威）', () => {
    const text = '张伟 · 计算机1班 · 男\n【成绩】共 3 条\n· 高等数学：58 分\n\n李四的成绩也已统计'
    const segs = linkifyNames(text, idx(['张伟', '李四']))
    expect(segs.map(s => s.text).join('')).toBe(text)
  })

  it('认得出的姓名切出来，并带上那个人', () => {
    const segs = linkifyNames('张伟 · 计算机1班 · 男', idx(['张伟'], { 张伟: 's1' }))
    expect(segs.map(s => s.text)).toEqual(['张伟', ' · 计算机1班 · 男'])
    expect(segs[0].student.id).toBe('s1')
  })

  it('名字出现在一次回答里多次时，每一处都能点', () => {
    const segs = linkifyNames('张伟有 3 条记录；张伟最近一次是 10 月', idx(['张伟']))
    expect(segs.filter(s => s.student).length).toBe(2)
  })

  describe('什么时候不链接（宁可少点一处，也不要点开另一个人）', () => {
    it('姓名前面是别的汉字时不动 —— 「王小明」不该把里面那个「小明」链出去', () => {
      // 名单里没有王小明，只有小明：不挡的话，扫到「小」就把王小明切成了「王」+「小明」
      const segs = linkifyNames('王小明今天没来', idx(['小明']))
      expect(segs.every(s => !s.student)).toBe(true)
    })

    it('前面是「的和与跟」这类连接字时照常链接（「张伟的成绩」是最常见的说法）', () => {
      const segs = linkifyNames('张伟的成绩不及格', idx(['张伟']))
      expect(segs[0].student).toBeTruthy()
      const two = linkifyNames('和张伟聊过', idx(['张伟']))
      expect(two.some(s => s.student)).toBe(true)
      const three = linkifyNames('查张伟的记录', idx(['张伟']))
      expect(three.some(s => s.student)).toBe(true)
    })

    it('行首、空格、项目符号后都算边界', () => {
      for (const t of ['张伟 · 计算机1班', '1. 张伟 88.5 分', '· 张伟：已谈话']) {
        expect(linkifyNames(t, idx(['张伟'])).some(s => s.student), t).toBe(true)
      }
    })
  })

  it('名单为空时原样返回一段（不把正文拆碎，也不报错）', () => {
    expect(linkifyNames('张伟', buildNameIndex([]))).toEqual([{ text: '张伟' }])
    expect(linkifyNames('', idx(['张伟']))).toEqual([{ text: '' }])
  })

  it('认得出人但索引里没有这个人时，只当普通文字（不给出一个打不开的链接）', () => {
    const { names } = buildNameIndex(['张伟', '李四'])
    const map = new Map()
    const segs = linkifyNames('张伟和李四', { names, map })
    expect(segs.every(s => !s.student)).toBe(true)
  })
})

describe('学生档案入口（1A）', () => {
  it('每个学生一条，标签里带姓名（同名两个人时，点之前就该知道会开到谁）', () => {
    const refs = studentProfileRefs([
      { id: 's1', name: '张伟' },
      { id: 's9', name: '王芳' }
    ])
    expect(refs.map(r => r.label)).toEqual(['打开 张伟 的档案', '打开 王芳 的档案'])
    expect(refs.map(r => r.studentId)).toEqual(['s1', 's9'])
    expect(refs.every(r => r.route === '/students')).toBe(true)
  })

  it('带 section 时入口落到那一栏页签（批次一 1C）', () => {
    const [ref] = studentProfileRefs([{ id: 's1', name: '张伟' }], 'scores')
    expect(ref.section).toBe('scores')
  })

  it('没有 id 的学生不进入口（点开是「未找到该学生」的入口不如不给）', () => {
    expect(studentProfileRefs([{ name: '无主' }, null])).toEqual([])
  })
})

describe('班级入口（1D）', () => {
  it('同一个班只给一条，并带上 query（目标页据此展开）', () => {
    const refs = classRefs([
      { class: '计算机1班' }, { class: '计算机1班' }, { class: '计算机2班' }
    ])
    expect(refs.length).toBe(2)
    expect(refs[0].query).toEqual({ class: '计算机1班' })
    expect(refs[0].route).toBe('/students')
  })

  it('问的是成绩时指向成绩页（"那我们班呢"看的是班级排名）', () => {
    const [ref] = classRefs([{ class: '计算机1班' }], 'scores')
    expect(ref.route).toBe('/scores')
    expect(ref.label).toContain('成绩')
  })

  it('没分班的学生不产生入口（不给一条点进去空白的链接）', () => {
    expect(classRefs([{ class: '' }, { class: '  ' }, {}])).toEqual([])
  })
})

/**
 * AI 面板正文链接的姓名索引（缺陷批 2 补漏，2026-11-18）。
 *
 * 面板从「直读全量名册」改成「读单班作用域名册」，判定口径必须与 store 的
 * studentNameIndex 一致：学生在前、校友在后、同名先到先得，脏名字先 trim。
 */
describe('名册 → 姓名索引（buildNameIndexFromRosters）', () => {
  it('学生在前、校友在后，同名先到先得（与 store.studentNameIndex 同口径）', () => {
    const index = buildNameIndexFromRosters(
      [{ id: 's1', name: '张伟' }],
      [{ id: 'a1', name: '张伟' }, { id: 'a2', name: '往届甲' }]
    )
    expect(index.map.get('张伟').id).toBe('s1')
    expect(index.names).toContain('往届甲')
  })

  it('姓名两端空白先 trim（带空格的脏名字也能链，且不会链出空白片段）', () => {
    const index = buildNameIndexFromRosters([{ id: 's1', name: '  张伟 ' }], [])
    expect(index.names).toEqual(['张伟'])
    expect(index.map.get('张伟').id).toBe('s1')
  })

  it('单班作用域名册 → 外班姓名不进索引（班委端不再链出外班档案）', () => {
    const store = makeStore({ settings: { cadreWorkspace: { name: '计算机1班' } } })
    const scoped = scopedStoreForAi(store, buildScope('计算机1班', store.students))
    const index = buildNameIndexFromRosters(scoped.students, scoped.alumni)
    expect(index.names).toContain('张伟')
    expect(index.names).not.toContain('李四')
    expect(index.names).not.toContain('王芳')
  })
})
