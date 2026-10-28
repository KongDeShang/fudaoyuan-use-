import { describe, expect, it, vi } from 'vitest'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'
import {
  addParticipants, archiveRound, canMutate, createRound, participantKey,
  copyRoundSettings, createRecordFromParticipant, linkRecordToRound,
  moveRecordToRound, reopenRound, restoreRound, setParticipantDecision,
  softDeleteRound, unlinkRecord
} from '../src/renderer/src/utils/review/commands.js'

function setup() {
  const store = { reviewRounds: [], honor: [], finance: [], students: [] }
  let seq = 0
  store.mutations = createMutationService({
    getCollection: name => store[name],
    markDirty: vi.fn(),
    actor: () => '王老师',
    role: () => 'counselor',
    deviceId: () => 'dev-a',
    now: () => '2026-10-26T00:00:00.000Z',
    createOperationId: () => `op-${++seq}`,
    onAudit: vi.fn(),
    getSyncState: () => ({ schemaVersion: 1, changes: [], outbox: [], batches: [] }),
    onSyncDirty: vi.fn()
  })
  return { store }
}

function makeRound(store, overrides = {}) {
  const result = createRound(store, {
    title: '国家励志奖学金评议',
    module: 'honor',
    className: '机械 1 班',
    term: '2026春',
    reviewDate: '2026-03-01',
    ...overrides
  })
  return result.data
}

function makeRecord(store, collection, overrides = {}) {
  const result = store.mutations.createRecord({
    collection,
    record: {
      id: `r-${store[collection].length + 1}`,
      studentName: '张三',
      title: '国家奖学金',
      type: '国家奖学金',
      roundId: '',
      ...overrides
    },
    reason: 'test:create-record'
  })
  return result.record
}

describe('评议命令层与状态机（§8.4/8.5）', () => {
  it('canMutate 状态机：草稿可改，已评议/已归档只读，归档/解锁/删除各有边界', () => {
    expect(canMutate({ status: 'draft' }, 'basics').allowed).toBe(true)
    expect(canMutate({ status: 'draft' }, 'roster').allowed).toBe(true)
    expect(canMutate({ status: 'draft' }, 'decision').allowed).toBe(true)
    expect(canMutate({ status: 'reviewed' }, 'basics').allowed).toBe(false)
    expect(canMutate({ status: 'reviewed' }, 'materials').allowed).toBe(true)
    expect(canMutate({ status: 'archived' }, 'materials').allowed).toBe(false)
    expect(canMutate({ status: 'archived' }, 'unlock').allowed).toBe(true)
    expect(canMutate({ status: 'draft' }, 'unlock').allowed).toBe(false)
    expect(canMutate({ status: 'archived' }, 'delete').allowed).toBe(true)
  })

  it('P-6：已评议可改基本信息、可重新打开；已归档需先解锁', () => {
    expect(canMutate({ status: 'reviewed' }, 'info').allowed).toBe(true)
    expect(canMutate({ status: 'draft' }, 'info').allowed).toBe(true)
    expect(canMutate({ status: 'archived' }, 'info').allowed).toBe(false)

    expect(canMutate({ status: 'reviewed' }, 'reopen').allowed).toBe(true)
    expect(canMutate({ status: 'draft' }, 'reopen').allowed).toBe(false)
    expect(canMutate({ status: 'archived' }, 'reopen').allowed).toBe(false)
    // 结论/名单仍按原规则锁住（重新打开后才可改）
    expect(canMutate({ status: 'reviewed' }, 'decision').allowed).toBe(false)
    expect(canMutate({ status: 'reviewed' }, 'roster').allowed).toBe(false)
  })

  it('createRound 创建草稿并带齐新字段', () => {
    const { store } = setup()
    const result = createRound(store, { title: '助学金评议', module: 'finance' })
    expect(result.ok).toBe(true)
    expect(result.data).toMatchObject({
      status: 'draft', reviewType: '资助', module: 'finance', participants: [], deletedAt: null
    })
    expect(store.reviewRounds).toHaveLength(1)
  })

  it('addParticipants 去重，重复添加返回 DUPLICATE', () => {
    const { store } = setup()
    const round = makeRound(store)
    const a = addParticipants(store, round.id, [{ studentId: 's1', name: '张三' }])
    expect(a.ok).toBe(true)
    expect(a.data.participants).toHaveLength(1)
    expect(addParticipants(store, round.id, [{ studentId: 's1', name: '张三' }]).code).toBe('DUPLICATE')
  })

  it('setParticipantDecision 改单个学生结论，已评议后拒绝', () => {
    const { store } = setup()
    const round = makeRound(store)
    addParticipants(store, round.id, [{ studentId: 's1', name: '张三' }])
    const r1 = setParticipantDecision(store, round.id, 's1', { decision: '推荐', result: '通过' })
    expect(r1.ok).toBe(true)
    expect(r1.data.participants[0]).toMatchObject({ decision: '推荐', result: '通过' })

    store.reviewRounds[0].status = 'reviewed'
    expect(setParticipantDecision(store, round.id, 's1', { decision: '不推荐' }).code).toBe('LOCKED')
  })

  it('archive/reopen/softDelete/restore 生命周期', () => {
    const { store } = setup()
    const round = makeRound(store)
    expect(archiveRound(store, round.id).ok).toBe(true)
    expect(store.reviewRounds[0].status).toBe('archived')
    expect(store.reviewRounds[0].archivedAt).toBeTruthy()
    expect(reopenRound(store, round.id).ok).toBe(true)
    expect(store.reviewRounds[0].status).toBe('draft')
    expect(softDeleteRound(store, round.id, '数据有误').ok).toBe(true)
    expect(store.reviewRounds[0].deletedAt).toBeTruthy()
    expect(restoreRound(store, round.id).ok).toBe(true)
    expect(store.reviewRounds[0].deletedAt).toBeNull()
  })

  it('班委端单班上下文：跨班操作被 FORBIDDEN 拒绝', () => {
    const { store } = setup()
    const round = makeRound(store, { className: '机械 2 班' })
    const ctx = { edition: 'cadre', className: '机械 1 班' }
    expect(addParticipants(store, round.id, [{ studentId: 's1', name: '张三' }], ctx).code).toBe('FORBIDDEN')
  })

  it('participantKey：有 studentId 用 studentId，否则用姓名', () => {
    expect(participantKey({ studentId: 's1', name: '张三' })).toBe('s1')
    expect(participantKey({ name: '李四' })).toBe('李四')
  })

  it('linkRecordToRound：空归属可关联，已归其他批返回 MOVE_REQUIRED，同批 DUPLICATE', () => {
    const { store } = setup()
    const round = makeRound(store)
    const other = makeRound(store, { title: '另一个批次' })
    const record = makeRecord(store, 'honor')

    expect(linkRecordToRound(store, 'honor', record.id, round.id).ok).toBe(true)
    expect(store.honor[0].roundId).toBe(round.id)
    expect(linkRecordToRound(store, 'honor', record.id, round.id).code).toBe('DUPLICATE')
    expect(linkRecordToRound(store, 'honor', record.id, other.id).code).toBe('MOVE_REQUIRED')
  })

  it('moveRecordToRound / unlinkRecord：移动后归新批，取消后清空', () => {
    const { store } = setup()
    const a = makeRound(store, { title: 'A 批' })
    const b = makeRound(store, { title: 'B 批' })
    const record = makeRecord(store, 'finance')
    linkRecordToRound(store, 'finance', record.id, a.id)

    expect(moveRecordToRound(store, 'finance', record.id, a.id, b.id).ok).toBe(true)
    expect(store.finance[0].roundId).toBe(b.id)
    expect(unlinkRecord(store, 'finance', record.id).ok).toBe(true)
    expect(store.finance[0].roundId).toBe('')
    expect(unlinkRecord(store, 'finance', record.id).code).toBe('DUPLICATE')
  })

  it('createRecordFromParticipant：按参与学生生成荣誉/资助，预填学生与评议', () => {
    const { store } = setup()
    const round = makeRound(store, { module: 'honor', term: '2026春' })
    const participant = { studentId: 's1', studentNo: '2026001', name: '张三' }

    const honor = createRecordFromParticipant(store, round.id, participant, 'honor')
    expect(honor.ok).toBe(true)
    expect(honor.data).toMatchObject({ studentId: 's1', studentName: '张三', roundId: round.id, subjectType: 'personal' })

    const finance = createRecordFromParticipant(store, round.id, participant, 'finance')
    expect(finance.ok).toBe(true)
    expect(finance.data).toMatchObject({ studentId: 's1', roundId: round.id, status: '已认定' })
  })

  it('copyRoundSettings：只复制类型/标题/小组/备注，不复制参与学生，记 copiedFromRoundId', () => {
    const { store } = setup()
    const source = makeRound(store, { notes: '公示到周五' })
    addParticipants(store, source.id, [{ studentId: 's1', name: '张三' }])

    const copy = copyRoundSettings(store, source.id)
    expect(copy.ok).toBe(true)
    expect(copy.data).toMatchObject({
      copiedFromRoundId: source.id,
      notes: '公示到周五',
      title: expect.stringContaining('副本'),
      participants: []
    })
    expect(copy.data.participants).toHaveLength(0)
  })
})
