import { describe, it, expect } from 'vitest'
import {
  extractAssertions, directionIn, splitSentences, UNITS, UP_WORDS, DOWN_WORDS
} from '../src/renderer/src/utils/ai/numberAssertions.js'

/**
 * 数字断言提取（第 1 期）。
 *
 * 与 extractNumbers 的差别就在这一层：那个只取数字字符串，这个还要取出单位与句子 ——
 * 单位错了、方向反了都只能靠这两样才看得出来。
 */

describe('extractAssertions：值 + 单位 + 所在句子', () => {
  it('取到值、原样文本与下标', () => {
    const out = extractAssertions('共 30 人')
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ raw: '30', value: 30, unit: '人' })
    expect(out[0].index).toBe(2)
  })

  it('单位取紧跟在数字后面的那个（中间隔着空格也算）', () => {
    expect(extractAssertions('缺勤 5 次')[0].unit).toBe('次')
    expect(extractAssertions('比例 12.5%')[0].unit).toBe('%')
    expect(extractAssertions('比例 12.5％')[0].unit).toBe('％')
  })

  it('**长的单位优先**：「个百分点」不能被切成「个」', () => {
    expect(extractAssertions('下降了 3 个百分点')[0].unit).toBe('个百分点')
    // 反过来，单个「个」仍然认得出来
    expect(extractAssertions('共 3 个班')[0].unit).toBe('个')
  })

  it('负数与小数', () => {
    expect(extractAssertions('-3.5 分')[0]).toMatchObject({ value: -3.5, unit: '分' })
  })

  it('没有单位时 unit 是空串（不是硬塞一个）', () => {
    expect(extractAssertions('共 3')[0].unit).toBe('')
  })

  it('sentence 是数字所在的那一句', () => {
    const out = extractAssertions('上学期挂科 3 人。本学期挂科 5 人。')
    expect(out[0].sentence).toBe('上学期挂科 3 人')
    expect(out[1].sentence).toBe('本学期挂科 5 人')
  })

  it('空输入不抛', () => {
    expect(extractAssertions('')).toEqual([])
    expect(extractAssertions(null)).toEqual([])
  })
})

describe('directionIn：只有明确的方向词才判', () => {
  it('上升/增加/提高一族算 up', () => {
    for (const w of ['上升', '增加', '提高', '增长']) expect(directionIn('挂科率' + w + '了'), w).toBe('up')
  })
  it('下降/减少/降低一族算 down', () => {
    for (const w of ['下降', '减少', '降低', '下滑']) expect(directionIn('挂科率' + w + '了'), w).toBe('down')
  })
  it('持平算 flat', () => {
    expect(directionIn('挂科率与上学期持平')).toBe('flat')
  })
  it('方向词同时出现（说不清）→ 空串，不猜', () => {
    expect(directionIn('有的上升有的下降')).toBe('')
  })
  it('没有方向词 → 空串（宁可漏判也不误判）', () => {
    expect(directionIn('挂科 3 人')).toBe('')
    expect(directionIn('数据有变化')).toBe('')
  })
})

describe('splitSentences', () => {
  it('按中文句读与换行切，空段丢掉', () => {
    expect(splitSentences('甲。乙！丙？丁；戊\n己')).toEqual(['甲', '乙', '丙', '丁', '戊', '己'])
  })
})

describe('单位表本身', () => {
  it('长的排在短的前面（否则先命中短单位，切出假单位）', () => {
    expect(UNITS.indexOf('个百分点')).toBeLessThan(UNITS.indexOf('个'))
    expect(UNITS.indexOf('次/人')).toBeLessThan(UNITS.indexOf('次'))
  })
  it('方向词表不含中性词（「变化」「调整」这类进来就会误判）', () => {
    for (const neutral of ['变化', '调整', '波动']) {
      expect(UP_WORDS).not.toContain(neutral)
      expect(DOWN_WORDS).not.toContain(neutral)
    }
  })
})
