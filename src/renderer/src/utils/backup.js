/**
 * 备份与恢复 —— 单一数据源
 *
 * 收敛前存在两个独立实现（Settings.vue 的 exportData/importData 与
 * Backup.vue 的 buildPayload/applyImportData），造成两个真实缺陷：
 *
 *   1. 字段集不一致 —— 设置页缺 zongce / custom / seatPlan / logs / conversations，
 *      从设置页导出再导入会**静默丢字段**。
 *   2. 导入只改内存不落盘 —— 两条路径都是 `store[key] = data[key]`，从不触发
 *      markDirty，而 flushNow() 在 pendingParts 为空时直接返回，
 *      于是提示"导入成功"、重启后数据全丢。
 *
 * 现在导出/导入/校验/落盘全部走这里，两个页面只负责选文件与提示。
 */

export const BACKUP_VERSION = '1.0.0'

/** 数组型集合字段。顺序即导出顺序，也是导入时的还原顺序。 */
export const BACKUP_COLLECTIONS = [
  'students', 'attendance', 'dorm', 'leave', 'pcontact', 'stay', 'discipline',
  'warnhelp', 'scores', 'zongce', 'timetable', 'finance', 'honor', 'comp', 'comp_awards',
  'party', 'org', 'focus', 'psych', 'meeting', 'safety', 'comp_works', 'alumni',
  'tasks', 'talks', 'node',
  'graduate', 'policy', 'material', 'learning',
  'logs', 'conversations'
]

/** 对象型字段 */
export const BACKUP_OBJECTS = ['settings', 'custom', 'seatPlan']

/**
 * 构建完整备份包（字段集取并集，不再有"设置页会丢字段"的问题）
 * @param {Object} store - useAppStore() 实例
 */
export function buildBackupPayload(store) {
  const payload = {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString()
  }
  for (const key of BACKUP_COLLECTIONS) {
    payload[key] = store[key] ?? []
  }
  for (const key of BACKUP_OBJECTS) {
    payload[key] = store[key] ?? {}
  }
  return payload
}

/**
 * 校验备份包形状。宽进严出：只要含至少一个可识别集合就接受，
 * 单个字段类型不对由 restoreFromSnapshot 逐个兜底成空数组/空对象。
 * @returns {{ok: boolean, error?: string}}
 */
export function validateBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: '备份文件内容不是有效的对象' }
  }
  const recognized = BACKUP_COLLECTIONS.some(k => Array.isArray(data[k]))
  if (!recognized) {
    return { ok: false, error: '备份文件中未找到任何可识别的数据集合' }
  }
  return { ok: true }
}

/**
 * 应用备份 —— 写入内存并**等待落盘完成**后才返回。
 * 调用方必须 await，否则重启后数据不会回来。
 * @returns {Promise<{ok: boolean, error?: string, stats: Object}>}
 */
export async function applyBackup(store, data) {
  const check = validateBackup(data)
  if (!check.ok) return { ok: false, error: check.error, stats: {} }

  const stats = {}
  for (const key of BACKUP_COLLECTIONS) {
    stats[key] = Array.isArray(data[key]) ? data[key].length : 0
  }

  await store.restoreFromSnapshot(data)
  return { ok: true, stats }
}
