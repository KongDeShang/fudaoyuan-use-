/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 应用版本号唯一来源。
 *
 * __APP_VERSION__ 由 vite.config.mjs 在构建时用 package.json 的 version 注入
 * （见 define 段）。此前 App.vue、ebridge.js、llmClient.js、Settings.vue
 * 各自硬编码 '1.0.0' 作字面量，版本号一升就会静默对不上——
 * 关于页显示旧版本、而安装包已经是新版本。
 */
export const APP_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0-dev'

/**
 * 产品推广页（GitHub Pages 托管）。设置页「升级档位」按钮用系统浏览器打开它；
 * 它内含档位对比、下载与升级引导，是比本地离线档位表更完整的对外版本。
 * 与 electron-builder.yml 的 update 源、scripts/release.js 的固定名安装包配套维护。
 */
export const LANDING_URL = 'https://kongdeshang.github.io/fudaoyuan-landing/'
