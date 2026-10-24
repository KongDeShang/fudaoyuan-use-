import { missingCategories } from './policy'

/**
 * 列表筛选用：这条记录还缺必填材料吗？
 * 只读逻辑，和 AttachmentPanel 的完整度判断共用同一份 policy。
 */
export function hasMissingMaterials(store, ownerType, recordId) {
  if (!recordId) return false
  const list = Array.isArray(store.attachments) ? store.attachments : []
  const items = list.filter(a => a && a.ownerType === ownerType && a.ownerId === String(recordId) && !a.deletedAt)
  return missingCategories(ownerType, items).length > 0
}
