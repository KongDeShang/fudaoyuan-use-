/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * P16 照片与主数据分离
 *
 * 头像/照片从学生主记录（IndexedDB，随每次全量备份导出）剥离，
 * 存进独立 localStorage 桶 `wb:photos`（{ studentId → dataURL }）。
 * 主记录只保留 photoId 引用，备份体积与主库同步压力显著下降；
 * 照片单独小、加载快，不随「一键清除」之外的任何数据结构操作膨胀。
 *
 * 现状（第 5 批核对）：**桶的唯一写入方是启动时的 migratePhotoAssets**。
 * 新上传的照片先落在主记录的 `photo` 字段（编辑器字段类型 'photo'），
 * 下次启动由迁移搬进桶并清空主记录 —— 读取方 getStudentPhoto 也是
 * 「先桶、后内联」这个顺序。原来这里还有 setPhoto / removePhoto 两个写入函数，
 * 全项目零调用（删掉了）；将来若要在上传时直接写桶，写入口应该放在这里，
 * 而不是让照片继续走"先内联再迁移"这一趟。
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
