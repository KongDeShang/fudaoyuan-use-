/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 样式文件的副作用导入（`import 'x.css'`）。
 *
 * 这类导入**只为副作用**（把样式挂上去），TypeScript 默认不认识 `.css`，
 * 会报 `TS2882: Cannot find module or type declarations for side-effect import`。
 * main.js 一次就导了 7 份样式表（element-plus、深色变量、自己的 tokens/layout/feedback），
 * 声明一次全解决。
 */
declare module '*.css' {
  const css: string
  export default css
}
