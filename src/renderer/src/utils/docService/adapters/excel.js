/**
 * Excel 适配器
 */

/**
 * 导出为 Excel（需要 xlsx 库）
 */
export async function exportExcel(data, filename, columnMap) {
  try {
    const XLSX = await import('xlsx')
    const keys = Object.keys(columnMap)
    const headers = keys.map(k => columnMap[k])
    const rows = data.map(row => keys.map(k => row[k] ?? ''))
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1')
    XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`)
  } catch (_) {
    throw new Error('Excel 导出需要安装 xlsx 库')
  }
}