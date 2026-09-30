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
