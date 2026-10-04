/**
 * P16 照片与主数据分离
 *
 * 头像/照片从学生主记录（IndexedDB，随每次全量备份导出）剥离，
 * 存进独立 localStorage 桶 `wb:photos`（{ studentId → dataURL }）。
 * 主记录只保留 photoId 引用，备份体积与主库同步压力显著下降；
 * 照片单独小、加载快，不随「一键清除」之外的任何数据结构操作膨胀。
 */
const KEY = 'wb:photos'

function loadAll () {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}')
    return v && typeof v === 'object' ? v : {}
  } catch (_) {
    return {}
  }
}

function saveAll (map) {
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
  } catch (_) { /* 超出配额等：忽略 */ }
}

/** 读取照片。 */
export function getPhoto (studentId) {
  if (!studentId) return ''
  return loadAll()[studentId] || ''
}

/** 写入照片。 */
export function setPhoto (studentId, dataUrl) {
  if (!studentId) return
  const map = loadAll()
  if (dataUrl) map[studentId] = dataUrl
  else delete map[studentId]
  saveAll(map)
}

/** 删除照片。 */
export function removePhoto (studentId) {
  setPhoto(studentId, '')
}

/**
 * 迁移：把主记录里内联的 photo（旧数据）搬进独立桶，并清空主记录字段。
 * 幂等：已迁移的记录（photo 为空）跳过。返回迁移条数。
 */
export function migratePhotoAssets (store) {
  if (!store || !Array.isArray(store.students)) return 0
  let moved = 0
  const map = loadAll()
  for (const s of store.students) {
    if (s.photo && !map[s.id]) {
      map[s.id] = s.photo
      s.photo = ''
      moved++
    } else if (s.photo) {
      // 独立桶已有：直接清空主记录
      s.photo = ''
      moved++
    }
  }
  saveAll(map)
  if (moved) {
    try { store.markDirty('students') } catch (_) { /* 批量迁移失败不阻塞 */ }
  }
  return moved
}
