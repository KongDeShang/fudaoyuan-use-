import { describe, expect, it } from 'vitest'
import {
  backfillParticipants, migrateBackup, SCHEMA_MIGRATIONS, SCHEMA_VERSION
} from '../src/renderer/src/utils/backup.js'

describe('评议批次数据模型迁移（v8 → v9，§8.2）', () => {
  it('backfillParticipants：按 roundId 去重，无 studentId 标 identityPending', () => {
    const records = [
      { roundId: 'rr1', studentId: 's1', studentNo: '2026001', studentName: '张三', className: '机械 1 班' },
      { roundId: 'rr1', studentId: 's1', studentName: '张三' },
      { roundId: 'rr1', studentName: '李四', className: '机械 1 班' },
      { roundId: 'rr2', studentId: 's9', studentName: '王五' }
    ]
    const out = backfillParticipants('rr1', records)
    expect(out).toHaveLength(2)
    expect(out[0]).toMatchObject({ studentId: 's1', studentNo: '2026001', name: '张三', status: '参加' })
    expect(out[0].identityPending).toBeUndefined()
    expect(out[1]).toMatchObject({ studentId: '', name: '李四', identityPending: true })
  })

  it('migrateBackup：旧 module 映射 reviewType，并从荣誉/资助回填参与学生', () => {
    const data = {
      schemaVersion: 8,
      reviewRounds: [
        { id: 'rr1', module: 'finance', title: '国家励志奖学金', className: '机械 1 班', term: '2026春', reviewDate: '2026-03-01', committeeMembers: [], notes: '' }
      ],
      honor: [],
      finance: [
        { id: 'f1', roundId: 'rr1', studentId: 's1', studentNo: '2026001', studentName: '张三' },
        { id: 'f2', roundId: 'rr1', studentName: '李四' }
      ],
      students: []
    }
    const migrated = migrateBackup(data)
    expect(migrated.data.schemaVersion).toBe(10)
    const round = migrated.data.reviewRounds[0]
    expect(round.reviewType).toBe('资助')
    expect(round.module).toBe('finance')
    expect(round.participants).toHaveLength(2)
    expect(round.participants[0]).toMatchObject({ studentId: 's1', name: '张三', status: '参加' })
    expect(round.participants[1]).toMatchObject({ identityPending: true, name: '李四' })
    expect(round.deletedAt).toBeNull()
    expect(round.copiedFromRoundId).toBeNull()
    expect(round.resultSummary).toBe('')
  })

  it('迁移幂等：已有 reviewType/participants 不被覆盖，重复跑结果一致', () => {
    const data = {
      schemaVersion: 8,
      reviewRounds: [
        { id: 'rr1', module: 'honor', reviewType: '评优', participants: [{ studentId: 's1', name: '张三' }] }
      ],
      honor: [],
      finance: [],
      students: []
    }
    const first = migrateBackup(data).data
    const second = migrateBackup({ ...first }).data
    expect(second.reviewRounds[0].reviewType).toBe('评优')
    expect(second.reviewRounds[0].participants).toEqual([{ studentId: 's1', name: '张三' }])
  })

  it('SCHEMA_MIGRATIONS 键从 1 连续排到当前版本-1', () => {
    expect(Object.keys(SCHEMA_MIGRATIONS).map(Number).sort((a, b) => a - b))
      .toEqual(Array.from({ length: SCHEMA_VERSION - 1 }, (_, i) => i + 1))
  })
})
