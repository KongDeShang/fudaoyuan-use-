import { missingCategories } from './attachments/policy'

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
