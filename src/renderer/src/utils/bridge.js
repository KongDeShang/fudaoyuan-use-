/**
 * 数据交换桥
 * 参考辅导员平台 bridge.js
 * 支持导出/导入完整数据包、合并策略
 */

/**
 * 构建数据包
 * @param {Object} store - appStore 实例
 * @returns {Object} 完整数据包
 */
export function buildPackage(store) {
  const snapshot = store.getSnapshot()
  return {
    version: '1.0.0',
    app: 'edu-workbench',
    exportedAt: new Date().toISOString(),
    data: snapshot,
    stats: {
      students: snapshot.students?.length || 0,
      tasks: snapshot.tasks?.length || 0,
      talks: snapshot.talks?.length || 0,
      attendance: snapshot.attendance?.length || 0
    }
  }
}

/**
 * 应用数据包
 * @param {Object} store - appStore 实例
 * @param {Object} pkg - 数据包
 * @param {Object} options
 * @param {string} options.mode - 'replace' 全量替换 / 'merge' 按 id 去重合并
 */
export function applyPackage(store, pkg, options = {}) {
  const { mode = 'replace' } = options
  const data = pkg.data || pkg

  if (mode === 'replace') {
    store.restoreFromSnapshot(data)
  } else if (mode === 'merge') {
    mergeData(store, data)
  }
}

/**
 * 合并数据（按 id 去重）
 */
function mergeData(store, data) {
  const collections = [
    'students', 'tasks', 'talks', 'attendance', 'dorm', 'leave', 'pcontact',
    'stay', 'discipline', 'warnhelp', 'scores', 'zongce', 'timetable', 'finance', 'honor',
    'comp', 'comp_awards', 'party', 'org', 'focus', 'psych', 'meeting', 'safety',
    'graduate', 'policy', 'material', 'node', 'learning'
  ]

  for (const key of collections) {
    const incoming = data[key]
    if (!Array.isArray(incoming)) continue

    const existing = store[key] || []
    const existingIds = new Set(existing.map(r => r.id))
    const newRecords = incoming.filter(r => !existingIds.has(r.id))

    if (newRecords.length > 0) {
      store[key] = [...existing, ...newRecords]
      store.markDirty(key)
    }
  }
}

/**
 * 序列化为稳定 JSON（用于比较）
 */
export function stableJson(obj) {
  return JSON.stringify(obj, Object.keys(obj).sort())
}

/**
 * 计算两个数据包的差异
 */
export function diffPackages(local, remote) {
  const diff = {}
  const collections = ['students', 'tasks', 'talks', 'attendance']

  for (const key of collections) {
    const localMap = new Map((local[key] || []).map(r => [r.id, r]))
    const remoteMap = new Map((remote[key] || []).map(r => [r.id, r]))

    const added = []
    const updated = []
    const deleted = []

    for (const [id, record] of remoteMap) {
      if (!localMap.has(id)) {
        added.push(record)
      } else if (stableJson(record) !== stableJson(localMap.get(id))) {
        updated.push(record)
      }
    }

    for (const [id] of localMap) {
      if (!remoteMap.has(id)) {
        deleted.push(id)
      }
    }

    if (added.length || updated.length || deleted.length) {
      diff[key] = { added, updated, deleted }
    }
  }

  return diff
}