/**
 * 备份里的“界面偏好”部分。
 *
 * 业务数据在 appStore / IndexedDB，另有一批纯界面偏好直接存在 localStorage：
 * 主题、AI 回答长度、侧栏折叠、表格列宽、筛选预设、编辑器模板、草稿等。
 * 换机只恢复 backup.json 不带这些，用户会看到“数据都在但界面全变回默认”。
 *
 * 这里只收集明确属于本应用的键，排除：
 *   · `edu-workbench:data` 降级整库副本（backup.json 已经是权威来源）；
 *   · tier / trial / license / bootId 等设备或授权状态；
 *   · `wb:photos` 照片桶（已在 backup.json 的 photos 字段里）；
 *   · pre-migration 留底和照片桶等内部副本。
 */
const PREFIXES = ['edu-workbench:', 'edu-workbench.', 'wb:']
const EXACT_EXCLUDE = new Set([
  'edu-workbench:lastBootId',
  'edu-workbench:bootAnimPlayed',
  'edu-workbench:data',
  'edu-workbench:data:pre-migration',
  'edu-workbench:tier',
  'edu-workbench:trial',
  'wb:photos'
])
const PREFIX_EXCLUDE = [
  'edu-workbench:data:',
  'edu-workbench:license',
  'edu-workbench:revoked',
  'wb:photos'
]
const MAX_VALUE_CHARS = 2 * 1024 * 1024

function storageOf() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch (_) {
    return null
  }
}

function isManagedKey(key) {
  if (!key || typeof key !== 'string') return false
  if (EXACT_EXCLUDE.has(key)) return false
  if (PREFIX_EXCLUDE.some(p => key.startsWith(p))) return false
  return PREFIXES.some(p => key.startsWith(p))
}

function storageKeys(storage) {
  const keys = []
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i)
      if (key) keys.push(key)
    }
  } catch (_) {}
  return keys
}

/** @param {Storage} [storage] @returns {{version:number, values:Record<string,string>}} */
export function collectLocalPreferences(storage = storageOf()) {
  const values = {}
  if (!storage) return { version: 1, values }
  for (const key of storageKeys(storage)) {
    if (!isManagedKey(key)) continue
    try {
      const value = storage.getItem(key)
      if (typeof value !== 'string' || value.length > MAX_VALUE_CHARS) continue
      values[key] = value
    } catch (_) {}
  }
  return { version: 1, values }
}

/**
 * 把偏好写回 localStorage；返回实际写入数量。
 * 不会删除授权/设备键：只清理“本应用管理、但备份里没有”的旧偏好。
 * @param {{values?:Record<string,string>}} prefs
 * @param {Storage} [storage]
 */
export function applyLocalPreferences(prefs, storage = storageOf()) {
  const values = prefs && prefs.values && typeof prefs.values === 'object' ? prefs.values : null
  if (!storage || !values) return 0
  let applied = 0
  try {
    for (const key of storageKeys(storage)) {
      if (isManagedKey(key) && !Object.prototype.hasOwnProperty.call(values, key)) {
        try { storage.removeItem(key) } catch (_) {}
      }
    }
    for (const [key, value] of Object.entries(values)) {
      if (!isManagedKey(key) || typeof value !== 'string' || value.length > MAX_VALUE_CHARS) continue
      try {
        storage.setItem(key, value)
        applied += 1
      } catch (_) {}
    }
  } catch (_) {}
  return applied
}
