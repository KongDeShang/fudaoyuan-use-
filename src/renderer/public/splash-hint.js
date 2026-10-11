/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 冷启动兜底提示（在 Vue 挂载前执行）。
 *
 * Vue 挂载会替换 #app（连同里面那块启动闪屏）。若 15 秒还没挂完（比如第一次
 * 冷编译、或者磁盘很慢），就把闪屏上的"正在加载数据…"换成慢提示，并给出重试入口
 * —— 免得用户对着静止画面以为卡死。
 *
 * 这段逻辑原先**内联写在 index.html 里**，2026-10-06 在打包产物上实测时发现它
 * 从来没生效过，一共两处原因：
 *   1. 正式包的 CSP 是 `script-src 'self' 'wasm-unsafe-eval'`（没有 unsafe-inline，
 *      见 src/main/index.js 的 CSP_PROD），内联脚本被整段拦掉，控制台只留一句
 *      `Executing inline script violates …`。dev 的 CSP_DEV 带 'unsafe-inline'，
 *      所以这个错只在打包产物上现形。同理，原来重试链接上的
 *      `onclick="location.reload()"` 那种内联事件处理器也被拦。
 *   2. 判据里那个 `document.getElementById('splash-bar')` —— **页面上根本没有这个 id**
 *      （进度条只有 class `boot-splash__bar`），于是条件恒假，兜底提示在 dev 里也从不出现。
 *      现在只看 `#splash-slow` 与 `#splash-hint`：这两个节点只存在于闪屏内部，
 *      它们在就说明"Vue 还没挂上、闪屏还挂着"，挂载之后查不到，回调自然变空操作。
 * 所以：逻辑挪到这个同源文件里，事件用 addEventListener 挂。
 * tests/indexHtmlCsp.test.js 守着 index.html 里不再出现内联脚本与 on* 属性。
 */
;(function () {
  try {
    setTimeout(function () {
      var slow = document.getElementById('splash-slow')
      var hint = document.getElementById('splash-hint')
      if (slow && hint) {
        hint.textContent = '正在加载数据，请稍候…'
        slow.style.display = 'block'
      }
    }, 15000)

    var retry = document.getElementById('splash-retry')
    if (retry) {
      retry.addEventListener('click', function (e) {
        e.preventDefault()
        location.reload()
      })
    }
  } catch (_) {
    // 闪屏脚本不参与业务，失败静默
  }
})()
