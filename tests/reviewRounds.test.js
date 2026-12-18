import { describe, expect, it } from 'vitest'
import {
  linkedRecords, participantsOf, roundLabel, roundsFor, roundMaterialStats, syncParticipantsFromRecords
} from '../src/renderer/src/utils/reviewRounds.js'
import { missingCategories } from '../src/renderer/src/utils/attachments/policy.js'
import { SCHEMA_MIGRATIONS, SCHEMA_VERSION } from '../src/renderer/src/utils/backup.js'

const store = {
  reviewRounds: [
    { id: 'r1', module: 'honor', className: 'A班', term: '2026春', title: '国家励志评议', reviewDate: '2026-04-01' },
    { id: 'r2', module: 'honor', className: 'A班', term: '2026秋', title: '国家奖学金评议', reviewDate: '2026-10-01' },
    { id: 'r3', module: 'finance', className: 'A班', term: '2026秋', title: '助学金评议', reviewDate: '2026-10-02' }
  ],
  honor: [{ id: 'h1', studentName: '张三', title: '国家奖学金', roundId: 'r2' }],
  finance: [{ id: 'f1', studentName: '李四', type: '助学金', roundId: 'r3' }],
  attachments: [
    { id: 'a1', ownerType: 'reviewRound', ownerId: 'r2', category: 'reviewPhoto', name: 'a.jpg', deletedAt: '' },
    { id: 'a2', ownerType: 'reviewRound', ownerId: 'r2', category: 'committeeSheet', name: 'b.jpg', deletedAt: '' },
    { id: 'a3', ownerType: 'reviewRound', ownerId: 'r2', category: 'reviewRecord', name: 'c.pdf', deletedAt: '' },
    { id: 'a4', ownerType: 'reviewRound', ownerId: 'r2', category: 'reviewRecord', name: 'old.pdf', deletedAt: '2026-01-01' }
  ]
}

describe('reviewRounds', () => {
  it('按模块/班级/学期过滤，并按日期倒序', () => {
    expect(roundsFor(store, { module: 'honor', className: 'A班', term: '2026秋' }).map(r => r.id)).toEqual(['r2'])
    expect(roundsFor(store, { module: 'honor', className: 'A班' }).map(r => r.id)).toEqual(['r2', 'r1'])
    expect(roundsFor(store, { module: 'finance' }).map(r => r.id)).toEqual(['r3'])
  })

  it('标签、关联记录和材料完整度都只看当前批次', () => {
    expect(roundLabel(store, 'r2')).toBe('国家奖学金评议 · 2026-10-01')
    expect(linkedRecords(store, 'r2').map(r => r.id)).toEqual(['h1'])
    expect(roundMaterialStats(store, 'r2')).toMatchObject({ count: 3, complete: true })
    expect(missingCategories('reviewRound', store.attachments.filter(a => !a.deletedAt))).toEqual([])
    expect(roundMaterialStats(store, 'r1').missing.map(m => m.label)).toEqual(['评议照片', '小组签到/签名', '评议记录'])
  })

  it('v6→v7 只补两个空集合，不动已有数据', () => {
    expect(SCHEMA_VERSION).toBe(10)
    expect(typeof SCHEMA_MIGRATIONS[6]).toBe('function')
    const out = SCHEMA_MIGRATIONS[6]({ students: [{ id: 's1' }] })
    expect(out.reviewRounds).toEqual([])
    expect(out.partyMeetings).toEqual([])
    expect(out.students).toHaveLength(1)
  })

  it('v7→v8 旧荣誉默认个人，班级荣誉保持', () => {
    expect(typeof SCHEMA_MIGRATIONS[7]).toBe('function')
    const out = SCHEMA_MIGRATIONS[7]({
      honor: [
        { id: 'h1', studentName: '张三' },
        { id: 'h2', subjectType: 'class', className: 'A班' }
      ]
    })
    expect(out.honor[0].subjectType).toBe('personal')
    expect(out.honor[1].subjectType).toBe('class')
    expect(out.honor[1].className).toBe('A班')
  })

  it('participantsOf 读快照，缺失时按已关联记录回填；syncParticipantsFromRecords 可重算', () => {
    expect(participantsOf(store, 'r2')).toEqual([
      expect.objectContaining({ name: '张三', identityPending: true, status: '参加' })
    ])
    expect(syncParticipantsFromRecords(store, 'r3')).toEqual([
      expect.objectContaining({ name: '李四', identityPending: true })
    ])
    const withSnapshot = { ...store, reviewRounds: [{ id: 'r2', participants: [{ studentId: 's1', name: '张三' }] }] }
    expect(participantsOf(withSnapshot, 'r2')).toEqual([{ studentId: 's1', name: '张三' }])
  })
})
