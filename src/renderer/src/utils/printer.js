/**
 * 打印/PDF 导出工具
 */

import { toDateStr } from './dates'

/**
 * 打印指定元素
 * @param {string|HTMLElement} target - CSS 选择器或 DOM 元素
 * @param {Object} options
 * @param {string} options.title - 打印标题
 */
export function printElement(target, options = {}) {
  const { title = '' } = options
  const el = typeof target === 'string' ? document.querySelector(target) : target
  if (!el) return

  const printWindow = window.open('', '_blank')
  if (!printWindow) return

  printWindow.document.write(`<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>${title || '打印'}</title>
<style>
  body { font-family: "Microsoft YaHei", sans-serif; padding: 20px; color: #333; }
  h1, h2, h3 { color: #1a1a2e; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; }
  th, td { border: 1px solid #ddd; padding: 8px 12px; text-align: left; }
  th { background: #f5f5f5; font-weight: 600; }
</style></head><body>
${title ? `<h2>${title}</h2>` : ''}
${el.innerHTML}
<script>window.onload=function(){window.print();window.close()}<\/script>
</body></html>`)
  printWindow.document.close()
}

/**
 * 导出为 CSV
 * @param {Object[]} data - 数据数组
 * @param {string} filename - 文件名
 * @param {Object} columnMap - 列映射 { key: '显示名' }
 */
export function exportCsv(data, filename, columnMap) {
  if (!data.length) return
  const keys = Object.keys(columnMap)
  const headers = keys.map(k => columnMap[k])
  const rows = data.map(row =>
    keys.map(k => {
      const val = String(row[k] ?? '').replace(/"/g, '""')
      return val.includes(',') || val.includes('"') || val.includes('\n') ? `"${val}"` : val
    }).join(',')
  )
  const csv = '﻿' + headers.join(',') + '\n' + rows.join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * 导出学生花名册为 CSV
 */
export function exportStudentsCsv(students) {
  exportCsv(students, `学生花名册-${toDateStr()}.csv`, {
    studentNo: '学号', name: '姓名', gender: '性别',
    class: '班级', major: '专业', phone: '手机号', status: '状态'
  })
}