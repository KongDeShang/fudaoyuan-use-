/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 照片压缩。
 *
 * 照片是**存进学生记录里**的 data URL，而整个应用状态是一个对象、每次防抖保存
 * 都整体重写一遍 IndexedDB（见 stores/appStore.js 的 idbSave）—— 所以原图
 * 几 MB 的 base64 不能直接进记录，否则每敲一个字都在搬运几十 MB。
 *
 * 压到 256×256 的 JPEG：够头像用，单张约 15–25 KB。
 */

/** 中心裁成正方形。纯算术，所以能单测（canvas 本身在 node 环境跑不了）。 */
/** @param {any} iw
 * @param {any} ih */
export function calcThumbRect(iw, ih) {
  const side = Math.min(iw, ih)
  return { sx: (iw - side) / 2, sy: (ih - side) / 2, sw: side, sh: side }
}

/**
 * 把 File 压成正方形 JPEG 的 data URL。
 *
 * @param {File|Blob} file
 * @param {{size?: number, quality?: number}} [options]
 * @returns {Promise<string>} `data:image/jpeg;base64,...`
 */
export function compressImage(file, { size = 256, quality = 0.8 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      try {
        const { sx, sy, sw, sh } = calcThumbRect(img.naturalWidth, img.naturalHeight)
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('canvas context unavailable')
        // 先铺白底：带透明通道的 PNG 直接转 JPEG 会把透明区域画成黑色
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, size, size)
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size)
        resolve(canvas.toDataURL('image/jpeg', quality))
      } catch (error) {
        reject(error)
      } finally {
        URL.revokeObjectURL(url)
      }
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('图片解码失败，请换一张图片'))
    }

    img.src = url
  })
}
