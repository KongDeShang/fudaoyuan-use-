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
 * 学生。
 *
 * 需要注意 SURNAME_MAP 收的是**姓氏**（百家姓 + 常见姓），所以名字里的字
 * 大多不在表内 —— 也就是说"张三 → zs"这种整名首字母检索，在改动前后都
 * 不成立（改动前 三 会被随机编成某个字母）。现在能命中的是姓氏首字母
 * （搜 "z" 找到"张三"）与汉字直接包含（搜 "三" 找到"张三"），
 * 与 getInitial 的注释一致。
 */

describe('toPinyinInitials', () => {
  it('姓氏取真实声母首字母，名字里的字原样保留', () => {
    expect(toPinyinInitials('张三')).toBe('z三')
    expect(toPinyinInitials('李四')).toBe('l四')
    // 少数名字用字恰好在表内（国/文/明/华/成… 都是百家姓里的字）
    expect(toPinyinInitials('王文明')).toBe('wwm')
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

  /**
   * A17 · 未收录汉字不编声母。
   */
  it('未收录的汉字原样返回，不随机分配一个字母', () => {
    // 「三」不在 SURNAME_MAP 里（表里只有姓氏用字），这是最常见的未收录情形
    expect(toPinyinInitials('三')).toBe('三')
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

  it('姓氏的拼音首字母命中', () => {
    expect(pinyinMatch('z', '张三')).toBe(true)
    expect(pinyinMatch('l', '李四')).toBe(true)
    // 表里存了全拼（wang），但索引出来的只有首字母，全拼搜不到 —— 这是既有行为，
    // 不在本次改动范围内，写在这里免得日后误以为它支持全拼
    expect(pinyinMatch('wang', '王')).toBe(false)
    expect(pinyinMatch('w', '王')).toBe(true)
  })

  it('大小写不敏感', () => {
    expect(pinyinMatch('Z', '张三')).toBe(true)
    expect(pinyinMatch('Z', '张三')).toBe(true)
  })

  it('对不上就是不匹配（不能靠随机字母凑出来）', () => {
    expect(pinyinMatch('l', '张三')).toBe(false)
    expect(pinyinMatch('王', '张三')).toBe(false)
    expect(pinyinMatch('', '张三')).toBe(false)
    expect(pinyinMatch('x', '')).toBe(false)
  })

  /**
   * A17 回归：搜单个字母不能命中一个只因为带未收录字而被"随机分配"的学生。
   * 取名用生僻字（䶮、燚、甯…）在本科生里并不罕见，这条以前是稳定复现的假阳性。
   */
  it('未收录字不会让"随机"字母搜出一个不相干的人', () => {
    const rare = '䶮䶮'
    for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
      expect(pinyinMatch(letter, rare)).toBe(false)
    }
    expect(pinyinMatch('䶮', rare)).toBe(true) // 按字面那条路仍然搜得到
  })

  it('常见姓氏 + 未收录名：姓氏的拼音照样搜得到，未收录字不干扰', () => {
    const name = '张䶮'
    expect(toPinyinInitials(name)).toBe('z䶮')
    expect(pinyinMatch('z', name)).toBe(true)
    expect(pinyinMatch('shān', name)).toBe(false)
  })
})
