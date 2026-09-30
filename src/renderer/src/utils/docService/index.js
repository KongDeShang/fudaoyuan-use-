/**
 * 文档服务入口
 * 统一管理文档生成/导出
 */

import { exportCsv, exportStudentsCsv } from '../printer'

/**
 * 导出文档
 * @param {string} type - 文档类型
 * @param {Object} data - 数据
 * @param {Object} options - 选项
 */
export async function exportDocument(type, data, options = {}) {
  switch (type) {
    case 'csv-students':
      return exportStudentsCsv(data)
    case 'csv':
      return exportCsv(data, options.filename, options.columns)
    case 'json': {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = options.filename || 'export.json'
      a.click()
      URL.revokeObjectURL(url)
      return
    }
    default:
      throw new Error(`不支持的导出类型：${type}`)
  }
}