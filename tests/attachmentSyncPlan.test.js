import { describe, it, expect } from 'vitest'
import { attachmentSyncPlan } from '../src/renderer/src/apps/cadre/attachmentSync.js'

describe('R2-6 附件同步计划', () => {
  it('只列出本机缺失（按 sha256）的远端附件', () => {
    const plan = attachmentSyncPlan(
      [{ sha256: 'aaa' }, { sha256: 'bbb' }],
      [{ sha256: 'aaa', name: 'a.png' }, { sha256: 'ccc', name: 'c.png' }, { sha256: 'ddd', name: 'd.pdf' }]
    )
    expect(plan.total).toBe(2)
    expect(plan.missing.map((e) => e.sha256)).toEqual(['ccc', 'ddd'])
  })

  it('sha256 为空的对端条目不算缺失（没有身份无法拉取）', () => {
    const plan = attachmentSyncPlan([], [{ name: 'x', sha256: '' }, { name: 'y', sha256: 'yyy' }])
    expect(plan.total).toBe(1)
    expect(plan.missing[0].name).toBe('y')
  })
})
