/**
 * Electron 桥接层
 * 封装所有 Electron IPC 调用，浏览器环境下优雅降级
 */

/**
 * 是否运行在 Electron 桌面端
 */
export function isElectron() {
  return !!window.electronAPI?.isElectron
}

/**
 * 获取平台信息
 */
export function getPlatform() {
  return window.electronAPI?.platform || 'web'
}

// ===== 数据库操作 =====

/**
 * 读取数据库文件（Electron SQLite）
 */
export async function readDbFile() {
  if (!window.electronAPI?.db?.read) return null
  return await window.electronAPI.db.read()
}

/**
 * 写入数据库文件
 */
export async function writeDbFile(arrayBuffer) {
  if (!window.electronAPI?.db?.write) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.db.write(arrayBuffer)
}

/**
 * 清除数据库文件
 */
export async function clearDbFile() {
  if (!window.electronAPI?.db?.clear) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.db.clear()
}

/**
 * 获取数据库文件信息
 */
export async function getDbInfo() {
  if (!window.electronAPI?.db?.info) return { exists: false }
  return await window.electronAPI.db.info()
}

// ===== 应用操作 =====

/**
 * 获取应用版本
 */
export async function getAppVersion() {
  if (!window.electronAPI?.app?.version) return __APP_VERSION__ || '1.0.0'
  return await window.electronAPI.app.version()
}

/**
 * 获取用户数据路径
 */
export async function getUserDataPath() {
  if (!window.electronAPI?.app?.userDataPath) return null
  return await window.electronAPI.app.userDataPath()
}

/**
 * 打开外部路径
 */
export async function openPath(p) {
  if (!window.electronAPI?.app?.openPath) {
    window.open(p, '_blank')
    return
  }
  return await window.electronAPI.app.openPath(p)
}

/**
 * 恢复出厂（Electron 级别清除）
 */
export async function factoryResetElectron() {
  if (!window.electronAPI?.app?.factoryReset) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.app.factoryReset()
}

// ===== 备份操作 =====

/**
 * 导出备份（Electron 原生文件对话框）
 */
export async function exportBackupNative(payload) {
  if (!window.electronAPI?.backup?.export) return { ok: false, canceled: true, error: '非 Electron 环境' }
  return await window.electronAPI.backup.export(payload)
}

/**
 * 导入备份（Electron 原生文件对话框）
 */
export async function importBackupNative() {
  if (!window.electronAPI?.backup?.import) return { ok: false, canceled: true, error: '非 Electron 环境' }
  return await window.electronAPI.backup.import()
}

// ===== 文档资料库 =====

/**
 * 添加文件到资料库
 */
export async function addDocFile(payload) {
  if (!window.electronAPI?.docs?.addFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.docs.addFile(payload)
}

/**
 * 打开资料库文件
 */
export async function openDocFile(payload) {
  if (!window.electronAPI?.docs?.open) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.docs.open(payload)
}

/**
 * 删除资料库文件
 */
export async function deleteDocFile(payload) {
  if (!window.electronAPI?.docs?.deleteFile) return { ok: false, error: '非 Electron 环境' }
  return await window.electronAPI.docs.deleteFile(payload)
}

/**
 * 读取资料库文件列表
 */
export async function readAllDocs() {
  if (!window.electronAPI?.docs?.readAll) return []
  return await window.electronAPI.docs.readAll()
}
