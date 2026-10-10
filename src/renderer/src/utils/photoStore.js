/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * P16 照片与主数据分离
 *
 * 头像/照片从学生主记录（IndexedDB）剥离，存进独立 localStorage 桶
 * wb:photos（{ studentId → dataURL }），主记录只保留引用。
 *
 * 现状：**桶的唯一写入方是启动时的 migratePhotoAssets**。新上传的照片先落在主记录的
 * photo 字段（编辑器字段类型 'photo'），下次启动由迁移搬进桶并清空主记录 ——
 * 读取方 getStudentPhoto 也是「先桶、后内联」这个顺序。将来若要在上传时直接写桶，
 * 写入口应该放在这里，而不是让照片继续走「先内联再迁移」这一趟。
 *
 * ── 2026-10 加固（评审 0.3）───────────────────────────────────────────
 * 原先这个文件有三处会**静默丢照片**：
 *   ① saveAll 用 `catch (_) {}` 吞掉配额异常 —— 一满就当写成功；
 *   ② migratePhotoAssets 先清 s.photo 再 saveAll，写失败不回滚 ——
 *      照片从主记录删了、桶里也没有，刷新后永久消失且零提示；
 *   ③ 桶不在任何备份里 —— 换机/恢复后头像全丢，导入报告也不提。
 * 现在：写失败返回原因、清字段只在写成功之后、桶随备份导出并可整体导入。
 */
const KEY = 'wb:photos'

function loadAll () {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch (_) {
    // 桶本身坏了（半截 JSON）也当空桶：照片丢了是事实，但不该拖垮启动
    return {}
  }
}

/**
 * 写桶。**返回成败，不吞异常** —— 调用方必须知道这次到底写进去没有。
 * @returns {{ok:true}|{ok:false, error:string}}
 */
function saveAll (map) {
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
    return { ok: true }
  } catch (e) {
    const name = e && e.name
    const quota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
    return {
      ok: false,
      error: quota ? '本机存储空间不足（localStorage 配额已满），照片没有保存' : ((e && e.message) || String(e))
    }
  }
}

/** 读取照片。 */
export function getPhoto (studentId) {
  if (!studentId) return ''
  return loadAll()[studentId] || ''
}

/** 桶里现在有多少张照片（导入报告/诊断要知道「这份数据带没带照片」）。 */
export function photoBucketCount () {
  return Object.keys(loadAll()).length
}

/** 导出整个桶的纯数据副本，供写进备份包。 */
export function exportPhotoBucket () {
  const out = {}
  for (const [id, dataUrl] of Object.entries(loadAll())) {
    if (id && typeof dataUrl === 'string' && dataUrl) out[id] = dataUrl
  }
  return out
}

/**
 * 用备份里的照片整体替换本机桶（导入备份时用）。
 *
 * 传进来的不是对象、或一张照片都没有时**不动本机现有的照片**：旧备份本来就不带照片，
 * 拿它去清空本机桶等于「导入一次旧备份，头像全没了」。这条与 D9 的「整体替换」不冲突 ——
 * 报告里会明说这份备份带没带照片。
 *
 * @returns {{ok:boolean, count:number, skipped?:boolean, error?:string}}
 */
export function importPhotoBucket (photos) {
  const src = (photos && typeof photos === 'object' && !Array.isArray(photos)) ? photos : null
  if (!src) return { ok: true, count: 0, skipped: true }
  const clean = {}
  for (const [id, dataUrl] of Object.entries(src)) {
    if (id && typeof dataUrl === 'string' && dataUrl) clean[id] = dataUrl
  }
  const count = Object.keys(clean).length
  if (!count) return { ok: true, count: 0, skipped: true }
  const r = saveAll(clean)
  return r.ok ? { ok: true, count } : { ok: false, count: 0, error: r.error }
}

/**
 * 迁移：把主记录里内联的 photo（旧数据）搬进独立桶，并清空主记录字段。
 *
 * **清空字段必须发生在写桶成功之后**（评审 0.3）。原先先清 s.photo 再 saveAll，
 * 而 saveAll 把配额异常吞掉 —— 照片从主记录里删了、桶里也没写进去，一刷新就永久消失。
 *
 * 桶里已经有这个学生的照片时（重复启动），只需清主记录，不必再写一次桶。
 *
 * @returns {{ok:boolean, moved:number, cleared:number, error?:string}}
 */
export function migratePhotoAssets (store) {
  if (!store || !Array.isArray(store.students)) return { ok: true, moved: 0, cleared: 0 }
  const map = loadAll()
  const toMove = []            // 桶里没有、需要写进去的（带 id 才能做键）
  const alreadyInBucket = []   // 桶里已有，只需清主记录
  for (const s of store.students) {
    if (!s || !s.photo || !s.id) continue
    if (map[s.id]) alreadyInBucket.push(s)
    else toMove.push(s)
  }
  if (!toMove.length && !alreadyInBucket.length) return { ok: true, moved: 0, cleared: 0 }

  let error
  let moved = 0
  if (toMove.length) {
    const next = { ...map }
    for (const s of toMove) next[s.id] = s.photo
    const r = saveAll(next)
    if (r.ok) {
      for (const s of toMove) s.photo = ''
      moved = toMove.length
    } else {
      // 一张都不清：留在主记录里虽然占地方，但至少还在，下次启动会再试一次
      error = r.error
    }
  }

  let cleared = moved
  for (const s of alreadyInBucket) { s.photo = ''; cleared++ }

  if (cleared) {
    try { store.markDirty('students') } catch (_) { /* 批量迁移失败不阻塞启动 */ }
  }
  const out = { ok: error === undefined, moved, cleared }
  return error === undefined ? out : { ...out, error }
}
