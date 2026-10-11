/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * `*.vue` 模块声明（Vue 生态的标准做法）。
 *
 * 没有它，任何 `import X from './X.vue'` 都报
 * 「Cannot find module './X.vue' or its corresponding type declarations」——
 * 项目的路由与 25 个 domain 全是**动态 import .vue**，一进来就是几十条同源报错。
 *
 * ⚠️ 那个 `import type` 必须写在 **`declare module` 块里面**：
 * 文件顶层只要有 import/export，这个文件就变成"模块"，
 * 而通配模块声明 `declare module '*.vue'` **只在脚本（非模块）文件里生效**。
 * 我第一版把 import 写在顶层，于是声明被忽略、32 条报错一条没少 —— 长这样：
 *
 *   import type { DefineComponent } from 'vue'   // ← 顶层，会毁掉整份声明
 *   declare module '*.vue' { … }
 *
 * 声明的是**组件类型**而不是 `any`：这样调用方至少知道自己拿到的是个组件；
 * 真要逐个 prop 精确，需要 `vue-tsc`（那是另一件事，见 UPGRADE_PLAN 第 5 期）。
 */
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}
