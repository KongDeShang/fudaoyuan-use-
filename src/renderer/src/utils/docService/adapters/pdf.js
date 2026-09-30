/**
 * PDF 适配器
 */

/**
 * 打印为 PDF（通过浏览器打印功能）
 */
export function printToPdf(html, filename) {
  const printWindow = window.open('', '_blank')
  if (!printWindow) return

  printWindow.document.write(`<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>${filename || '导出'}</title>
<style>
  body { font-family: "Microsoft YaHei", sans-serif; padding: 20px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #ddd; padding: 8px; }
  th { background: #f5f5f5; }
</style></head><body>
${html}
<script>window.onload=function(){window.print()}<\/script>
</body></html>`)
  printWindow.document.close()
}