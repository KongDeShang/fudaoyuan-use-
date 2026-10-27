/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 导入前恢复点。
 *
 * 这里没有另写备份格式：payload、目录白名单、原子写和轮转都复用自动备份。
 * 与 `autoBackupFlow` 的唯一区别是不跳过空库 —— 往空库导入同样是正式写入，
 * 用户在点下「确认导入」前仍应拿到一份可恢复的起点。
 */
import { buildBackupPayload, withBackupFailure, withoutBackupFailure } from './backup'
import { autoExportBackupNative, isElectron } from './ebridge'
import { readableIpcError } from './ipcError'

/**
 * @typedef {Object} ImportRecoveryResult
 * @property {boolean} ok
 * @property {string} [path]
 * @property {string} [dir]
 * @property {boolean} [browser]
 * @property {string} [error]
 */

/**
 * 在任何导入写入前创建恢复点。
 *
 * Electron 下只有主进程确认两份文件都原子写完才返回 `ok:true`；浏览器预览
 * 不能承诺恢复点落在本机，因此明确返回 `browser:true`，由界面二次确认。
 *
 * @param {Record<string, any>} store
 * @param {{
 *   electron?: boolean,
 *   buildPayload?: (store: Record<string, any>) => Record<string, any>,
 *   exportNative?: (payload: Record<string, any>, options: { dir: string }) => Promise<any>,
 *   now?: () => string
 * }} [deps]
 * @returns {Promise<ImportRecoveryResult>}
 */
export async function createImportRecoveryPoint(store, deps = {}) {
  const electron = deps.electron ?? isElectron()
  const buildPayload = deps.buildPayload || buildBackupPayload
  const exportNative = deps.exportNative || autoExportBackupNative
  const now = deps.now || (() => new Date().toISOString())
  const dir = store.settings?.backupDir || ''

  if (!electron) {
    return {
      ok: false,
      browser: true,
      dir: '浏览器下载目录',
      error: '浏览器预览模式不能自动创建本机恢复点'
    }
  }

  const fail = (/** @type {any} */ error, failedDir = dir) => {
    store.settings = withBackupFailure(store.settings || {}, error)
    store.markDirty?.('settings')
    return { ok: false, error, dir: failedDir }
  }

  let result
  try {
    result = await exportNative(buildPayload(store), { dir })
  } catch (error) {
    return fail(readableIpcError(error))
  }

  if (!result?.ok || !String(result.path || '').trim()) {
    return fail(result?.error || '自动备份没有返回可确认的成功结果', result?.dir || dir)
  }

  store.settings = {
    ...withoutBackupFailure(store.settings || {}),
    lastBackupAt: now(),
    lastBackupEncrypted: false
  }
  store.markDirty?.('settings')
  return { ok: true, path: result.path, dir: result.dir || dir }
}
