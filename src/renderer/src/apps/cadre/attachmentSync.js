/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { normalizeManifest } from '@shared/syncManifest.mjs'

/**
 * R2-6：附件同步计划（纯函数，供班内协作页与单测共用）。
 * 清单先按共享 manifest 契约归一化：同内容多归属合并为一个传输任务，
 * 取数、分块、落盘仍在主进程走 IPC。
 *
 * @param {any[]} localMetas 本机附件元数据（含 sha256）
 * @param {any[]} remoteEntries 对端清单条目（{ sha256, name, size, meta }）
 * @returns {{ downloads:any[], uploads:any[], missing:any[], total:number }}
 */
export function attachmentTransferPlan(localMetas, remoteEntries) {
  const local = normalizeManifest(localMetas || [])
  const remote = normalizeManifest(remoteEntries || [])
  const localShas = new Set(local.map((entry) => entry.sha256))
  const remoteShas = new Set(remote.map((entry) => entry.sha256))
  const downloads = remote.filter((entry) => !localShas.has(entry.sha256))
  const uploads = local.filter((entry) => !remoteShas.has(entry.sha256))
  return { downloads, uploads, missing: downloads, total: downloads.length + uploads.length }
}

/** @param {any[]} localMetas @param {any[]} remoteEntries */
export function attachmentSyncPlan(localMetas, remoteEntries) {
  const plan = attachmentTransferPlan(localMetas, remoteEntries)
  return { missing: plan.downloads, total: plan.downloads.length }
}

/**
 * @param {Array<{key:string,bytes:number}>} files
 * @param {Map<string, number>} transferredByKey
 * @param {number} [doneFiles]
 */
export function transferByteSummary(files, transferredByKey, doneFiles = 0) {
  const list = Array.isArray(files) ? files : []
  const bytesTotal = list.reduce((sum, file) => sum + Math.max(0, Number(file.bytes) || 0), 0)
  const bytesTransferred = list.reduce((sum, file) => {
    const size = Math.max(0, Number(file.bytes) || 0)
    const current = Math.max(0, Number(transferredByKey?.get?.(file.key)) || 0)
    return sum + Math.min(size, current)
  }, 0)
  const percent = bytesTotal > 0
    ? Math.max(0, Math.min(100, Math.round(bytesTransferred / bytesTotal * 100)))
    : (list.length ? Math.max(0, Math.min(100, Math.round(Number(doneFiles || 0) / list.length * 100))) : 0)
  return { bytesTotal, bytesTransferred, percent }
}
