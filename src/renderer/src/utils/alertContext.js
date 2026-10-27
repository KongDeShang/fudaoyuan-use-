/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 预警上下文的统一缓存入口（O-5 → B2-3 增量）。
 *
 * 除了「同 dataRevision 同日期只算一次」的整库缓存，这里再做一层**增量**：
 * 只改某一类关联记录（谈话/考勤/处分/成绩…）时，只重算「被这次改动波及的学生」，
 * 其余学生的上下文对象原样复用 —— 万级学生下，一次单条编辑不再把全量学生重算一遍。
 *
 * 波及面怎么定：某集合的关联索引里出现过（旧的或新的）studentId / studentName，
 * 对应的学生都算波及（删记录要按旧索引补上；改姓名要按新、旧两个姓名各补一次）。
 * 学生名单本身、课程/课表/设置变了，会改变全局口径，直接整库重算。
 */

import { buildContext, indexAssociations, scanAlerts, rankAlerts } from '../ai-core/alertRules'
import { toDateStr } from './dates'

/** 哪几类集合的变化会波及到具体学生（按关联索引做增量）。 */
const ASSOC_COLLECTIONS = new Set([
  'talks', 'attendance', 'focus', 'warnhelp', 'discipline', 'safety', 'scores', 'graduate'
])
/** 这些集合一变，口径是全局的，直接整库重算。 */
const GLOBAL_COLLECTIONS = new Set(['students', 'courses', 'timetable', 'settings'])

/** @type {any} */
let cachedStore = null
let cachedRevision = -1
let cachedDate = ''
/** @type {Array<any>|null} */
let cachedContexts = null
/** @type {Map<any, any>|null} */
let cachedIndex = null
/** 每个关联集合最近一次建好的索引（增量时用来算「旧波及面」）。 */
/** @type {Map<string, {byId:Map<any,any>, byName:Map<any,any>}>} */
const cachedAssocIndexes = new Map()
/** 自上次重算以来被标脏的关联集合。 */
const dirtyCollections = new Set()
/** 自上次重算以来发生过「全局口径」类变更（学生/课程/课表/设置）。 */
let dirtyAll = false

function emptyIndex() {
  return { byId: new Map(), byName: new Map() }
}

/** @param {string} collection */
function assocIndexOf(collection) {
  return cachedAssocIndexes.get(collection) || emptyIndex()
}

/**
 * 标记某集合已脏。由 store 的唯一写入漏斗（lifecycle.markDirty）调用，
 * 所以「数据变了」这件事不会漏报；这里只按集合类型决定增量还是整库。
 * @param {string} collection
 */
export function markCollectionDirty(collection) {
  const key = String(collection || '')
  if (GLOBAL_COLLECTIONS.has(key)) dirtyAll = true
  else if (ASSOC_COLLECTIONS.has(key)) dirtyCollections.add(key)
  // 其余集合（日志/草稿/AI 对话等）不影响预警上下文，忽略。
}

/**
 * 把关联索引里的 key（studentId / studentName）映射成当前学生名单里的学生 id。
 * @param {any} store
 * @param {Map<any,any>} byId
 * @param {Map<any,any>} byName
 * @returns {Set<any>}
 */
function studentIdsForKeys(store, byId, byName) {
  const names = new Set(byName.keys())
  const ids = new Set(byId.keys())
  const out = new Set()
  for (const s of (Array.isArray(store.students) ? store.students : [])) {
    if (ids.has(s.id) || names.has(s.name)) out.add(s.id)
  }
  return out
}

/** 整库重算：重建关联索引、上下文数组与按 id 的 Map。 */
/** @param {any} store @param {number} now */
function fullRebuild(store, now) {
  cachedContexts = buildContext(store, now)
  cachedIndex = new Map()
  for (const ctx of cachedContexts) cachedIndex.set(ctx.id, ctx)
  cachedAssocIndexes.clear()
  for (const collection of ASSOC_COLLECTIONS) {
    cachedAssocIndexes.set(collection, indexAssociations(store[collection]))
  }
  dirtyCollections.clear()
  dirtyAll = false
  cachedStore = store
  cachedRevision = Number(store?.dataRevision) || 0
  cachedDate = toDateStr(new Date(now))
}

/** 增量重算：只重算被标脏集合波及的学生，其余复用旧上下文对象。 */
/** @param {any} store @param {number} now */
function incrementalRebuild(store, now) {
  const index = cachedIndex
  if (!index) { fullRebuild(store, now); return }
  const affected = new Set()
  for (const collection of dirtyCollections) {
    const oldIdx = assocIndexOf(collection)
    const newIdx = indexAssociations(store[collection])
    // 波及面 = 旧索引 ∪ 新索引里的 id/name 都算（删记录、改姓名都不漏）。
    for (const s of studentIdsForKeys(store, oldIdx.byId, oldIdx.byName)) affected.add(s)
    for (const s of studentIdsForKeys(store, newIdx.byId, newIdx.byName)) affected.add(s)
    cachedAssocIndexes.set(collection, newIdx)
  }
  dirtyCollections.clear()

  if (affected.size) {
    const affectedStudents = (Array.isArray(store.students) ? store.students : [])
      .filter((/** @type {any} */ s) => affected.has(s.id))
    // 复用 buildContext 的同一套口径，只是名单换成受波及的学生 —— 不另写第二份算法。
    const contexts = buildContext({ ...store, students: affectedStudents }, now)
    for (const ctx of /** @type {Array<any>} */ (contexts)) index.set(ctx.id, ctx)
  }
  // 按当前学生名单顺序重建数组；未波及的条目拿到的仍是旧 ctx 对象（身份不变）。
  cachedContexts = (Array.isArray(store.students) ? store.students : [])
    .map((/** @type {any} */ s) => index.get(s.id))
    .filter(Boolean)
  cachedRevision = Number(store?.dataRevision) || 0
}

/** 取（并缓存/增量维护）本机预警上下文。now 可注入（跨天刷新时传当天时间戳）。 */
/** @param {any} store @param {number} [now] */
export function getAlertContexts(store, now = Date.now()) {
  const date = toDateStr(new Date(now))
  const revision = Number(store?.dataRevision) || 0
  if (cachedStore !== store || cachedDate !== date || dirtyAll) {
    fullRebuild(store, now)
  } else if (revision !== cachedRevision && dirtyCollections.size) {
    incrementalRebuild(store, now)
  } else if (cachedContexts === null || cachedIndex === null) {
    fullRebuild(store, now)
  }
  return /** @type {Array<any>} */ (cachedContexts)
}

/** 按学生 id 建一次索引（Map<id, ctx>），与上下文同生共灭。 */
/** @param {any} store @param {number} [now] */
export function getAlertContextIndex(store, now = Date.now()) {
  getAlertContexts(store, now)
  return /** @type {Map<any, any>} */ (cachedIndex)
}

/**
 * 取（并复用增量缓存上下文的）预警数组。scanAlerts 的规则循环仍只有一份，
 * 这里只把已经缓存好的 contexts 喂进去，避免仪表盘/画像各重算一遍 buildContext。
 * @param {any} store
 * @param {{now?:number, rules?:any[], settings?:any}} [options]
 */
export function getAlerts(store, options = {}) {
  const now = options && options.now !== undefined ? options.now : Date.now()
  const contexts = getAlertContexts(store, now)
  return scanAlerts(store, { ...options, contexts })
}

/**
 * 取（并复用增量缓存上下文的）预警排序结果。rankAlerts 的权重/排序逻辑仍只有一份。
 * @param {any} store
 * @param {{now?:number, rules?:any[], settings?:any}} [options]
 */
export function getRankedAlerts(store, options = {}) {
  const now = options && options.now !== undefined ? options.now : Date.now()
  const contexts = getAlertContexts(store, now)
  return rankAlerts(store, { ...options, contexts })
}
