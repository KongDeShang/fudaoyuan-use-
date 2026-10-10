/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 迁移前留底 —— 7c 写，批次六 · 8c 给出口。
 *
 * 批次五的 7c 在真跑迁移之前，会把**原样的旧数据**塞进 localStorage 的一个键里
 * （见下方 PRE_MIGRATION_KEY）。但那份东西当时只有"写"、没有"读"：
 * 用户在界面上既看不到它存在，也拿不走它。一份谁也够不着的备份，
 * 等于没有 —— 而它恰恰是"迁移万一被证明是错的"时唯一能翻回去的东西。
 *
 * 这里补的就是那半条腿：看得见（有没有、哪一次留的、多大）、拿得走（导出成文件）、
 * 清得掉（迁完了、确认不需要了）。
 *
 * ## 键名为什么搬到这里
 *
 * 写的一方在 appStore（迁移钩子），读的一方在设置页，两边必须是同一个字符串。
 * 各写一份的话，改一处名字的另一处不会报错，只会**静默地变成"本机没有留底"** ——
 * 那种失败看起来和"确实没留过底"一模一样，没有人会发现。
 *
 * ## 为什么"读不出来"不能并进"没有"
 *
 * 键不存在 = 从没留过底（正常）；键在、但内容是坏 JSON = **磁盘上确实有一份东西，
 * 只是坏了**。这两件事对用户的含义完全不同（前者无事，后者他该去别处找那份原件），
 * 所以返回的是带 `reason` 的结果，不是一个 null。
 */
import { analyzeBackup, DATA_COLLECTIONS } from './backup'

/** 迁移前的原样快照。与主数据键同族（`:data:` 中缀），靠名字就能看出是一对 */
export const PRE_MIGRATION_KEY = 'edu-workbench:data:pre-migration'

/**
 * 读出留底原样内容。
 *
 * @returns {{ok:true, at:number, from:number, to:number, steps:string[], data:object}
 *          |{ok:false, reason:'none'|'corrupt'|'unavailable', error?:string}}
 *   `none`        这台机器上没有留底（从没迁过，或者早就被清掉了）
 *   `corrupt`     有，但读不出来 —— 如实说，不要并进 none
 *   `unavailable` localStorage 本身用不了（隐私模式/被禁用）
 */
export function readMigrationBackup() {
  let raw
  try {
    raw = localStorage.getItem(PRE_MIGRATION_KEY)
  } catch (e) {
    return { ok: false, reason: 'unavailable', error: (e && e.message) || String(e) }
  }
  if (!raw) return { ok: false, reason: 'none' }
  try {
    const b = JSON.parse(raw)
    if (!b || typeof b !== 'object' || !b.data) return { ok: false, reason: 'corrupt', error: '内容不是一份留底' }
    return { ok: true, at: Number(b.at) || 0, from: Number(b.from) || 0, to: Number(b.to) || 0, steps: b.steps || [], data: b.data, raw }
  } catch (e) {
    return { ok: false, reason: 'corrupt', error: (e && e.message) || String(e) }
  }
}

/**
 * 给界面看的留底概况（**不带 data**）。
 *
 * 刻意不把 `data` 交给界面：那是一整份库，界面一个字段都用不上，
 * 递出去只会让它被复制、被塞进某个响应式对象里，白占内存还可能被序列化到别处。
 *
 * 条数用 `analyzeBackup` 数，但只累加 `DATA_COLLECTIONS` —— 与"库是不是空的"
 * 同一个口径（8b 的 `hasAnyRows` 用的也是这一份清单）。留底里躺着几条日志、
 * 几句 AI 对话不算"这份留底里有东西"。
 */
export function migrationBackupInfo() {
  const b = readMigrationBackup()
  if (!b.ok) return b
  const { stats } = analyzeBackup(b.data)
  const rows = DATA_COLLECTIONS.reduce((s, k) => s + (stats[k] || 0), 0)
  // 字节数算的是**实际写进去的那串字符**（UTF-8），不是 data 重新序列化一遍的结果 ——
  // 后者会给出一个跟 localStorage 占用无关的数字，那也只是个好看的谎。
  const bytes = new TextEncoder().encode(b.raw).length
  return { ok: true, at: b.at, from: b.from, to: b.to, steps: b.steps, rows, bytes }
}

/**
 * 清掉留底。
 * @returns {boolean} 真的清掉了才 true（隐私模式下会失败，失败要说出来）
 */
export function clearMigrationBackup() {
  try {
    localStorage.removeItem(PRE_MIGRATION_KEY)
    return true
  } catch (_) {
    return false
  }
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
 * 于是 v1 的驼峰键不会再被搬，用户看到的将是"导进来了、但科创那两个栏目空了"。
 */
export function migrationBackupPayload(b, version) {
  const data = { ...b.data }
  // `_savedAt` 是**本地落盘的内部字段**（保存那一侧用来判断哪一份副本更新），
  // 「导出全部数据」从来不写它（见 buildBackupPayload）。留底里那份数据是从库里
  // 原样翻出来的，所以它带着 —— 这里摘掉，免得"导出留底"和"导出全部数据"
  // 出来的是两种形状的文件。
  delete data._savedAt
  return {
    version,
    schemaVersion: Number(b.from) || 1,
    exportedAt: new Date().toISOString(),
    ...data
  }
}
