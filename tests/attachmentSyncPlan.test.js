import { describe, it, expect } from 'vitest'
import {
  attachmentSyncPlan, attachmentTransferPlan, transferByteSummary
} from '../src/renderer/src/apps/cadre/attachmentSync.js'

describe('R2-6 附件同步计划', () => {
  it('只列出本机缺失（按 sha256）的远端附件', () => {
    const a = 'a'.repeat(64)
    const b = 'b'.repeat(64)
    const c = 'c'.repeat(64)
    const d = 'd'.repeat(64)
    const plan = attachmentSyncPlan(
      [
        { sha256: a, ownerType: 'honor', ownerId: 'h1' },
        { sha256: b, ownerType: 'honor', ownerId: 'h2' }
      ],
      [
        { sha256: a, ownerType: 'honor', ownerId: 'h1', name: 'a.png' },
        { sha256: c, ownerType: 'honor', ownerId: 'h3', name: 'c.png' },
        { sha256: d, ownerType: 'honor', ownerId: 'h4', name: 'd.pdf' }
      ]
    )
    expect(plan.total).toBe(2)
    expect(plan.missing.map((e) => e.sha256)).toEqual([c, d])
  })

  it('sha256 为空的对端条目不算缺失（没有身份无法拉取）', () => {
    const valid = 'e'.repeat(64)
    const plan = attachmentSyncPlan([], [
      { name: 'x', sha256: '', ownerType: 'honor', ownerId: 'h1' },
      { name: 'y', sha256: valid, ownerType: 'honor', ownerId: 'h2' }
    ])
    expect(plan.total).toBe(1)
    expect(plan.missing[0].name).toBe('y')
  })

  it('同内容多归属合并成一个上传任务，并带上全部 ownerRefs', () => {
    const sha = 'f'.repeat(64)
    const plan = attachmentTransferPlan([
      { sha256: sha, ownerType: 'honor', ownerId: 'h1', name: '证书.jpg', bytes: 10 },
      { sha256: sha, ownerType: 'student', ownerId: 's1', name: '证书.jpg', bytes: 10 }
    ], [])
    expect(plan.uploads).toHaveLength(1)
    expect(plan.uploads[0].ownerRefs).toEqual([
      { ownerType: 'honor', ownerId: 'h1' },
      { ownerType: 'student', ownerId: 's1' }
    ])
    expect(plan.total).toBe(1)
  })

  it('按真实字节汇总多文件进度，文件大小未知时才回退到文件数', () => {
    expect(transferByteSummary([
      { key: 'download:a', bytes: 100 },
      { key: 'upload:b', bytes: 60 }
    ], new Map([['download:a', 40], ['upload:b', 30]]), 0)).toMatchObject({
      bytesTotal: 160,
      bytesTransferred: 70,
      percent: 44
    })
    expect(transferByteSummary([
      { key: 'x', bytes: 0 },
      { key: 'y', bytes: 0 }
    ], new Map(), 1)).toMatchObject({
      bytesTotal: 0,
      bytesTransferred: 0,
      percent: 50
    })
  })
})
