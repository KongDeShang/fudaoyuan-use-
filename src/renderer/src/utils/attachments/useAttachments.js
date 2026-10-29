/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

import { computed, ref, watch } from 'vue'
import {
  addAttachmentFile,
  deleteAttachmentFile,
  isElectron,
  listPresentAttachments,
  openAttachmentFile,
  readAttachmentFile,
  revealAttachmentFile
} from '../ebridge'
import { missingCategories, policyFor } from './policy'
import { logChangeTo } from '../operationLog'
import { uid } from '../dates'
import { readableIpcError } from '../ipcError'

/**
 * 一条业务记录的材料状态。组件只碰这个组合式函数，不直接碰 IPC。
 *
 * 删除采用**元数据软删除**：文件留在 attachments/，30 天清理时再永久删。
 * 这样：
 *   · “最近删除”恢复只改 deletedAt，不需要搬文件；
 *   · 记录删除/撤销时，附件元数据不受影响；
 *   · 真正的文件删除只在清理任务里发生。
 */
/**
 * @param {any} store
 * @param {any} ownerType
 * @param {any} ownerId
 */
export function useAttachments(store, ownerType, ownerId) {
  const ownerKey = computed(() => String(ownerType || ''))
  const idKey = computed(() => String(ownerId || ''))

  const all = computed(() => {
    const list = Array.isArray(store.attachments) ? store.attachments : []
    return list.filter((/** @type {any} */ a) => a && a.ownerType === ownerKey.value && a.ownerId === idKey.value)
  })
  const items = computed(() => all.value
    .filter((/** @type {any} */ a) => !a.deletedAt)
    .sort((/** @type {any} */ a, /** @type {any} */ b) => (Number(a.sort) || 0) - (Number(b.sort) || 0)))
  const deletedItems = computed(() => all.value.filter((/** @type {any} */ a) => a.deletedAt))
  const policy = computed(() => policyFor(ownerKey.value))
  const missing = computed(() => missingCategories(ownerKey.value, items.value))
  const complete = computed(() => missing.value.length === 0)
  const sensitiveDefault = computed(() => policy.value.sensitive)

  const present = ref(new Set())
  const presentKnown = ref(false)
  const uploading = ref(false)
  const error = ref('')

  async function refreshPresent() {
    if (!isElectron()) return
    try {
      const list = await listPresentAttachments()
      present.value = new Set(Array.isArray(list) ? list : [])
      presentKnown.value = true
    } catch (_) {
      presentKnown.value = false
    }
  }

  /** 文件是否还在本机；Electron 未返回清单时一律当作在，避免误报。 */
  /** @param {any} item */
  function isPresent(item) {
    if (!item || !presentKnown.value) return true
    return present.value.has(item.storedName)
  }

  function markAttachmentsDirty() {
    store.markDirty('attachments')
  }

  /**
   * @param {any} action
   * @param {any} before
   * @param {any} after
   * @param {any} detail
   */
  function log(action, before, after, detail) {
    try {
      logChangeTo(store, { collection: 'attachments', action, before, after, detail })
    } catch (_) {}
  }

  /** @param {File[]} files @param {string} category */
  async function uploadFiles(files, category) {
    const list = Array.isArray(files) ? files.filter(Boolean) : []
    if (!list.length) return { ok: true, added: 0, failed: [] }
    if (!idKey.value) return { ok: false, added: 0, failed: [{ name: '', error: '请先保存记录，再添加材料' }] }
    uploading.value = true
    error.value = ''
    const failed = []
    let added = 0
    let sort = items.value.reduce((/** @type {any} */ m, /** @type {any} */ a) => Math.max(m, Number(a.sort) || 0), 0)
    for (const file of list) {
      try {
        const buffer = new Uint8Array(await file.arrayBuffer())
        const attachmentId = uid('att')
        const res = await addAttachmentFile({
          fileId: attachmentId,
          ownerType: ownerKey.value,
          ownerId: idKey.value,
          name: file.name,
          buffer
        })
        if (!res || res.ok === false) throw new Error((res && res.error) || '上传失败')
        const meta = {
          id: String(res.id || attachmentId),
          ownerType: ownerKey.value,
          ownerId: idKey.value,
          category: category || policy.value.categories[0]?.value || 'other',
          name: String(res.name || file.name || 'file'),
          storedName: String(res.storedName || ''),
          ext: String(res.ext || ''),
          bytes: Number(res.bytes) || 0,
          sha256: String(res.sha256 || ''),
          caption: '',
          sensitive: sensitiveDefault.value,
          sort: ++sort,
          addedAt: new Date().toISOString(),
          addedBy: 'local',
          deletedAt: null
        }
        store.attachments.push(meta)
        markAttachmentsDirty()
        log('添加', null, meta, `上传材料：${meta.name}`)
        added += 1
      } catch (e) {
        failed.push({ name: file.name, error: readableIpcError(e) })
      }
    }
    uploading.value = false
    if (failed.length) error.value = failed.map(f => `${f.name || '文件'}：${f.error}`).join('；')
    await refreshPresent()
    return { ok: failed.length === 0, added, failed }
  }

  /** 软删除：只改元数据；文件留在原目录，30 天清理时再删。 */
  /** @param {any} item */
  async function remove(item) {
    if (!item) return
    const before = { ...item }
    item.deletedAt = new Date().toISOString()
    markAttachmentsDirty()
    log('删除', before, { ...item }, `删除材料：${item.name}`)
  }

  /** @param {any} item */
  async function restore(item) {
    if (!item) return
    const before = { ...item }
    item.deletedAt = null
    markAttachmentsDirty()
    log('恢复', before, { ...item }, `恢复材料：${item.name}`)
    await refreshPresent()
  }

  /**
   * @param {any} item
   * @param {any} value
   */
  function setSensitive(item, value) {
    if (!item) return
    const before = { sensitive: !!item.sensitive }
    item.sensitive = !!value
    markAttachmentsDirty()
    log('编辑', before, { sensitive: !!item.sensitive }, `材料隐私标记：${item.name}`)
  }

  /** @param {any} item */
  async function open(item) {
    if (!item) return
    try {
      const r = await openAttachmentFile({
        storedName: item.storedName,
        fileId: item.id,
        name: item.name,
        sha256: item.sha256
      })
      if (r && r.ok === false) throw new Error(r.error || '打不开文件')
    } catch (e) {
      error.value = readableIpcError(e)
    }
  }

  /** @param {any} item */
  async function reveal(item) {
    if (!item) return
    try {
      const r = await revealAttachmentFile({
        storedName: item.storedName,
        fileId: item.id,
        name: item.name,
        sha256: item.sha256
      })
      if (r && r.ok === false) throw new Error(r.error || '定位失败')
    } catch (e) {
      error.value = readableIpcError(e)
    }
  }

  /** @param {any} item */
  async function read(item) {
    if (!item) return null
    try {
      const r = await readAttachmentFile({
        storedName: item.storedName,
        fileId: item.id,
        name: item.name,
        sha256: item.sha256
      })
      if (!r || r.ok === false) throw new Error((r && r.error) || '读取失败')
      return r
    } catch (e) {
      error.value = readableIpcError(e)
      return null
    }
  }

  /** @param {any} item */
  async function permanentDelete(item) {
    if (!item) return false
    try {
      const r = await deleteAttachmentFile({
        storedName: item.storedName,
        fileId: item.id,
        name: item.name,
        sha256: item.sha256
      })
      if (!r || r.ok === false) throw new Error((r && r.error) || '删除失败')
      return true
    } catch (e) {
      error.value = readableIpcError(e)
      return false
    }
  }

  watch(idKey, () => { refreshPresent() })

  return {
    policy,
    items,
    deletedItems,
    missing,
    complete,
    sensitiveDefault,
    present,
    presentKnown,
    uploading,
    error,
    refreshPresent,
    isPresent,
    uploadFiles,
    remove,
    restore,
    setSensitive,
    open,
    reveal,
    read,
    permanentDelete
  }
}
