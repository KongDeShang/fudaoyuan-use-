/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 评议批次命令层（§8.4 / §8.5）。
 *
 * 纯逻辑、可脱离 Vue 测：所有写操作经统一 mutation，并先过一道状态机门禁。
 * 结果码统一为 OK / NOT_FOUND / CONFLICT / LOCKED / INVALID / DUPLICATE /
 * FORBIDDEN / OFFLINE。班委端单班上下文由 ctx.className 校验，不在业务里散写 isCadre。
 */

import { getMutationService } from '../../stores/mutation'
import { roundById } from '../reviewRounds'

export const REVIEW_STATUS = {
  DRAFT: 'draft',
  REVIEWED: 'reviewed',
  ARCHIVED: 'archived'
}

/** @param {any} v @returns {string} */
function text(v) {
  return String(v == null ? '' : v)
}

/** @param {string} code @param {string} message @param {any} [data] */
function fail(code, message, data = null) {
  return { ok: false, code, message, data }
}

/** @param {any} [data] */
function ok(data = null) {
  return { ok: true, code: 'OK', message: '', data }
}

/**
 * 状态机门禁（§8.5）。`kind` 是动作类别：
 * basics 基本信息 / roster 增删学生 / decision 改状态与结论 / materials 材料 /
 * link 关联与生成记录 / archive 归档 / unlock 解锁 / delete 软删除。
 *
 * @param {any} round
 * @param {'basics'|'info'|'reopen'|'roster'|'decision'|'materials'|'link'|'archive'|'unlock'|'delete'} kind
 * @returns {{allowed:boolean, code:string, message:string}}
 */
export function canMutate(round, kind) {
  if (!round) return { allowed: false, code: 'NOT_FOUND', message: '评议批次不存在' }
  if (round.deletedAt) return { allowed: false, code: 'FORBIDDEN', message: '批次已在回收站' }
  const status = text(round.status) || REVIEW_STATUS.DRAFT
  const readable = status !== REVIEW_STATUS.DRAFT
  const archived = status === REVIEW_STATUS.ARCHIVED

  if (kind === 'basics') {
    return readable
      ? { allowed: false, code: 'LOCKED', message: '已评议/已归档的批次，基本信息只读' }
      : { allowed: true, code: '', message: '' }
  }
  // P-6：已评议批次允许修改基本信息（标题/日期/成员/备注）；归档仍需先解锁。
  if (kind === 'info') {
    return archived
      ? { allowed: false, code: 'LOCKED', message: '已归档的批次请先解锁再编辑基本信息' }
      : { allowed: true, code: '', message: '' }
  }
  // P-6：已评议批次可以「重新打开」回到草稿；归档先解锁。
  if (kind === 'reopen') {
    if (archived) return { allowed: false, code: 'LOCKED', message: '已归档的批次请先解锁' }
    if (!readable) return { allowed: false, code: 'NOT_NEEDED', message: '草稿不需要重新打开' }
    return { allowed: true, code: '', message: '' }
  }
  if (kind === 'roster' || kind === 'decision') {
    return readable
      ? { allowed: false, code: 'LOCKED', message: '已评议/已归档的批次，学生名单与结论只读' }
      : { allowed: true, code: '', message: '' }
  }
  if (kind === 'materials' || kind === 'link') {
    return archived
      ? { allowed: false, code: 'LOCKED', message: '已归档的批次不能改材料或关联' }
      : { allowed: true, code: '', message: '' }
  }
  if (kind === 'archive') {
    return archived
      ? { allowed: false, code: 'LOCKED', message: '批次已归档' }
      : { allowed: true, code: '', message: '' }
  }
  if (kind === 'unlock') {
    return archived
      ? { allowed: true, code: '', message: '' }
      : { allowed: false, code: 'LOCKED', message: '只有已归档的批次能解锁' }
  }
  if (kind === 'delete') {
    return { allowed: true, code: '', message: '' }
  }
  return { allowed: false, code: 'INVALID', message: '未知动作' }
}

/** 班委端单班上下文：round 必须落在当前班级内。 */
/** @param {any} round @param {any} ctx */
function inScope(round, ctx) {
  if (!ctx || text(ctx.edition) !== 'cadre') return true
  const cls = text(ctx.className)
  if (!cls) return true
  return text(round && round.className) === cls
}

/** @param {string} id */
function newId(id) {
  return id || `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** 参与学生唯一键：优先 studentId，否则姓名（待确认学生）。 */
/** @param {any} participant */
export function participantKey(participant) {
  const id = text(participant && participant.studentId)
  return id || text(participant && participant.name)
}

/** @param {any} store */
function mutationOf(store) {
  return store && store.mutations && typeof store.mutations.applyBatch === 'function'
    ? store.mutations
    : getMutationService(store)
}

/**
 * 新建评议批次。
 * @param {any} store
 * @param {{title:string, module:string, className?:string, term?:string,
 *   reviewDate?:string, committeeMembers?:any[], notes?:string}} payload
 * @param {{edition?:string, className?:string}} [ctx]
 */
export function createRound(store, payload, ctx = {}) {
  const title = text(payload && payload.title)
  if (!title) return fail('INVALID', '评议标题不能为空')
  const moduleName = text(payload && payload.module) === 'finance' ? 'finance' : 'honor'
  const record = {
    id: newId(''),
    title,
    module: moduleName,
    reviewType: moduleName === 'finance' ? '资助' : '评优',
    className: text(payload && payload.className),
    term: text(payload && payload.term),
    reviewDate: text(payload && payload.reviewDate),
    status: REVIEW_STATUS.DRAFT,
    committeeMembers: Array.isArray(payload && payload.committeeMembers) ? payload.committeeMembers : [],
    participants: [],
    resultSummary: '',
    publicityDate: '',
    reviewedAt: null,
    archivedAt: null,
    deletedAt: null,
    deletedReason: '',
    copiedFromRoundId: null,
    notes: text(payload && payload.notes),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
  const result = mutationOf(store).createRecord({
    collection: 'reviewRounds', record, reason: 'review-round:create'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '创建失败')
  return ok(result.record)
}

/**
 * 追加参与学生（去重）。只在草稿态允许。
 * @param {any} store
 * @param {string} roundId
 * @param {Array<{studentId?:string, studentNo?:string, name:string, className?:string}>} participants
 * @param {{edition?:string, className?:string}} [ctx]
 */
export function addParticipants(store, roundId, participants, ctx = {}) {
  const round = roundById(store, roundId)
  const gate = canMutate(round, 'roster')
  if (!gate.allowed) return fail(gate.code, gate.message)
  if (!inScope(round, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const existing = new Set((round.participants || []).map(participantKey))
  const additions = (Array.isArray(participants) ? participants : [])
    .map((/** @type {any} */ p) => ({
      studentId: text(p && p.studentId),
      studentNo: text(p && p.studentNo),
      name: text(p && p.name),
      className: text(p && p.className),
      status: '参加',
      decision: '',
      result: '',
      remark: ''
    }))
    .filter(p => p.name && !existing.has(participantKey(p)))
  if (!additions.length) return fail('DUPLICATE', '这些学生已在名单中')
  const patch = { participants: [...(round.participants || []), ...additions] }
  const result = mutationOf(store).updateRecord({
    collection: 'reviewRounds', id: round.id, patch,
    expectedRevision: round.revision, reason: 'review-round:add-participants'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '保存失败')
  return ok(result.record)
}

/**
 * 设单个学生的参与状态 / 结论 / 说明。只在草稿态允许。
 * @param {any} store
 * @param {string} roundId
 * @param {string} key studentId 或姓名
 * @param {{status?:string, decision?:string, result?:string, remark?:string}} patch
 * @param {{edition?:string, className?:string}} [ctx]
 */
export function setParticipantDecision(store, roundId, key, patch, ctx = {}) {
  const round = roundById(store, roundId)
  const gate = canMutate(round, 'decision')
  if (!gate.allowed) return fail(gate.code, gate.message)
  if (!inScope(round, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const participants = (round.participants || []).map((/** @type {any} */ p) => {
    if (participantKey(p) !== key) return p
    return {
      ...p,
      status: patch.status === undefined ? p.status : text(patch.status),
      decision: patch.decision === undefined ? p.decision : text(patch.decision),
      result: patch.result === undefined ? p.result : text(patch.result),
      remark: patch.remark === undefined ? p.remark : text(patch.remark)
    }
  })
  if (!participants.some((/** @type {any} */ p) => participantKey(p) === key)) return fail('NOT_FOUND', '名单里没有这个学生')
  const result = mutationOf(store).updateRecord({
    collection: 'reviewRounds', id: round.id, patch: { participants },
    expectedRevision: round.revision, reason: 'review-round:decision'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '保存失败')
  return ok(result.record)
}

/** 归档：draft/reviewed 可归档，写 archivedAt。 */
/** @param {any} store @param {string} roundId @param {{edition?:string, className?:string}} [ctx] */
export function archiveRound(store, roundId, ctx = {}) {
  const round = roundById(store, roundId)
  const gate = canMutate(round, 'archive')
  if (!gate.allowed) return fail(gate.code, gate.message)
  if (!inScope(round, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const result = mutationOf(store).updateRecord({
    collection: 'reviewRounds', id: round.id,
    patch: { status: REVIEW_STATUS.ARCHIVED, archivedAt: new Date().toISOString() },
    expectedRevision: round.revision, reason: 'review-round:archive'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '保存失败')
  return ok(result.record)
}

/** 解锁：已归档 → 草稿。 */
/** @param {any} store @param {string} roundId @param {{edition?:string, className?:string}} [ctx] */
export function reopenRound(store, roundId, ctx = {}) {
  const round = roundById(store, roundId)
  const gate = canMutate(round, 'unlock')
  if (!gate.allowed) return fail(gate.code, gate.message)
  if (!inScope(round, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const result = mutationOf(store).updateRecord({
    collection: 'reviewRounds', id: round.id,
    patch: { status: REVIEW_STATUS.DRAFT, archivedAt: null },
    expectedRevision: round.revision, reason: 'review-round:reopen'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '保存失败')
  return ok(result.record)
}

/** 软删除：进回收站（deletedAt），可由恢复命令复活。 */
/** @param {any} store @param {string} roundId @param {string} [reasonText] @param {{edition?:string, className?:string}} [ctx] */
export function softDeleteRound(store, roundId, reasonText = '', ctx = {}) {
  const round = roundById(store, roundId)
  const gate = canMutate(round, 'delete')
  if (!gate.allowed) return fail(gate.code, gate.message)
  if (!inScope(round, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const result = mutationOf(store).updateRecord({
    collection: 'reviewRounds', id: round.id,
    patch: { deletedAt: new Date().toISOString(), deletedReason: text(reasonText) },
    expectedRevision: round.revision, reason: 'review-round:soft-delete'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '保存失败')
  return ok(result.record)
}

/** 恢复：清掉 deletedAt 复活。 */
/** @param {any} store @param {string} roundId @param {{edition?:string, className?:string}} [ctx] */
export function restoreRound(store, roundId, ctx = {}) {
  const round = roundById(store, roundId)
  if (!round) return fail('NOT_FOUND', '评议批次不存在')
  if (!inScope(round, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const result = mutationOf(store).updateRecord({
    collection: 'reviewRounds', id: round.id,
    patch: { deletedAt: null, deletedReason: '' },
    expectedRevision: round.revision, reason: 'review-round:restore'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '保存失败')
  return ok(result.record)
}

/**
 * 把一条荣誉/资助记录关联到评议批次（只认「尚未归入评议」的记录）。
 * 已归入其他批次时返回 MOVE_REQUIRED，由调用方确认后走 moveRecordToRound。
 *
 * @param {any} store
 * @param {string} collection 'honor' | 'finance'
 * @param {string} recordId
 * @param {string} roundId
 * @param {{edition?:string, className?:string}} [ctx]
 */
export function linkRecordToRound(store, collection, recordId, roundId, ctx = {}) {
  const round = roundById(store, roundId)
  const gate = canMutate(round, 'link')
  if (!gate.allowed) return fail(gate.code, gate.message)
  if (!inScope(round, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const list = Array.isArray(store?.[collection]) ? store[collection] : []
  const record = list.find(r => r && String(r.id) === String(recordId))
  if (!record) return fail('NOT_FOUND', '记录不存在')
  if (record.roundId === round.id) return fail('DUPLICATE', '这条记录已经关联到该批次')
  if (record.roundId) return fail('MOVE_REQUIRED', '这条记录已归入其他评议，需要先移动')
  const result = mutationOf(store).updateRecord({
    collection, id: record.id, patch: { roundId: round.id },
    expectedRevision: record.revision, reason: 'review-record:link'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '关联失败')
  return ok(result.record)
}

/** 移动记录：从一个评议批次改到另一个（调用方需先向用户确认，不静默覆盖）。 */
/** @param {any} store @param {string} collection @param {string} recordId
 *  @param {string} fromRoundId @param {string} toRoundId @param {{edition?:string, className?:string}} [ctx] */
export function moveRecordToRound(store, collection, recordId, fromRoundId, toRoundId, ctx = {}) {
  const target = roundById(store, toRoundId)
  const gate = canMutate(target, 'link')
  if (!gate.allowed) return fail(gate.code, gate.message)
  if (!inScope(target, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const list = Array.isArray(store?.[collection]) ? store[collection] : []
  const record = list.find(r => r && String(r.id) === String(recordId))
  if (!record) return fail('NOT_FOUND', '记录不存在')
  if (record.roundId !== String(fromRoundId)) {
    return fail('CONFLICT', '记录的归属已经变化，请刷新后重试')
  }
  const result = mutationOf(store).updateRecord({
    collection, id: record.id, patch: { roundId: target.id },
    expectedRevision: record.revision, reason: 'review-record:move'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '移动失败')
  return ok(result.record)
}

/** 取消关联：清掉 roundId。 */
/** @param {any} store @param {string} collection @param {string} recordId @param {{edition?:string, className?:string}} [ctx] */
export function unlinkRecord(store, collection, recordId, ctx = {}) {
  const list = Array.isArray(store?.[collection]) ? store[collection] : []
  const record = list.find(r => r && String(r.id) === String(recordId))
  if (!record) return fail('NOT_FOUND', '记录不存在')
  if (!record.roundId) return fail('DUPLICATE', '这条记录没有归入任何评议')
  const round = roundById(store, record.roundId)
  if (round && !canMutate(round, 'link').allowed) {
    return fail('LOCKED', '所属评议已归档，不能取消关联')
  }
  if (round && !inScope(round, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const result = mutationOf(store).updateRecord({
    collection, id: record.id, patch: { roundId: '' },
    expectedRevision: record.revision, reason: 'review-record:unlink'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '取消关联失败')
  return ok(result.record)
}

/**
 * 从参与学生生成一条荣誉/资助记录（预填学生/学期/评议，roundId 只读关联）。
 * 生成后仍需用户补全标题/等级等，所以类型/标题给空、日期取评议日期。
 *
 * @param {any} store
 * @param {string} roundId
 * @param {any} participant 参与学生快照
 * @param {'honor'|'finance'} collection
 * @param {{edition?:string, className?:string}} [ctx]
 */
export function createRecordFromParticipant(store, roundId, participant, collection, ctx = {}) {
  const round = roundById(store, roundId)
  const gate = canMutate(round, 'link')
  if (!gate.allowed) return fail(gate.code, gate.message)
  if (!inScope(round, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const base = {
    studentId: text(participant && participant.studentId),
    studentNo: text(participant && participant.studentNo),
    studentName: text(participant && participant.name),
    date: text(round.reviewDate),
    term: text(round.term),
    roundId: round.id
  }
  const record = collection === 'finance'
    ? {
        ...base,
        type: '', level: '', basis: '', amount: 0, reason: '',
        status: '已认定', notes: ''
      }
    : {
        ...base,
        subjectType: 'personal', title: '', type: '', subtype: '', level: '',
        issuer: '', notes: ''
      }
  const result = mutationOf(store).createRecord({
    collection, record: { id: newId(''), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...record },
    reason: 'review-record:create-from-participant'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '生成失败')
  return ok(result.record)
}

/**
 * 复制评议设置：从 sourceRoundId 复制类型/标题/小组/备注，新建一个草稿批次，
 * 记录 copiedFromRoundId。不复制参与学生与材料（§8.5 明确「只复制类型/标题/小组/备注」）。
 *
 * @param {any} store
 * @param {string} sourceRoundId
 * @param {{edition?:string, className?:string}} [ctx]
 */
export function copyRoundSettings(store, sourceRoundId, ctx = {}) {
  const source = roundById(store, sourceRoundId)
  if (!source) return fail('NOT_FOUND', '源评议批次不存在')
  if (!inScope(source, ctx)) return fail('FORBIDDEN', '只能在本班范围内操作')
  const record = {
    id: newId(''),
    title: `${source.title || '评议'}（副本）`,
    module: source.module === 'finance' ? 'finance' : 'honor',
    reviewType: source.reviewType || (source.module === 'finance' ? '资助' : '评优'),
    className: text(source.className),
    term: text(source.term),
    reviewDate: '',
    status: REVIEW_STATUS.DRAFT,
    committeeMembers: (source.committeeMembers || []).map((/** @type {any} */ m) => ({ ...m })),
    participants: [],
    resultSummary: '',
    publicityDate: '',
    reviewedAt: null,
    archivedAt: null,
    deletedAt: null,
    deletedReason: '',
    copiedFromRoundId: source.id,
    notes: text(source.notes),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
  const result = mutationOf(store).createRecord({
    collection: 'reviewRounds', record, reason: 'review-round:copy-settings'
  })
  if (!result.ok) return fail('CONFLICT', (result.conflict && result.conflict.message) || '复制失败')
  return ok(result.record)
}
