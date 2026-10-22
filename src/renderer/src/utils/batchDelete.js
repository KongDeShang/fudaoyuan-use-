import { logChangeTo } from './operationLog'

function snapshot(record) {
  try { return JSON.parse(JSON.stringify(record)) } catch (_) { return { ...record } }
}

/**
 * 批量删除已有记录：先算齐、后落库；日志带每条的原位置与快照，可整体撤销。
 * 只做集合内删除；有级联副作用的页面（如学生退宿）要自己先处理级联。
 */
export function batchDeleteRecords(store, collection, ids, { label = '记录' } = {}) {
  const list = store && store[collection]
  if (!Array.isArray(list)) throw new Error('数据集合 ' + collection + ' 不存在')
  const wanted = new Set((Array.isArray(ids) ? ids : []).filter(Boolean))
  const plan = []
  list.forEach((record, index) => {
    if (record && wanted.has(record.id)) plan.push({ index, record: snapshot(record) })
  })
  if (!plan.length) return { ok: false, deleted: 0, reason: '没有可删除的记录' }
  const removeIds = new Set(plan.map(p => p.record.id))
  store[collection] = list.filter(r => !r || !removeIds.has(r.id))
  const detail = '批量删除 ' + plan.length + ' 条' + label
  logChangeTo(store, {
    collection,
    action: '批量删除',
    count: plan.length,
    detail,
    extra: { undoBatchDelete: { collection, records: plan } }
  })
  store.markDirty(collection)
  return { ok: true, deleted: plan.length, records: plan.map(p => p.record) }
}
