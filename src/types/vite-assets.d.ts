/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * Vite 的 `?url` 资源导入（`import worker from 'x?url'`）。
 *
 * 这是**打包器的语法**，TypeScript 默认不认识，会报
 * 「Cannot find module 'pdfjs-dist/build/pdf.worker.min.mjs?url'」。
 * 声明一次，所有 `?url` 导入都能过 —— 与 electron-api.d.ts 同一个思路：
 * **把跨文件的共同形状声明一次，别在每个调用点打补丁**。
 */
declare module '*?url' {
  const url: string
  export default url
}
