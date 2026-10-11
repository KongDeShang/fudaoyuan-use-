/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 把 PDF 的一页画进 canvas（批次七 · 7C：详情抽屉里的内嵌预览）。
 *
 * 为什么不用 `<iframe src="...pdf">` / `<embed>` 直接显示：
 * 生产 CSP 是 `object-src 'none'`，而且**没有 frame-src** —— 那一档会落回
 * `default-src 'self'`；而 file:// 页面的 'self' 既不认第二个 file:// 地址，
 * 也不认 blob:。也就是说这条路在**开发环境（CSP_DEV，http://localhost）里是好的、
 * 打包后必然空白**，属于最难查的那一类。
 *
 * 画进 canvas 只需要 pdfjs（本来就随包）和 worker（CSP 里已经有 `worker-src 'self'`），
 * 一个字节的 CSP 都不用放松。打开文档那一段与提正文共用 borrowPdfDocument ——
 * worker 怎么起、`isEvalSupported`、怎么收尾，全项目只有那一份实现。
 */
import { borrowPdfDocument } from './docParser'

/** 页面放大的上限。再大也只是把同样的像素拉大，白白吃内存。 */
const MAX_SCALE = 3
/** 缩小的下限。太小的文件放大到糊、太长的文件缩到看不清，都不如让用户自己滚。 */
const MIN_SCALE = 0.2

/**
 * 打开一份 PDF 供翻页预览。
 *
 * **调用方必须调 release()**（抽屉关闭 / 组件卸载时各一次，重复调用是安全的）。
 *
 * @param {Uint8Array|ArrayBuffer} buffer 主进程读过来的字节
 * @returns {Promise<{numPages:number, renderPage:Function, release:Function}>}
 */
export async function openPdfPreview(buffer) {
  const { doc, numPages, release } = await borrowPdfDocument(buffer)
  let closed = false

  return {
    numPages,

    /**
     * 把第 n 页（从 1 开始）画进 canvas，按给定宽度适配。
     *
     * 宽高按 devicePixelRatio 放大再交给 pdfjs 的 transform 缩放 —— 不这么做的话，
     * 高分屏上正文是糊的（而且糊得像是文件本身的问题）。
     *
     * @param {number} n
     * @param {HTMLCanvasElement} canvas
     * @param {{maxWidth?: number}} [opts]
     * @returns {Promise<{width:number, height:number}>} 画出来的 CSS 尺寸
     */
    async renderPage(n, canvas, { maxWidth = 900 } = {}) {
      if (closed) throw new Error('这份 PDF 已经关掉了')
      const page = await doc.getPage(n)
      try {
        const base = page.getViewport({ scale: 1 })
        const fit = maxWidth > 0 ? maxWidth / base.width : 1
        const scale = Math.min(Math.max(fit, MIN_SCALE), MAX_SCALE)
        const viewport = page.getViewport({ scale })
        const width = Math.floor(viewport.width)
        const height = Math.floor(viewport.height)
        const dpr = Math.min(globalThis.devicePixelRatio || 1, 2)

        canvas.width = Math.floor(width * dpr)
        canvas.height = Math.floor(height * dpr)
        canvas.style.width = `${width}px`
        canvas.style.height = `${height}px`

        // 与 docParser 同一处：这一版 pdfjs 的类型把 canvas 变必填，
        // 而运行时给 canvasContext 照旧可用（背景/变换那几项都照传）。
        const task = page.render(/** @type {any} */ ({
          canvasContext: canvas.getContext('2d'),
          viewport,
          // 纸是白的。不写死的话画出来是透明的，深色主题下正文糊在背景里。
          background: '#ffffff',
          transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0]
        }))
        await task.promise
        return { width, height }
      } finally {
        // 放掉这一页的算符表；翻十几页也不至于把内存堆起来
        page.cleanup()
      }
    },

    release() {
      if (closed) return Promise.resolve()
      closed = true
      return release()
    }
  }
}
