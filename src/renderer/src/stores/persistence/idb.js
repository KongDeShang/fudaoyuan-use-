// @ts-check
/**
 * IndexedDB 原语（T3-C4）：按集合 key 存储 + 旧 blob 双读/回滚。
 *
 * v2 结构：
 *   col:<part>  每个集合一份
 *   _meta       { version:2, savedAt, parts:[...] }
 *   blob        旧版整库快照，v2 不再覆盖，保留一版供回滚
 *
 * 首次从旧 blob 升级时写全量；之后 save(parts) 只写脏集合。
 */
export const IDB_NAME = 'edu-workbench-store'
export const IDB_STORE = 'data'
const COL_PREFIX = 'col:'
const META_KEY = '_meta'
const LEGACY_KEY = 'blob'
const VERSION = 2

/** @type {any} */
let _idbInstance = null
/** @type {Promise<any> | null} */
let _idbOpening = null

function idbOpen() {
  if (_idbInstance) return Promise.resolve(_idbInstance)
  if (_idbOpening) return _idbOpening
  _idbOpening = new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE)
    req.onsuccess = () => {
      _idbInstance = req.result
      _idbInstance.onclose = () => { _idbInstance = null; _idbOpening = null }
      resolve(_idbInstance)
    }
    req.onerror = () => { _idbOpening = null; reject(req.error) }
  })
  return _idbOpening
}

/** @param {any} req */
function reqValue(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function loadOnce() {
  const idb = await idbOpen()
  const tx = idb.transaction(IDB_STORE, 'readonly')
  const store = tx.objectStore(IDB_STORE)
  const meta = await reqValue(store.get(META_KEY))
  if (meta && meta.version === VERSION && Array.isArray(meta.parts)) {
    /** @type {Record<string, any>} */
    const out = {}
    let complete = true
    for (const part of meta.parts) {
      const v = await reqValue(store.get(COL_PREFIX + part))
      if (v === undefined || v === null) { complete = false; break }
      out[part] = v
    }
    if (complete) {
      out._savedAt = meta.savedAt
      return out
    }
  }
  // 旧版整库 blob：没有 v2 meta、或 v2 集合缺块时回滚用它
  return (await reqValue(store.get(LEGACY_KEY))) || null
}

export async function idbLoad() {
  try {
    return await loadOnce()
  } catch (e) {
    _idbInstance = null; _idbOpening = null
    return loadOnce()
  }
}

/** @param {any} data @param {any} parts */
async function saveOnce(data, parts) {
  const idb = await idbOpen()
  // 先读 meta：第一次从旧 blob 升级时必须写全量，否则其它集合在新结构里不存在
  const readTx = idb.transaction(IDB_STORE, 'readonly')
  const meta = await reqValue(readTx.objectStore(IDB_STORE).get(META_KEY))
  const known = meta && meta.version === VERSION && Array.isArray(meta.parts) ? meta.parts : null
  const allParts = [...new Set([
    ...(known || []),
    ...Object.keys(data).filter(k => k !== '_savedAt')
  ])].filter(k => data[k] !== undefined)

  const writeParts = known
    ? parts.filter((/** @type {any} */ p) => data[p] !== undefined)
    : allParts

  const tx = idb.transaction(IDB_STORE, 'readwrite')
  const store = tx.objectStore(IDB_STORE)
  // 等每个 put 的 request 成功即可；不再等整条事务的 oncomplete —— 请求成功已经
  // 证明写入进入事务，且 fake-indexeddb / 浏览器对 oncomplete 的时序并不一致。
  const writes = []
  for (const part of writeParts) writes.push(reqValue(store.put(data[part], COL_PREFIX + part)))
  writes.push(reqValue(store.put({ version: VERSION, savedAt: data._savedAt, parts: allParts }, META_KEY)))
  await Promise.all(writes)
}

/**
 * @param {any} data 完整合并结果（含未脏集合，用于 meta.parts）
 * @param {string[]} [parts] 这次真正要写的脏集合
 * @returns {Promise<void>}
 */
export async function idbSave(data, parts = []) {
  try {
    await saveOnce(data, parts)
  } catch (e) {
    _idbInstance = null; _idbOpening = null
    await saveOnce(data, parts)
  }
}


/** 给设置页/迁移摘要用的只读信息。 */
export async function idbStorageInfo() {
  const idb = await idbOpen()
  const tx = idb.transaction(IDB_STORE, 'readonly')
  const store = tx.objectStore(IDB_STORE)
  const meta = await reqValue(store.get(META_KEY))
  const blob = await reqValue(store.get(LEGACY_KEY))
  return {
    version: meta && meta.version === VERSION ? VERSION : 1,
    hasLegacy: !!blob,
    parts: meta && Array.isArray(meta.parts) ? meta.parts.slice() : []
  }
}

/**
 * 回到旧版整库 blob：删除 v2 meta 与集合 key，保留 blob。
 * 会丢掉升级到 v2 之后写入的增量；只由显式“回滚”操作调用。
 * @returns {Promise<boolean>} 没有旧 blob 时返回 false（不删任何东西）
 */
export async function idbRollbackToBlob() {
  const idb = await idbOpen()
  const readTx = idb.transaction(IDB_STORE, 'readonly')
  const readStore = readTx.objectStore(IDB_STORE)
  const meta = await reqValue(readStore.get(META_KEY))
  const blob = await reqValue(readStore.get(LEGACY_KEY))
  if (!blob) return false
  const parts = meta && Array.isArray(meta.parts) ? meta.parts : []
  const tx = idb.transaction(IDB_STORE, 'readwrite')
  const store = tx.objectStore(IDB_STORE)
  const deletes = parts.map((/** @type {any} */ part) => reqValue(store.delete(COL_PREFIX + part)))
  deletes.push(reqValue(store.delete(META_KEY)))
  await Promise.all(deletes)
  return true
}

/** 关闭常开连接（恢复出厂/切库前调用）。 */
export function idbClose() {
  if (_idbInstance) {
    try { _idbInstance.close() } catch (_) { /* 已失效 */ }
  }
  _idbInstance = null
  _idbOpening = null
}

/** 删除整个数据库；被占用时不阻塞，交给下一次启动重试。 */
export async function idbDelete() {
  idbClose()
  await /** @type {Promise<void>} */ (new Promise((resolve) => {
    let req
    try { req = indexedDB.deleteDatabase(IDB_NAME) } catch (_) { resolve(); return }
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  }))
}
