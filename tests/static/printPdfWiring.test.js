import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

/**
 * G-9 · 原生 PDF 导出的接线守卫。
 *
 * 隐藏窗口 + printToPDF 在单测里起不来（需要真实 Electron），所以这里守源码：
 *   · 主进程 IPC 走 assertTrusted、经系统保存框、隐藏窗口渲染后落盘；
 *   · preload 暴露 print.exportPdf；
 *   · 学生页有一键 PDF 入口，且复用同一份 buildPrintHtml。
 */
describe('原生 PDF 导出接线（源码守卫）', () => {
  it('主进程 registerPrintPdfIpc 有 assertTrusted 闸门与 printToPDF 落盘', () => {
    const src = read('src/main/printPdf.js')
    expect(src).toContain("ipcMain.handle('print:pdf'")
    expect(src).toContain('assertTrusted(event)')
    expect(src).toContain('showSaveDialog')
    expect(src).toContain('printToPDF')
    expect(src).toContain('writeFileAtomicAsync')
  })

  it('preload 暴露 print.exportPdf，学生页有一键 PDF 入口', () => {
    const preload = read('src/preload/index.js')
    expect(preload).toContain("ipcRenderer.invoke('print:pdf', payload)")
    const students = read('src/renderer/src/views/Students.vue')
    expect(students).toContain('command="pdf"')
    expect(students).toContain('exportPrintPDF')
  })
})
