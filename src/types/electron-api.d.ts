/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * preload 注入的那个桥（src/preload/index.js 的 contextBridge.exposeInMainWorld）。
 *
 * 为什么单独声明一份：渲染层到处写 `window.electronAPI.xxx`，而 DOM 的 Window
 * 类型里没有这个属性 —— 不声明的话，**每一个**碰它的文件都要吃一串 TS2551
 * （「Property 'electronAPI' does not exist on type 'Window'」）。
 *
 * 类型给 `any` 是**暂时**的，也是诚实的：这个桥有几十个方法，逐个抄一遍既容易过期、
 * 又会把 main 侧的形状钉死在渲染层。真要做精确，应该从 preload 那边导出类型。
 * 现阶段它至少让「名字写错」这类错误在有类型检查的文件里能被拦住。
 */
declare interface Window {
  electronAPI: any
}
