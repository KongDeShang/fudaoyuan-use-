import { describe, it, expect } from 'vitest'
import { ok, fail, clampObservation, toObservation, isToolResult, MAX_OBSERVATION_CHARS } from '../src/renderer/src/utils/ai/toolResult.js'

/**
 * 工具结果信封（第 3 期）。
 *
 * 这个文件的价值全在**纪律**上：有界、数字带着走、失败也是结果。
 * 所以用例名写的都是"不许"——不许无限长、不许悄悄截断、不许把非有限的数字混进去。
 */

describe('ok：成功结果的规范化', () => {
  it('裸数字与对象都能收，统一成 {value, unit, raw, label}', () => {
    const r = ok('t', { text: 'x', numbers: [3, { value: 12.5, unit: '%', label: '及格率' }] })
    expect(r.numbers).toEqual([
      { value: 3, unit: '', raw: '3', label: '' },
      { value: 12.5, unit: '%', raw: '12.5', label: '及格率' }
    ])
  })

  it('非有限数一律丢掉（NaN / Infinity / null 不许混进去）', () => {
    const r = ok('t', { numbers: [1, NaN, Infinity, null, undefined, 'abc'] })
    expect(r.numbers.map(n => n.value)).toEqual([1])
  })

  it('实体去重、去空白；空串不算实体', () => {
    const r = ok('t', { entities: ['张伟', '张伟', '  ', '', null, '计算机1班'] })
    expect(r.entities).toEqual(['张伟', '计算机1班'])
  })

  it('形状：ok/toolId/text 齐全，meta 原样带走', () => {
    const r = ok('class.score', { text: '共 3 科', meta: { n: 3 } })
    expect(r).toMatchObject({ ok: true, toolId: 'class.score', text: '共 3 科', meta: { n: 3 } })
    expect(isToolResult(r)).toBe(true)
  })

  it('缺 text 时给空串而不是 undefined（序列化出去会是 "undefined"）', () => {
    expect(ok('t').text).toBe('')
    expect(ok('t', { text: null }).text).toBe('')
  })
})

describe('fail：失败也是一种结果', () => {
  it('缺 error 时兜一句，不会变成空串', () => {
    expect(fail('t').error).toBeTruthy()
    expect(fail('t', '').error).toBeTruthy()
  })
  it('hint 是给模型的下一步提示', () => {
    expect(fail('t', '没找到', { hint: '换个说法' }).hint).toBe('换个说法')
    expect(fail('t', '没找到').hint).toBe('')
  })
})

describe('clampObservation：有界，且截断要**说出来**', () => {
  it('没超上界时一个字都不动', () => {
    expect(clampObservation('短文本')).toBe('短文本')
    expect(clampObservation('x'.repeat(MAX_OBSERVATION_CHARS))).toHaveLength(MAX_OBSERVATION_CHARS)
  })
  it('超了要截断，并在结尾写明原长（悄悄少半截会让模型基于残缺信息继续推理）', () => {
    const long = 'y'.repeat(MAX_OBSERVATION_CHARS + 200)
    const out = clampObservation(long)
    expect(out.length).toBeGreaterThan(MAX_OBSERVATION_CHARS)
    expect(out).toContain('已截断')
    expect(out).toContain(String(long.length))
  })
  it('上界可以按调用方给', () => {
    expect(clampObservation('0123456789', 4)).toContain('已截断')
  })
})

describe('toObservation：给模型看的那一段', () => {
  it('成功 → 正文', () => {
    expect(toObservation(ok('t', { text: '共 3 科' }))).toBe('共 3 科')
  })
  it('失败 → 工具名 + 原因 + 提示（模型据此换一条路）', () => {
    const s = toObservation(fail('student.lookup', '名册里没有「张三」', { hint: '确认姓名' }))
    expect(s).toContain('student.lookup')
    expect(s).toContain('名册里没有')
    expect(s).toContain('确认姓名')
  })
  it('非结果对象 → 一句占位，不抛', () => {
    expect(toObservation(null)).toBeTruthy()
    expect(toObservation(123)).toBeTruthy()
  })
})

  it('**null / 空串不是 0**：算不出来的数字必须整条丢掉（0 会被当成「真的是 0」）', () => {
    const r = ok('t', { numbers: [{ value: null, label: '完成率' }, { value: '', label: '空' }] })
    expect(r.numbers).toEqual([])
  })
