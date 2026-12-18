/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * AI 文件导入提案的待确认队列（内存态单例）。
 * 只存「还没确认的这个文件怎么解析、列怎么映射」，不落盘原始文件内容；
 * 真正要展示和留痕的信息经消息上的 fileImport 净化后落盘。
 */

/** @type {Map<string, any>} */
export const importQueue = new Map()
let seq = 0

export function nextImportId() {
  seq += 1
  return `imp-${Date.now().toString(36)}-${seq}`
}

export function isImportPending(id) {
  const entry = importQueue.get(String(id))
  return !!entry && entry.status === 'pending'
}

/** 会话里删掉/回滚掉消息后，把已经没有任何卡片能点到的待确认提案标失效。 */
export function expireOrphanImports(isAlive) {
  if (typeof isAlive !== 'function') return 0
  let expired = 0
  for (const [id, entry] of importQueue.entries()) {
    if (entry.status !== 'pending') continue
    if (!isAlive({ id, createdAt: entry.createdAt, fileName: entry.fileName })) {
      entry.status = 'expired'
      importQueue.delete(id)
      expired += 1
    }
  }
  return expired
}

/** 测试用：清空提案队列。 */
export function resetImportQueue() {
  importQueue.clear()
  seq = 0
}
