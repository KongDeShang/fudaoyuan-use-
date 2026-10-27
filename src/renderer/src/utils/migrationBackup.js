/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 迁移前留底 —— 7c 写，批次六 · 8c 给出口。
 *
 * 真跑迁移之前，会把**原样的旧数据**留一份。用户在界面上能看得见（有没有、哪一次
 * 留的、多大）、拿得走（导出成文件）、清得掉。一份谁也够不着的备份等于没有，
 * 而它恰恰是「迁移万一被证明是错的」时唯一能翻回去的东西。
 *
 * ── 2026-10 换落点（评审 0.4）────────────────────────────────────────
 * 原先留底写在 localStorage 的一个键上，而那键的配额只有约 5MB —— 留底是一整份库，
 * 几百名学生（照片还是 base64）就超了。超了以后的连锁反应是：写留底失败 →
 * 按契约③中止迁移 → 用户永远升不了级，卡在「备份写不进去」。
 * 现在首选 IndexedDB（配额大得多），写不进去时才退回 localStorage：
 *   · IDB 可用 → 写 IDB，并清掉旧版留在 localStorage 里的那一份；
 *   · IDB 用不了（隐私模式/被禁用/被占用）→ 退回 localStorage，迁移照跑。
 * **这条退路是必须的**：只走 IDB 的话，`indexedDB` 不可用的环境将永远无法迁移
 * （测试里的 node 环境、以及真实的受限环境，正是这一支）。
 *
 * 代价：读接口从同步变成**异步**（IndexedDB 没有同步 API）。
 * 为了不让设置页那张卡「先出现再消失」，另给了两个函数：`primeMigrationBackup()`
 * 在启动时把概况读进模块缓存，`peekMigrationBackupInfo()` 同步取缓存。
 *
 * ## 为什么「读不出来」不能并进「没有」
 *
 * 键不存在 = 从没留过底（正常）；键在、但内容是坏 JSON = **本机确实有一份东西，
 * 只是坏了**。这两件事对用户的含义完全不同（前者无事，后者他该去别处找那份原件），
 * 所以返回的是带 `reason` 的结果，不是一个 null。
 */
import { analyzeBackup, DATA_COLLECTIONS } from './backup'

/** 旧版写在 localStorage 的这个键上；IDB 用不了时仍退回它。 */
export const PRE_MIGRATION_KEY = 'edu-workbench:data:pre-migration'
/** 留底的专属库：与业务主库分开 —— 主库是学生数据，这份是「迁移前的原样」。 */
export const MIGRATION_DB = 'edu-workbench-meta'
export const MIGRATION_STORE = 'snapshots'
export const MIGRATION_KEY = 'pre-migration'

/**
 * 界面概况的模块缓存（**只有概况，没有 data**）。
 * null = 还没读过。`primeMigrationBackup()` 读一次，之后 `peekMigrationBackupInfo()`
 * 就能同步拿到 —— 设置页那张卡的显隐不该等一个异步通道。
 */
/** @type {any} */
let cache = null

function openMigrationDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      reject(new Error('本机没有可用的 IndexedDB'))
      return
    }
    let req
    try { req = indexedDB.open(MIGRATION_DB, 1) } catch (e) { reject(e); return }
    req.onupgradeneeded = () => {
      const db = req.result
      try {
        if (!db.objectStoreNames || !db.objectStoreNames.contains(MIGRATION_STORE)) db.createObjectStore(MIGRATION_STORE)
      } catch (_) { /* 已存在：并发打开的另一个连接抢先建了 */ }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('打不开留底库'))
    req.onblocked = () => reject(new Error('留底库被另一个窗口占用'))
  })
}

/** @param {any} req */
function waitReq(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('留底库操作失败'))
  })
}

/** 在留底库上跑一次事务，无论成败都关掉连接（它只在这几处用，不需要常开）。 */
/** @param {any} mode @param {any} fn */
async function withStore(mode, fn) {
  const db = await openMigrationDb()
  try {
    const tx = db.transaction(MIGRATION_STORE, mode)
    return await fn(tx.objectStore(MIGRATION_STORE))
  } finally {
    try { if (db.close) db.close() } catch (_) { /* 关不掉也不影响结果 */ }
  }
}

const idbRead = () => withStore('readonly', (/** @type {any} */ store) => waitReq(store.get(MIGRATION_KEY)))
const idbWrite = (/** @type {any} */ raw) => withStore('readwrite', (/** @type {any} */ store) => waitReq(store.put(raw, MIGRATION_KEY)))
const idbClear = () => withStore('readwrite', (/** @type {any} */ store) => waitReq(store.delete(MIGRATION_KEY)))

/** 把一段原样字符串解析成留底结果（IDB 与 localStorage 两条路共用同一份判据）。 */
/** @param {any} raw */
function parseStored(raw) {
  try {
    const b = JSON.parse(raw)
    if (!b || typeof b !== 'object' || !b.data) return { ok: false, reason: 'corrupt', error: '内容不是一份留底' }
    return { ok: true, at: Number(b.at) || 0, from: Number(b.from) || 0, to: Number(b.to) || 0, steps: b.steps || [], data: b.data, raw }
  } catch (e) {
    return { ok: false, reason: 'corrupt', error: (e && e.message) || String(e) }
  }
}

/**
 * 写留底（迁移前调用）。**写不成就抛** —— 没有退路就不动用户的数据（契约③）。
 *
 * @param {{data:object, from:number, to:number, steps:string[]}} snapshot
 * @returns {Promise<{ok:true, at:number, where:'idb'|'localStorage'}>}
 */
export async function writeMigrationBackup({ data, from, to, steps }) {
  const record = { at: Date.now(), from, to, steps, data }
  let raw
  try {
    raw = JSON.stringify(record)
  } catch (e) {
    throw new Error('升级前的自动备份写不进去（内容无法序列化：' + ((e && e.message) || e) + '）', { cause: e })
  }

  try {
    await idbWrite(raw)
    // 进了 IDB 就把旧版那份清掉：两处各留一份的话，读的时候还要分新旧
    try { localStorage.removeItem(PRE_MIGRATION_KEY) } catch (_) { /* 清不掉不影响本次留底 */ }
    cache = null
    return { ok: true, at: record.at, where: 'idb' }
  } catch (idbError) {
    // 退回 localStorage。这条退路保证「indexedDB 不可用」的环境仍然能迁移
    // （原先只走 localStorage，正是它撑不住大库才要换落点）。
    try {
      localStorage.setItem(PRE_MIGRATION_KEY, raw)
      cache = null
      return { ok: true, at: record.at, where: 'localStorage' }
    } catch (lsError) {
      // cause 带上最后那次异常：配额满 / 隐私模式 / 磁盘只读的处理办法不同
      const why = (lsError && lsError.message) || String(lsError)
      const idbWhy = (idbError && idbError.message) || ''
      throw new Error('升级前的自动备份写不进去（' + why + (idbWhy ? '；备份库：' + idbWhy : '') + '）', { cause: lsError })
    }
  }
}

/**
 * 读留底。**异步**（评审 0.4）。顺序：先 IndexedDB，再退到旧版写在 localStorage 的那一份。
 *
 * 返回写成带可选字段的**单一形状**（理由同 photoStore.saveAll：这一版 TS 不对
 * JSDoc 联合做收窄，写成联合会让 `r.data` / `r.error` 处处报错）。
 * 契约靠 ok 区分：true 时 data/raw/steps 都在，false 时 reason 在。
 *
 * @returns {Promise<{ok:boolean, at?:number, from?:number, to?:number, steps?:string[],
 *   data?:object, raw?:string, reason?:string, error?:string}>}
 *   reason 只会是 none / corrupt / unavailable 三个之一（写在这里而不是类型里：
 *   构造处的值来自变量，TS 会推成 string，为它到处加字面量断言不值当）。
 *   none        这台机器上没有留底（从没迁过，或者早就被清掉了）
 *   corrupt     有，但读不出来 —— 如实说，不要并进 none
 *   unavailable localStorage 本身用不了（隐私模式/被禁用）
 */
export async function readMigrationBackup() {
  // 1) IndexedDB（新落点）
  try {
    const raw = await idbRead()
    if (typeof raw === 'string' && raw) return parseStored(raw)
  } catch (_) { /* 读不了就当这里没有，下面还有旧落点 */ }

  // 2) 旧版落点
  let raw
  try {
    raw = localStorage.getItem(PRE_MIGRATION_KEY) || ''
  } catch (e) {
    // localStorage 读不了：无法确认旧版那份在不在，如实报「读不出来」而不是「没有」
    return { ok: false, reason: 'unavailable', error: (e && e.message) || String(e) }
  }
  if (raw) return parseStored(raw)
  return { ok: false, reason: 'none' }
}

/**
 * 给界面看的留底概况（**不带 data**）。
 *
 * 刻意不把 `data` 交给界面：那是一整份库，界面一个字段都用不上，
 * 递出去只会让它被复制、被塞进某个响应式对象里，白占内存还可能被序列化到别处。
 *
 * 条数用 `analyzeBackup` 数，但只累加 `DATA_COLLECTIONS` —— 与「库是不是空的」
 * 同一个口径（8b 的 `hasAnyRows` 用的也是这一份清单）。留底里躺着几条日志、
 * 几句 AI 对话不算「这份留底里有东西」。
 */
export async function migrationBackupInfo() {
  const b = await readMigrationBackup()
  if (!b.ok) { cache = b; return b }
  const { stats } = /** @type {any} */ (analyzeBackup(b.data))
  const rows = DATA_COLLECTIONS.reduce((s, k) => s + (stats[k] || 0), 0)
  // 字节数算的是**实际写进去的那串字符**（UTF-8），不是 data 重新序列化一遍的结果 ——
  // 后者会给出一个跟落点占用无关的数字，那也只是个好看的谎。
  const bytes = new TextEncoder().encode(b.raw).length
  const info = { ok: true, at: b.at, from: b.from, to: b.to, steps: b.steps, rows, bytes }
  cache = info
  return info
}

/** 启动时把概况读进缓存（设置页那张卡的显隐因此不用等异步通道）。 */
export async function primeMigrationBackup() {
  try {
    return await migrationBackupInfo()
  } catch (e) {
    cache = { ok: false, reason: 'unavailable', error: (e && e.message) || String(e) }
    return cache
  }
}

/** 同步取缓存（还没读过时返回 null，调用方按「还不知道」处理）。 */
export function peekMigrationBackupInfo() {
  return cache
}

/**
 * 清掉留底（两处都清）。
 * @returns {Promise<boolean>} 至少清掉了一处才 true（两处都失败要说出来）
 */
export async function clearMigrationBackup() {
  let idbOk = false
  try { await idbClear(); idbOk = true } catch (_) { /* 清不掉：下面按「没清成」算 */ }
  let lsOk = false
  try { localStorage.removeItem(PRE_MIGRATION_KEY); lsOk = true } catch (_) { /* 同上 */ }
  // 缓存作废而不是写成 none：万一只清掉了一处，另一处那份还在，下次读要如实反映
  cache = null
  return idbOk || lsOk
}

/**
 * 把留底拼成一份**能直接导入**的文件内容。
 *
 * 留底里的 `data` 是库里那份原样数据（没有 version/schemaVersion 这些信封字段）。
 * 补上信封时 `schemaVersion` 取 **`from`**（迁移的来源版本）—— 那是实话：
 * 这份数据确实是旧形状。于是它被导回来时，`migrateBackup` 会照常把它升到当前版本，
 * 走的是和导入任何一份旧备份完全相同的路。
 *
 * **不要图省事盖上当前的 SCHEMA_VERSION**：那等于宣称它是新形状，
 * 于是 v1 的驼峰键不会再被搬，用户看到的将是「导进来了、但科创那两个栏目空了」。
 */
export function migrationBackupPayload(/** @type {any} */ b, /** @type {any} */ version) {
  const data = { ...b.data }
  // `_savedAt` 是**本地落盘的内部字段**（保存那一侧用来判断哪一份副本更新），
  // 「导出全部数据」从来不写它（见 buildBackupPayload）。留底里那份数据是从库里
  // 原样翻出来的，所以它带着 —— 这里摘掉，免得「导出留底」和「导出全部数据」
  // 出来的是两种形状的文件。
  delete data._savedAt
  return {
    version,
    schemaVersion: Number(b.from) || 1,
    exportedAt: new Date().toISOString(),
    ...data
  }
}
