import { describe, it, expect } from 'vitest'
import { toPinyinInitials, pinyinMatch } from '../src/renderer/src/utils/pinyin.js'

/**
 * 姓名搜索的拼音匹配。
 *
 * 这里锁的是**假阳性**：搜索框里多出一个人，比少一个人危害大得多 ——
 * 辅导员会顺手点进去看那个人的档案，然后发现名字对不上。而少一个人，
 * 他换个写法（直接打汉字）就搜到了。
 *
 * A17 之前，未收录的汉字按 `(码位 - 0x4e00) % 26` 分配声母，也就是每个字
 * **随机中一个字母**：搜 "x" 会稳定命中一个名字里带这些字、跟 x 毫无关系的
 * 学生。当前口径改为三级：
 *   姓氏表（含多音姓氏）→ ICU 拼音排序兜底（常用汉字区）→ 原样返回。
 *
 * 2026-11-19「最后一厘米」批次 2 起：「zw → 张伟」「zhang → 张伟」都成立；
 * 扩展区生僻字（䶮 等）仍不贡献字母，避免凭空造出假匹配。
 */

describe('toPinyinInitials', () => {
  it('整名首字母成立：姓氏 + 名用字（批次 2 前名用字不贡献字母）', () => {
    expect(toPinyinInitials('张三')).toBe('zs')
    expect(toPinyinInitials('李四')).toBe('ls')
    expect(toPinyinInitials('张伟')).toBe('zw')
    expect(toPinyinInitials('王文明')).toBe('wwm')
    expect(toPinyinInitials('欧阳娜')).toBe('oyn')
  })

  it('字母原样小写，数字与符号原样保留', () => {
    expect(toPinyinInitials('Tom')).toBe('tom')
    expect(toPinyinInitials('A1')).toBe('a1')
  })

  it('空值返回空串', () => {
    expect(toPinyinInitials('')).toBe('')
    expect(toPinyinInitials(null)).toBe('')
    expect(toPinyinInitials(undefined)).toBe('')
  })

  it('扩展区生僻字不编声母：原样返回，且不给任何 a-z 字母', () => {
    // 䶮 在 CJK 扩展 A（U+4DAE），不在常用汉字区的 ICU 兜底范围内
    const rare = toPinyinInitials('䶮')
    expect(rare).toBe('䶮')
    expect(rare).not.toMatch(/[a-z]/)
  })
})

describe('pinyinMatch', () => {
  it('名字直接包含汉字就命中', () => {
    expect(pinyinMatch('张三', '张三丰')).toBe(true)
    expect(pinyinMatch('三', '张三')).toBe(true)
    expect(pinyinMatch('䶮', '张䶮')).toBe(true)
  })

  it('全名首字母命中（批次 2 的核心目标：zw → 张伟）', () => {
    expect(pinyinMatch('zw', '张伟')).toBe(true)
    expect(pinyinMatch('zwj', '张伟杰')).toBe(true)
    expect(pinyinMatch('wf', '王芳')).toBe(true)
    expect(pinyinMatch('z', '张三')).toBe(true)
    expect(pinyinMatch('z', '张伟')).toBe(true)
  })

  it('复姓按两字首字母/全拼命中', () => {
    expect(pinyinMatch('oy', '欧阳娜')).toBe(true)
    expect(pinyinMatch('ouyang', '欧阳娜')).toBe(true)
    expect(pinyinMatch('ouyangn', '欧阳娜')).toBe(true)
  })

  it('姓氏全拼兜底命中：zhang / zhangw', () => {
    expect(pinyinMatch('zhang', '张伟')).toBe(true)
    expect(pinyinMatch('zhangw', '张伟')).toBe(true)
    expect(pinyinMatch('zhangx', '张伟')).toBe(false)
  })

  it('大小写不敏感', () => {
    expect(pinyinMatch('Z', '张三')).toBe(true)
    expect(pinyinMatch('ZW', '张伟')).toBe(true)
  })

  it('对不上就是不匹配（不能靠随机字母凑出来）', () => {
    expect(pinyinMatch('l', '张三')).toBe(false)
    expect(pinyinMatch('王', '张三')).toBe(false)
    expect(pinyinMatch('', '张三')).toBe(false)
    expect(pinyinMatch('x', '')).toBe(false)
    expect(pinyinMatch('wz', '张伟')).toBe(false)
  })

  /**
   * A17 回归：扩展区生僻字不贡献字母，所以不会因为「随机分配」被搜出来。
   */
  it('扩展区生僻字不会让单个字母搜出一个不相干的人', () => {
    const rare = '䶮䶮'
    for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
      expect(pinyinMatch(letter, rare)).toBe(false)
    }
    expect(pinyinMatch('䶮', rare)).toBe(true) // 按字面那条路仍然搜得到
  })

  it('常见姓氏 + 扩展区生僻名：姓氏首字母照样搜得到，生僻字不干扰', () => {
    const name = '张䶮'
    expect(toPinyinInitials(name)).toBe('z䶮')
    expect(pinyinMatch('z', name)).toBe(true)
    expect(pinyinMatch('shān', name)).toBe(false)
  })
})
