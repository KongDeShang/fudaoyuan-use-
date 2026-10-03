import { describe, it, expect } from 'vitest'
import { isPsychCrisis, isPsychWatch } from '../src/renderer/src/utils/psych.js'

/**
 * 心理记录的口径。
 *
 * 这个模块存在的理由就是下面这两套 schema：示例数据写 `level`，
 * 「心理摸排」表单写 `riskLevel`，而**除 demo.js 外没有任何代码写 level**。
 * 所以任何只判 `p.level === '危机'` 的地方，对用户自己录入的数据恒为假
 * —— 首页「心理危机」长期显示 0，就是踩了这个。
 *
 * 这里锁的是"两套都认"，防止以后有人图省事又把条件写回单套。
 */
describe('isPsychCrisis', () => {
  it('认示例数据的 level="危机"', () => {
    expect(isPsychCrisis({ level: '危机', relieved: false })).toBe(true)
  })

  it('认心理摸排表单的 riskLevel="高危"', () => {
    expect(isPsychCrisis({ riskLevel: '高危' })).toBe(true)
  })

  it('中危/低危/正常都不算危机', () => {
    expect(isPsychCrisis({ riskLevel: '中危' })).toBe(false)
    expect(isPsychCrisis({ riskLevel: '低危' })).toBe(false)
    expect(isPsychCrisis({ riskLevel: '正常' })).toBe(false)
    expect(isPsychCrisis({ level: '关注' })).toBe(false)
  })

  it('已缓解的不算危机，但要明确写了 relieved=true 才算', () => {
    expect(isPsychCrisis({ level: '危机', relieved: true })).toBe(false)
    expect(isPsychCrisis({ riskLevel: '高危', relieved: true })).toBe(false)
    // 没有这个字段（旧数据 / 表单外的记录）不能当成已缓解
    expect(isPsychCrisis({ riskLevel: '高危' })).toBe(true)
    expect(isPsychCrisis({ riskLevel: '高危', relieved: undefined })).toBe(true)
  })

  it('空对象 / null 不炸', () => {
    expect(isPsychCrisis(null)).toBe(false)
    expect(isPsychCrisis(undefined)).toBe(false)
    expect(isPsychCrisis({})).toBe(false)
  })
})

describe('isPsychWatch', () => {
  it('认「关注」与「中危」', () => {
    expect(isPsychWatch({ level: '关注' })).toBe(true)
    expect(isPsychWatch({ riskLevel: '中危' })).toBe(true)
  })

  it('危机不算观察档（两档互斥，界面上是两种颜色）', () => {
    expect(isPsychWatch({ level: '危机' })).toBe(false)
    expect(isPsychWatch({ riskLevel: '高危' })).toBe(false)
  })

  it('已缓解的不再需要观察', () => {
    expect(isPsychWatch({ riskLevel: '中危', relieved: true })).toBe(false)
  })
})
