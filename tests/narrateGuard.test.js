import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * 叙述层接上双轨核对之后的行为（第 1 期接线验收）。
 *
 * 这里换掉的**只有"真正去生成"那一脚**（llmClient），开关判断、校验链、回退文案
 * 全部用真货 —— 换成假的就等于把要测的规则一起测掉了。
 *
 * 每个用例用**不同的结论**：narrate.js 按结论原文做内存缓存，共用一句话会让
 * 第二个用例直接吃到第一个的缓存，测出来的东西就变了。
 */

vi.mock('../src/renderer/src/utils/llmClient', () => ({
  llmAvailable: () => true,
  llmStatus: async () => ({ state: 'ready' }),
  llmLoad: async () => ({ ok: true }),
  llmGenerate: async () => ({ ok: true, text: globalThis.__gen })
}))

import { narrateConclusionStream, narrateFallbackLabel } from '../src/renderer/src/utils/ai/narrate'

beforeEach(() => { globalThis.__gen = '' })

const run = (conclusion, generated, opts) => {
  globalThis.__gen = generated
  return narrateConclusionStream(conclusion, opts)
}

describe('忠实复述照常放行（新护栏不能把正常的也判死）', () => {
  it('数字与结论一致 → local', async () => {
    const r = await run('本月完成 15 人次谈话。', '本月完成了 15 人次谈话。')
    expect(r.mode).toBe('local')
    expect(r.text).toContain('15')
  })
})

describe('四类注入都必须回退', () => {
  it('新造数字 → number-mismatch', async () => {
    const r = await run('本月完成 16 人次谈话。', '本月完成 20 人次谈话。')
    expect(r.mode).toBe('fallback')
    expect(r.reason).toBe('number-mismatch')
    expect(r.violations).toContain('unknown-number')
  })

  it('数字对、单位错 → number-mismatch（这一类比「新造数字」更难发现）', async () => {
    const r = await run('缺勤率 12%。', '本月本班缺勤 12 人。')
    expect(r.mode).toBe('fallback')
    expect(r.violations).toContain('unit-mismatch')
  })

  it('方向反转 → number-mismatch（只比数字集合永远拦不住）', async () => {
    const r = await run('挂科率比上学期下降 3 个百分点。', '挂科率比上学期上升 3 个百分点。')
    expect(r.mode).toBe('fallback')
    expect(r.violations).toContain('direction-conflict')
  })

  it('提到本次之外的人 → entity-mismatch（与数字分开说）', async () => {
    const r = await run('计算机1班共 30 人。', '计算机1班 30 人，李四也算一个。', {
      knownEntities: ['张伟', '李四']
    })
    expect(r.mode).toBe('fallback')
    expect(r.reason).toBe('entity-mismatch')
    expect(r.violations).toContain('entity-violation')
  })
})

describe('占位符回填：让数字不可能写错的那条路', () => {
  it('模型写 {{n1}} → 回填权威原值，仍然 local', async () => {
    const r = await run('缺勤率 12%。', '经统计，本班缺勤率为 {{n1}}，与上月接近。')
    expect(r.mode).toBe('local')
    expect(r.text).toContain('12%')
    expect(r.text).not.toContain('{{n1}}')
    expect(r.placeholders).toBe(1)
  })

  it('越界的占位符不回填，并因此被判回退（宁可不润色）', async () => {
    const r = await run('缺勤率 13%。', '经统计，本班缺勤率为 {{n9}}。')
    expect(r.mode).toBe('fallback')
  })
})

describe('回退文案', () => {
  it('编造实体有自己的说法，不并进数字那条', async () => {
    expect(narrateFallbackLabel('entity-mismatch')).toContain('这次没问到的学生')
    expect(narrateFallbackLabel('number-mismatch')).toContain('和你的数据对不上')
  })
})
