import { describe, it, expect } from 'vitest'
import { buildAuthority, verifyNarration, applyPlaceholders } from '../src/renderer/src/utils/ai/verifier.js'
import { guardNarration, guardLabel, SEVERITY, ACTION } from '../src/renderer/src/utils/ai/answerGuard.js'
import { checkInvariants } from '../src/renderer/src/utils/ai/invariants.js'

/**
 * 幻觉防御的对抗用例（第 1 期验收口径）。
 *
 * 四类注入 —— 错误数字 / 错误单位 / 方向反转 / 编造实体 —— 都必须落到「回退」，
 * 而一次忠实的复述必须落到「通过」。少一类覆盖，就等于那一类幻觉会原样上屏。
 * 另有第五类：值本身不成立（150%），由 invariants 判。
 *
 * 判据取的是**级别与原因**，不是某段具体文案 —— 文案会改，级别不能改。
 */

const CONCLUSION = '机械2301班共 30 人，挂科 3 人，挂科率 10%。'
const AUTHORITY = buildAuthority(CONCLUSION, { entities: ['机械2301班', '张伟'] })
const KNOWN = ['张伟', '李四', '王五']

describe('对抗一：忠实复述 → 通过（不能把正常的也判死）', () => {
  it('同数字、同单位、无方向冲突 → pass / show', () => {
    const r = guardNarration({
      text: '机械2301班 30 人里有 3 人挂科，挂科率 10%。',
      authority: AUTHORITY,
      knownEntities: KNOWN
    })
    expect(r.level).toBe('pass')
    expect(r.action).toBe('show')
    expect(r.issues).toEqual([])
  })
})

describe('对抗二：模型新造数字 → 回退', () => {
  it('权威里没有 20，模型说了 20 人 → unknown-number / rollback', () => {
    const r = guardNarration({
      text: '机械2301班 30 人里有 20 人挂科。',
      authority: AUTHORITY,
      knownEntities: KNOWN
    })
    expect(r.level).toBe('rollback')
    expect(r.action).toBe('fallback')
    expect(r.reasons).toContain('unknown-number')
  })

  it('Agent 路径可放宽成「待核实」（策略可换，核对事实只有一份）', () => {
    const r = guardNarration({
      text: '机械2301班 30 人里有 20 人挂科。',
      authority: AUTHORITY,
      knownEntities: KNOWN,
      policy: { unknownNumber: 'suspect' }
    })
    expect(r.level).toBe('suspect')
    expect(r.action).toBe('annotate')
  })
})

describe('对抗三：数字对、单位错 → 回退', () => {
  it('权威是 15%，模型写成 15 人 → unit-mismatch', () => {
    const auth = buildAuthority('挂科率 15%。')
    const r = guardNarration({ text: '挂科 15 人。', authority: auth })
    expect(r.level).toBe('rollback')
    expect(r.reasons).toContain('unit-mismatch')
  })

  it('权威没写单位时不比单位（免得凭空判错）', () => {
    const auth = buildAuthority('共 15。')
    const r = guardNarration({ text: '共 15 人。', authority: auth })
    expect(r.level).toBe('pass')
  })
})

describe('对抗四：方向反转 → 回退（只比数字集合永远拦不住）', () => {
  it('权威说「下降 3 个百分点」，模型说「上升 3 个百分点」→ direction-conflict', () => {
    const auth = buildAuthority('挂科率比上学期下降 3 个百分点。')
    const r = guardNarration({ text: '挂科率比上学期上升 3 个百分点。', authority: auth })
    expect(r.level).toBe('rollback')
    expect(r.reasons).toContain('direction-conflict')
  })

  it('方向一致时通过（下降还是下降）', () => {
    const auth = buildAuthority('挂科率比上学期下降 3 个百分点。')
    const r = guardNarration({ text: '这学期挂科率下降 3 个百分点。', authority: auth })
    expect(r.level).toBe('pass')
  })

  it('权威那一句没有方向词时不做方向判断（漏判优于误判）', () => {
    const auth = buildAuthority('挂科 3 人。')
    const r = guardNarration({ text: '挂科 3 人，比上个月上升了。', authority: auth })
    expect(r.reasons).not.toContain('direction-conflict')
  })
})

describe('对抗五：编造实体 → 回退', () => {
  it('提到了数据里存在、但不在本次事实里的学生 → entity-violation', () => {
    const r = guardNarration({
      text: '机械2301班 30 人，李四也挂科了。',
      authority: AUTHORITY,
      knownEntities: KNOWN
    })
    expect(r.level).toBe('rollback')
    expect(r.reasons).toContain('entity-violation')
  })

  it('本次事实里允许的名字不算编造', () => {
    const r = guardNarration({
      text: '张伟所在的机械2301班 30 人。',
      authority: AUTHORITY,
      knownEntities: KNOWN
    })
    expect(r.reasons).not.toContain('entity-violation')
  })

  it('单字名不参与实体核对（命中率太高、误伤太大）', () => {
    const r = guardNarration({ text: '王五在班里。', authority: buildAuthority('班里共 3 人。'), knownEntities: ['王'] })
    expect(r.reasons).not.toContain('entity-violation')
  })
})

describe('不变量：值本身不成立', () => {
  it('150% 判死（百分比是部分占整体）', () => {
    const v = checkInvariants([{ raw: '150', value: 150, unit: '%' }])
    expect(v.violations[0].kind).toBe('percent-range')
  })

  it('负数条数判死，但负数「个百分点」是合法的（下降 3 个百分点）', () => {
    expect(checkInvariants([{ raw: '-3', value: -3, unit: '人' }]).violations[0].kind).toBe('negative-count')
    expect(checkInvariants([{ raw: '-3', value: -3, unit: '个百分点' }]).violations).toEqual([])
  })

  it('不变量不成立时守卫整体回退', () => {
    const r = guardNarration({ text: '覆盖率 150%。', authority: buildAuthority('覆盖率 150%。') })
    expect(r.level).toBe('rollback')
    expect(r.reasons).toContain('invariant')
  })
})

describe('策略表与文案', () => {
  it('默认每一类都是 rollback（叙述层宁可不润色）', () => {
    for (const k of ['unknown-number', 'unit-mismatch', 'direction-conflict', 'entity-violation', 'invariant']) {
      expect(SEVERITY[k], k).toBe('rollback')
    }
  })
  it('动作表：pass→show / suspect→annotate / rollback→fallback', () => {
    expect(ACTION).toEqual({ pass: 'show', suspect: 'annotate', rollback: 'fallback' })
  })
  it('回退文案与叙述层现有措辞一致（同一次回退不能有两种说法）', () => {
    expect(guardLabel('rollback')).toBe('改写与原始内容核对不一致，已展示原始结论')
    expect(guardLabel('pass')).toBe('')
  })
})

describe('核对器本身：拿结论自校对必须是干净的', () => {
  it('把权威原文原样送去核对 → 无任何 issue（否则正常结论会被自己判死）', () => {
    const { issues } = verifyNarration({ text: CONCLUSION, authority: AUTHORITY, knownEntities: KNOWN })
    expect(issues).toEqual([])
  })
})

describe('applyPlaceholders：模型只写槽位，数字由我们填', () => {
  const auth = buildAuthority('挂科 3 人，缺勤率 12%。')

  it('{{n1}} / {{n2}} 按结论里数字出现的顺序回填原值+单位', () => {
    const r = applyPlaceholders('挂科 {{n1}}，缺勤率 {{n2}}。', auth)
    expect(r.text).toBe('挂科 3人，缺勤率 12%。')
    expect(r.used).toBe(2)
  })

  it('大小写都认（{{N1}} 也一样）', () => {
    expect(applyPlaceholders('{{N1}}', auth).text).toBe('3人')
  })

  it('越界的占位符原样留着 —— 它里面的数字会被判成 unknown-number', () => {
    const r = applyPlaceholders('{{n9}}', auth)
    expect(r.text).toBe('{{n9}}')
    expect(r.used).toBe(0)
  })

  it('没有占位符时一个字都不动', () => {
    expect(applyPlaceholders('挂科 3 人。', auth)).toEqual({ text: '挂科 3 人。', used: 0 })
  })
})
