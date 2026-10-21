// @ts-check
/**
 * IndexedDB 原语（T2-B4 第一刀）：连接、读、写、关闭、删除。
 * 上层 load/save/影子库仍留在 appStore，后续再抽。
 */
export const IDB_NAME = 'edu-workbench-store'
export const IDB_STORE = 'data'

// 缓存 IDB 连接，避免每次操作都新建
let _idbInstance = null
let _idbOpening = null

function idbOpen() {
  if (_idbInstance) return Promise.resolve(_idbInstance)
  if (_idbOpening) return _idbOpening
  _idbOpening = new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE)
    req.onsuccess = () => {
      _idbInstance = req.result
      // 监听连接关闭事件，清除缓存
      _idbInstance.onclose = () => { _idbInstance = null; _idbOpening = null }
      resolve(_idbInstance)
    }
    req.onerror = () => { _idbOpening = null; reject(req.error) }
  })
  return _idbOpening
}

export async function idbLoad() {
  const idb = await idbOpen()
  return new Promise((resolve, reject) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly')
      const store = tx.objectStore(IDB_STORE)
      const req = store.get('blob')
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => reject(req.error)
    } catch (e) {
      // 连接可能已失效，清除缓存后重试一次
      _idbInstance = null; _idbOpening = null
      idbOpen().then(idb2 => {
        const tx = idb2.transaction(IDB_STORE, 'readonly')
        const req = tx.objectStore(IDB_STORE).get('blob')
        req.onsuccess = () => resolve(req.result || null)
        req.onerror = () => reject(req.error)
      }).catch(reject)
    }
  })
}

/**
 * 往 IDB 里写一份。返回类型写出来，上下文类型才会带进 `new Promise` ——
 * 否则 `resolve()` 同样会被判成少一个参数（理由见上面清库那段）。
 * @param {any} data
 * @returns {Promise<void>}
 */
export async function idbSave(data) {
  const idb = await idbOpen()
  return new Promise((resolve, reject) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite')
      const store = tx.objectStore(IDB_STORE)
      const req = store.put(data, 'blob')
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    } catch (e) {
      _idbInstance = null; _idbOpening = null
      idbOpen().then(idb2 => {
        const tx = idb2.transaction(IDB_STORE, 'readwrite')
        const req = tx.objectStore(IDB_STORE).put(data, 'blob')
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      }).catch(reject)
    }
  })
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
