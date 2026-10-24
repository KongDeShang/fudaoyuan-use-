/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * Vite 在构建时用 `define` 注入的全局常量（见 vite.config.mjs 的 define 块）。
 *
 * 这类名字是**打包器生成**的，TypeScript 不知道它们存在 ——
 * 不声明就会报「Cannot find name '__APP_VERSION__'」（version.js 里就是这一处）。
 * 与 electron-api.d.ts / vite-assets.d.ts 同一个思路：跨文件共用的东西声明一次。
 *
 * 新增 define 时**记得在这里补一行**：漏了不影响运行，只会在类型检查里冒出来。
 */
declare const __APP_VERSION__: string
declare const __APP_EDITION__: string
