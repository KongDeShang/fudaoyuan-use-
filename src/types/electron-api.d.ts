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
 * 类型给 `any` 是**暂时**的，也是诚实的：这个桥有上百个方法，逐个抄一遍既容易过期、
 * 又会把 main 侧的形状钉死在渲染层。真要做精确，应该从 preload 那边导出类型。
 *
 * ⚠️ **`any` 拦不住"名字写错"**（审计 D8 订正）。这里原先写的是"它至少让『名字写错』
 * 这类错误在有类型检查的文件里能被拦住"—— 那在 `any` 下不成立：
 * `window.electronAPI.nonsense()` 照样过 typecheck。事实上正是这样漏掉过一次：
 * `FeedbackDialog.vue` 一直调 `window.api.xxx`（那个全局名从未被创建过），
 * 整个反馈邮件通道在真机上从未可用，而类型检查一路全绿。
 * 现在那件事由 `tests/electronApiNames.test.js` 兜住：它加载真实 preload 把暴露的
 * 方法树取下来，再扫渲染层里每一处 `window.electronAPI.a.b`，对不上的名字当场红。
 * 也就是说 —— **名字漂移的保障在测试里，不在这个 `.d.ts` 里**。
 */
declare interface Window {
  electronAPI: any
}
