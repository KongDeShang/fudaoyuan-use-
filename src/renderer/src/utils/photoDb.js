// @ts-check

/**
 * 学生照片桶的 IndexedDB 持久化（A-5）。
 *
 * localStorage 的配额约 5MB，几百张照片就满；这里把整桶（{ studentId → dataURL }）
 * 作为一个键存进独立 IndexedDB 库，突破配额。读取方仍是同步 API —— 上层在启动时
 * `initPhotos()` 把整桶装进内存缓存，之后 `getPhoto` 直接读缓存，不阻塞渲染。
 */

const DB_NAME = 'edu-workbench-photos'
const STORE = 'photos'
const KEY = 'bucket'

/** @type {IDBDatabase|null} */
let db = null
/** @type {Promise<IDBDatabase>|null} */
let opening = null

function openDb() {
  if (db) return Promise.resolve(db)
  if (opening) return opening
  opening = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const d = req.result
      if (!d) return
      if (!d.objectStoreNames || !d.objectStoreNames.contains(STORE)) d.createObjectStore?.(STORE)
    }
    req.onsuccess = () => {
      db = req.result
      db.onclose = () => { db = null; opening = null }
      resolve(db)
    }
    req.onerror = () => { opening = null; reject(req.error) }
  })
  return opening
}

/** @param {IDBRequest} req */
function reqResult(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/** @returns {Promise<Record<string, string>|null>} */
export async function loadPhotos() {
  try {
    const d = await openDb()
    const tx = d.transaction(STORE, 'readonly')
    const value = await reqResult(tx.objectStore(STORE).get(KEY))
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch (_) {
    return null
  }
}

/** @param {Record<string, string>} map */
export async function savePhotos(map) {
  try {
    const d = await openDb()
    const tx = d.transaction(STORE, 'readwrite')
    await reqResult(tx.objectStore(STORE).put(map, KEY))
    return true
  } catch (_) {
    return false
  }
}
