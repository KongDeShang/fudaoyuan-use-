import { missingCategories } from './attachments/policy'
import { backfillParticipants } from './backup'

/**
 * 评议批次的纯查询/展示逻辑。组件只做 UI，不在模板里重复过滤口径。
 */
export function roundsFor(store, { module, className = '', term = '' } = {}) {
  const list = Array.isArray(store?.reviewRounds) ? store.reviewRounds : []
  return list
    .filter(r => r && (!module || r.module === module))
    .filter(r => !className || !r.className || r.className === className)
    .filter(r => !term || !r.term || r.term === term)
    .sort((a, b) => String(b.reviewDate || '').localeCompare(String(a.reviewDate || '')))
}

export function roundById(store, id) {
  if (!id) return null
  return (Array.isArray(store?.reviewRounds) ? store.reviewRounds : []).find(r => r && r.id === id) || null
}

export function roundLabel(store, id) {
  const r = roundById(store, id)
  if (!r) return ''
  return [r.title, r.reviewDate].filter(Boolean).join(' · ')
}

export function linkedRecords(store, roundId) {
  if (!roundId) return []
  const out = []
  for (const key of ['honor', 'finance']) {
    for (const r of Array.isArray(store?.[key]) ? store[key] : []) {
      if (r && r.roundId === roundId) out.push({ ...r, _collection: key })
    }
  }
  return out
}

export function roundMaterialStats(store, roundId) {
  const list = Array.isArray(store?.attachments) ? store.attachments : []
  const items = list.filter(a => a && a.ownerType === 'reviewRound' && a.ownerId === roundId && !a.deletedAt)
  const missing = missingCategories('reviewRound', items)
  return { count: items.length, missing, complete: missing.length === 0 }
}

/**
 * 读取评议批次的参与学生快照。迁移后每批都带 `participants`；旧内存态
 * 还没有时按已关联记录回填（与 v9 迁移同一份 backfillParticipants）。
 */
export function participantsOf(store, roundId) {
  const round = roundById(store, roundId)
  if (!round) return []
  if (Array.isArray(round.participants)) return round.participants
  const records = [
    ...(Array.isArray(store?.honor) ? store.honor : []),
    ...(Array.isArray(store?.finance) ? store.finance : [])
  ]
  return backfillParticipants(roundId, records)
}

/**
 * 用当前已关联的荣誉/资助记录重算参与学生（不做姓名静默合并，无 studentId 标
 * identityPending）。返回新的 participants 数组，调用方决定要不要写回。
 */
export function syncParticipantsFromRecords(store, roundId) {
  const records = [
    ...(Array.isArray(store?.honor) ? store.honor : []),
    ...(Array.isArray(store?.finance) ? store.finance : [])
  ]
  return backfillParticipants(roundId, records)
}
