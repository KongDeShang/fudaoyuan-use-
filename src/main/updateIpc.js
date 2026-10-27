/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 自动更新的 IPC 通道（批次五 · 7d）。
 *
 * 拆成独立文件的理由与 appIpc / backupIpc 一样：探针与单测要能注册**同一份**
 * 实现，验的是真的策略判定与真的状态流转。另外它与那几个文件有个本质区别 ——
 * 这几个通道只在**打包后**才有意义（开发模式下没有 app-update.yml，也没有
 * updater），把它挂在 appIpc 里会让"应用级 IPC"这个文件同时承担
 * "一定要能用"和"可能整个不可用"两件事。
 *
 * 一个通道专门用来**推**：`update:status`。更新是主进程单方面发生的
 * （启动检查、后台下载），渲染层没法靠一问一答知道，只能订阅。
 *
 * ## 返回值永远带 `ok`
 *
 * 没有更新源、策略是 off、网络不通 —— 全都做成 `{ ok:false, reason, error }`
 * 返回给界面，而不是抛异常或者静默返回 {}。界面据此说人话；静默的话，
 * 用户看到的就是"点了检查更新，什么也没发生"。
 * @param {{ipcMain: any, assertTrusted: any, controller: any, getWindow?: () => any}} deps
 */
function registerUpdateIpc({ ipcMain, assertTrusted, controller, getWindow = () => null }) {
  /** 状态变化 → 推给渲染层。窗口没了（正在退出）就跳过，不报错。 */
  /** @param {any} state */
  function push(state) {
    const win = getWindow()
    if (!win) return
    // 这里**只能**调它，不能顺手把 `win.isDestroyed` 本身当布尔看：
    // 那是个函数对象，永远为真，于是这个函数会在第一行就返回 ——
    // 表现是"主进程状态一切正常，界面永远停在旧状态"，而任何单测只要不真的
    // 推一次都发现不了。见 tests/updateIpc.test.js 的同名用例。
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return
    try {
      win.webContents.send('update:status', state)
    } catch (_) {
      // 推送失败不影响主进程这边的状态：界面下次 invoke 会拿到最新状态
    }
  }

  ipcMain.handle('update:getState', (/** @type {any} */ event) => {
    assertTrusted(event)
    return { ok: true, state: controller.getState() }
  })

  ipcMain.handle('update:check', async (/** @type {any} */ event) => {
    assertTrusted(event)
    const r = await controller.check({ manual: true })
    return { ...r, state: controller.getState() }
  })

  ipcMain.handle('update:download', async (/** @type {any} */ event) => {
    assertTrusted(event)
    const r = await controller.download()
    return { ...r, state: controller.getState() }
  })

  ipcMain.handle('update:install', (/** @type {any} */ event) => {
    assertTrusted(event)
    return { ...controller.install(), state: controller.getState() }
  })

  ipcMain.handle('update:setStrategy', (/** @type {any} */ event, /** @type {any} */ strategy) => {
    assertTrusted(event)
    // 用户在设置页把它改回 auto/notify 时，顺手把启动检查也重新挂上 ——
    // 否则"这次开机我没查过"，而用户刚说完"要自动更新"。
    const r = controller.setStrategy(strategy)
    if (r.ok && controller.getStrategy && controller.getStrategy() !== 'off') controller.start()
    return { ...r, state: controller.getState() }
  })

  ipcMain.handle('update:skipVersion', (/** @type {any} */ event, /** @type {any} */ version) => {
    assertTrusted(event)
    return { ...controller.setSkipVersion(version), state: controller.getState() }
  })

  return { push }
}

module.exports = { registerUpdateIpc }
