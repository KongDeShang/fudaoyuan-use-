/**
 * 恢复出厂设置
 * 支持 Electron 桌面端 + 浏览器双模式
 */

import { ElMessageBox } from 'element-plus'

/**
 * 执行恢复出厂
 * @param {Object} options
 * @param {Function} options.onConfirm - 确认后回调
 * @param {Function} options.onCancel - 取消后回调
 */
export async function factoryReset(options = {}) {
  try {
    await ElMessageBox.confirm(
      '恢复出厂将清除所有数据，此操作不可撤销！确定继续吗？',
      '恢复出厂设置',
      {
        type: 'error',
        confirmButtonText: '确定恢复',
        cancelButtonText: '取消',
        dangerouslyUseHTMLString: true,
        message: '<p style="color:#f56c6c;font-weight:600">⚠️ 警告：此操作将删除所有数据！</p><p>包括学生档案、任务、谈话记录等所有信息。</p>'
      }
    )

    // Electron 桌面端：通过 IPC 清除用户数据目录
    if (window.electronAPI?.app?.factoryReset) {
      try {
        await window.electronAPI.app.factoryReset()
      } catch (error) {
        console.error('[恢复出厂] Electron IPC 失败', error)
      }
    }

    // 同时清除浏览器存储（IndexedDB / localStorage / sessionStorage）
    localStorage.clear()
    sessionStorage.clear()
    try {
      indexedDB.deleteDatabase('edu-workbench')
    } catch (_) {}

    // 清除数据库文件（Electron）
    if (window.electronAPI?.db?.clear) {
      try {
        await window.electronAPI.db.clear()
      } catch (_) {}
    }

    options.onConfirm?.()

    // 刷新页面
    setTimeout(() => location.reload(), 100)
  } catch (_) {
    options.onCancel?.()
  }
}
