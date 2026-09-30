/**
 * 确认操作工具
 */

import { ElMessageBox } from 'element-plus'

/**
 * 确认删除
 * @param {string} name - 要删除的项目名称
 * @returns {Promise<boolean>}
 */
export async function confirmDelete(name) {
  try {
    await ElMessageBox.confirm(
      `确定删除「${name}」吗？此操作不可撤销。`,
      '确认删除',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
    return true
  } catch (_) {
    return false
  }
}

/**
 * 确认危险操作
 * @param {string} message - 提示信息
 * @returns {Promise<boolean>}
 */
export async function confirmDanger(message) {
  try {
    await ElMessageBox.confirm(message, '确认操作', {
      type: 'error',
      confirmButtonText: '确定',
      cancelButtonText: '取消'
    })
    return true
  } catch (_) {
    return false
  }
}