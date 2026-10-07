/**
 * 下载某张表的导入模板。
 *
 * 单独一个小模块，是因为"下载模板"的入口有三处（设置页的总入口、成绩页的按钮、
 * 导入对话框里"还没准备好？先下模板"），而生成 CSV 的那段只有一份
 * （dataSheets.buildTemplate，由声明推出来）。
 */
import { buildTemplate } from './dataSheets'
import { downloadFile } from './studentExport'

export function downloadSheetTemplate(sheet, { includeSensitive = false } = {}) {
  if (!sheet) return false
  downloadFile(`${sheet.label}导入模板.csv`, buildTemplate(sheet, includeSensitive), 'text/csv')
  return true
}
