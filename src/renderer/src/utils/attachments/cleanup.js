import { isElectron, purgeAttachmentFile, purgeAttachmentTrash } from '../ebridge'

/**
 * 30 天清理：只清理已经软删除超过保留期的附件元数据与文件。
 * 不做“记录删了但附件未标删除”的孤儿判断 —— 那种材料要等记录撤销窗口过去，
 * 目前由记录操作日志的 30 天快照同周期处理；v1 不冒险按 owner 是否存在推断。
 */
export async function cleanupDeletedAttachments(store, { now = Date.now(), retentionDays = 30 } = {}) {
  if (!isElectron() || !store || !Array.isArray(store.attachments)) {
    return { ok: true, purged: 0, skipped: true }
  }
  const cutoff = now - retentionDays * 24 * 60 * 60 * 1000
  const stale = store.attachments.filter(a => {
    if (!a || !a.deletedAt) return false
    const t = Date.parse(a.deletedAt)
    return Number.isFinite(t) && t < cutoff
  })
  let purged = 0
  for (const item of stale) {
    try {
      const r = await purgeAttachmentFile({ storedName: item.storedName })
      if (r && r.ok !== false) {
        const idx = store.attachments.indexOf(item)
        if (idx >= 0) store.attachments.splice(idx, 1)
        purged += 1
      }
    } catch (_) {
      // 单个文件删不掉（被占用/权限）不能阻止其余清理；下次启动再试。
    }
  }
  if (purged) store.markDirty('attachments')
  try {
    await purgeAttachmentTrash({ beforeMs: cutoff })
  } catch (_) {}
  return { ok: true, purged }
}
