/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * P16 照片与主数据分离
 *
 * 头像/照片从学生主记录剥离，存进独立桶（{ studentId → dataURL }），主记录只保留引用。
 * A-5 起：主存迁到独立 IndexedDB（edu-workbench-photos），localStorage 的 wb:photos
 * 保留为「尽力镜像 + 旧数据迁移源」，不再受 5MB 配额限制；读取仍走同步内存缓存。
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
import { loadPhotos, savePhotos } from './photoDb'

const KEY = 'wb:photos'

/**
 * 桶的内存缓存（评审 2.2）。
 *
 * 不加它，`getPhoto` 每调用一次就要把**整桶** JSON.parse 一遍，而学生列表是逐卡调用它的
 * （`Students.vue` 的 `v-for` 里 `getStudentPhoto(student)`）：500 张照片的桶约 10MB，
 * 一次渲染就是 500 次全量解析。缓存之后每个会话只解析一次，写入时顺手更新（write-through）。
 *
 * 有效性没有第二份判据：**所有写入都经过 saveAll**，所以缓存不会与 localStorage 分叉。
 * null = 还没读过。
 */
/** @type {Record<string, string> | null} */
let cache = null
/** 缓存跟着哪个 storage 对象来的：换了 storage（测试替身、页面重载）就作废 */
/** @type {any} */
let cacheOwner = null

/**
 * 安全取 localStorage。node 环境里它**根本不存在**（不是 null，是没有这个名字），
 * 直接引用会抛 ReferenceError；隐私模式下的访问也可能抛。
 *
 * ⚠️ 这个函数不能省：缓存那条判断在 try 之外，而 buildBackupPayload 会经
exportPhotoBucket 走到这里 —— 少了它整套备份测试会在 node 下全红（踩过一次）。
 */
function storage () {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch (_) {
    return null
  }
}

function loadAll () {
  const ls = storage()
  // 用**对象身份**而不是脏标记来作废：生产环境里 localStorage 始终是同一个对象，
  // 缓存一直有效；而单测每次换一个替身对象，缓存自动失效 —— 不需要给测试开后门。
  if (cache && cacheOwner === ls) return cache
  // V-3：TS5.9 推断 `let v = {}` 为 '{}' 形状，赋给 Record<string,string> 报 TS2322；
  // 显式标注后 parsed（any）赋入与兜底空桶都成立。
  /** @type {Record<string, string>} */
  let v = {}
  try {
    const parsed = JSON.parse((ls && ls.getItem(KEY)) || '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) v = parsed
  } catch (_) {
    // 桶本身坏了（半截 JSON）也当空桶：照片丢了是事实，但不该拖垮启动
    v = {}
  }
  cache = v
  cacheOwner = ls
  return cache
}

/** 从 localStorage 读一次旧桶（A-5 迁移源）；读不出/半截 JSON 都当空桶。 */
function readLocalBucket () {
  const ls = storage()
  try {
    const parsed = JSON.parse((ls && ls.getItem(KEY)) || '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch (_) {}
  return {}
}

/**
 * 启动时把整桶装进内存缓存（A-5）。
 *
 * 优先读 IndexedDB；IndexedDB 为空时从 localStorage 迁移一次并回写 IndexedDB。
 * 之后 `getPhoto` 这类同步 API 直接读缓存，不再受 localStorage 5MB 配额限制。
 * 幂等：多次调用复用同一个在途 Promise。
 * @returns {Promise<void>}
 */
/** @type {Promise<void> | null} */
let _initPromise = null
export function initPhotos () {
  if (_initPromise) return _initPromise
  _initPromise = (async () => {
    cacheOwner = storage()
    if (typeof indexedDB === 'undefined') {
      loadAll()
      return
    }
    const fromDb = await loadPhotos()
    if (fromDb) {
      cache = fromDb
      return
    }
    const fromLs = readLocalBucket()
    cache = fromLs
    if (Object.keys(fromLs).length) await savePhotos(fromLs)
  })().catch((_) => {
    // 读 IndexedDB 失败也回落到 localStorage，别让启动卡死
    cache = readLocalBucket()
    _initPromise = null
  })
  return _initPromise
}

/**
 * 写桶。**返回成败，不吞异常** —— 调用方必须知道这次到底写进去没有。
 * 返回写成带可选字段的**单一形状**，不写「真/假两个形状的联合」——
 * 这一版 TS 不对 JSDoc 声明的联合做判别收窄，调用方 `r.error` 会报
 * 「{ok:true} 上没有 error」。契约不变：ok=true 时 error 一定没有。
 * @returns {{ok:boolean, error?:string}}
 */
/** @param {any} map */
function saveAll (map) {
  let lsError = null
  try {
    const ls = storage()
    if (ls) ls.setItem(KEY, JSON.stringify(map))
  } catch (e) {
    lsError = e
  }
  if (typeof indexedDB !== 'undefined') {
    // IndexedDB 主存：异步落盘；内存缓存先行，保证同步读立即可用。
    cache = map
    cacheOwner = storage()
    savePhotos(map).catch(() => {})
    return { ok: true }
  }
  if (!lsError) {
    cache = map
    cacheOwner = storage()
    return { ok: true }
  }
  // 两条落盘路都不通：缓存保持最后一次已知落盘的样子，不能假装写进去了。
  const name = lsError && lsError.name
  const quota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
  return {
    ok: false,
    error: quota
      ? '本机存储空间不足（localStorage 配额已满），照片没有保存'
      : ((lsError && lsError.message) || String(lsError))
  }
}

/** 读取照片。 */
export function getPhoto (/** @type {any} */ studentId) {
  if (!studentId) return ''
  return loadAll()[studentId] || ''
}

/**
 * 把一张照片写进独立桶（上传 / 持久化时用）。
 *
 * 桶里已有同一张时不再重复写（幂等）；返回成败，失败时调用方必须保留
 * 主记录里的内联照片 —— 与 migratePhotoAssets 的「写不进桶就不清主记录」
 * 同一语义，否则照片只活在内存里、关掉就没了。
 *
 * @param {string} studentId
 * @param {string} dataUrl
 * @returns {{ok:boolean, stored:boolean, error?:string}}
 */
export function storePhoto (studentId, dataUrl) {
  if (!studentId) return { ok: true, stored: false }
  if (!dataUrl) return { ok: true, stored: false }
  const map = loadAll()
  if (map[studentId] === dataUrl) return { ok: true, stored: false }
  const next = { ...map, [studentId]: dataUrl }
  const r = saveAll(next)
  return r.ok ? { ok: true, stored: true } : { ok: false, stored: false, error: r.error }
}

/**
 * 持久化前的学生集合清洗：把记录里内联的 photo 搬进独立桶，并返回「可落盘」
 * 的学生数组（photo 字段已清空）。任何一张写不进桶时**整体返回原数组**（不剥离），
 * 照片仍留在主记录里、下次落盘再试 —— 与 migratePhotoAssets 的失败语义一致。
 *
 * 这是「照片落盘防回写」的唯一落点：主记录 photo 字段只在「上传后、第一次落盘前」
 * 短暂存在，一经写入桶就从待持久化内容里剥离，base64 不再反复写回 IndexedDB。
 * @param {any[]} students
 * @returns {any[]}
 */
export function stripStudentsForPersistence (students) {
  if (!Array.isArray(students)) return students
  let failed = false
  const out = students.map(student => {
    if (!student || !student.id || !student.photo) return student
    const r = storePhoto(String(student.id), String(student.photo))
    if (!r.ok) {
      failed = true
      return student
    }
    return { ...student, photo: '' }
  })
  return failed ? students : out
}

/** 桶里现在有多少张照片（导入报告/诊断要知道「这份数据带没带照片」）。 */
export function photoBucketCount () {
  return Object.keys(loadAll()).length
}

/** 导出整个桶的纯数据副本，供写进备份包。 */
export function exportPhotoBucket () {
  /** @type {Record<string, string>} */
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
export function importPhotoBucket (/** @type {any} */ photos) {
  const src = (photos && typeof photos === 'object' && !Array.isArray(photos)) ? photos : null
  if (!src) return { ok: true, count: 0, skipped: true }
  /** @type {Record<string, string>} */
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
 * 内联照片与桶里相同时只需清主记录；不同则说明这次编辑换过照片，
 * 必须先用新图覆盖桶，再清主记录 —— 否则新上传会在下次启动时被旧图悄悄丢掉。
 *
 * @returns {{ok:boolean, moved:number, cleared:number, error?:string}}
 */
export function migratePhotoAssets (/** @type {any} */ store) {
  if (!store || !Array.isArray(store.students)) return { ok: true, moved: 0, cleared: 0 }
  const map = loadAll()
  const toMove = []            // 桶里没有或内容已变，需要写入
  const alreadyInBucket = []   // 桶里已有同一张，只需清主记录
  for (const s of store.students) {
    if (!s || !s.photo || !s.id) continue
    if (map[s.id] === s.photo) alreadyInBucket.push(s)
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
