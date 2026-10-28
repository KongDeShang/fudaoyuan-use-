/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * R2-6：附件同步计划（纯函数，供班内协作页与单测共用）。
 * 只算出「本机还缺哪些远端附件」，取数、分块、落盘在组件里走 IPC。
 *
 * @param {any[]} localMetas 本机附件元数据（含 sha256）
 * @param {any[]} remoteEntries 对端清单条目（{ sha256, name, size, meta }）
 * @returns {{ missing: any[], total: number }}
 */
export function attachmentSyncPlan(localMetas, remoteEntries) {
  const local = new Set((localMetas || []).map(/** @param {any} a */ a => a && String(a.sha256 || '').trim()).filter(Boolean))
  const missing = (remoteEntries || []).filter(/** @param {any} e */ e => e && String(e.sha256 || '').trim() && !local.has(String(e.sha256)))
  return { missing, total: missing.length }
}
