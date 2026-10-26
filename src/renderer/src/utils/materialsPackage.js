import { ElMessage } from 'element-plus'
import { exportAttachmentPackage, isElectron } from './ebridge'

/** 把一组 owner 的当前附件整理成主进程材料包需要的条目。 */
export function packageEntriesForOwners(store, owners) {
  const keys = new Set((owners || []).map(o => `${o.ownerType}|${o.ownerId}`))
  return (Array.isArray(store?.attachments) ? store.attachments : [])
    .filter(a => a && !a.deletedAt && keys.has(`${a.ownerType}|${a.ownerId}`))
    .map(a => ({
      ownerType: a.ownerType,
      ownerId: a.ownerId,
      storedName: a.storedName,
      name: a.name,
      category: a.category || ''
    }))
}

/** 生成一个材料包 ZIP；返回主进程结果，调用方决定文案。 */
export async function exportMaterialsPackage({ fileName, entries, summary, layout, csv, missingText }) {
  if (!isElectron()) {
    ElMessage.warning('材料包导出只支持安装版')
    return { ok: false, error: '非 Electron 环境' }
  }
  let result
  try {
    result = await exportAttachmentPackage({
      fileName: fileName || '材料包.zip',
      entries: entries || [],
      summary: summary || {},
      layout: layout || '',
      csv: csv || '',
      missingText: missingText || ''
    })
  } catch (e) {
    ElMessage.error(`材料包导出失败：${e?.message || e}`)
    return { ok: false, error: e?.message || String(e) }
  }
  if (result?.canceled) return { ok: false, canceled: true }
  if (!result?.ok) {
    ElMessage.error(`材料包导出失败：${result?.error || '未知原因'}`)
    return result
  }
  if (result.missing?.length) {
    ElMessage.warning(`材料包已导出，但有 ${result.missing.length} 个文件在本机找不到`)
  } else {
    ElMessage.success(`材料包已导出：共 ${result.files || 0} 个文件`)
  }
  return result
}
