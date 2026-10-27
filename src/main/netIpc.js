/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 「连接外部网络」开关的 IPC 通道（批次八 · 8A）。
 *
 * 形状照抄 updateIpc.js：三个一问一答的通道，外加一个**推**的通道
 * `net:changed`。推是必须的 —— 开关可能被三处改动：设置页那一栏、弹窗里那句
 * 「打开并继续」、以及主进程自己给外链弹的原生对话框。后两处发生时渲染层
 * 并不知情，而它需要立刻把状态点、开关、资讯页那句说明一起更新。
 *
 * 实现细节都在 netGuard.js，这里是薄薄一层，只做三件事：来源校验、把
 * 载荷归一（见过太多"界面传字符串、实现收对象"的契约漂移）、以及推送。
 */
/**
 * 依赖全部注入。类型写在**整个参数**上 —— 放在解构属性上的那行类型注解不生效
 * 默认值 `= () => {}` 的零参签名会赢，于是 `onEnabledChange(r.enabled)` 报「多传了一个参数」。
 * @param {{ipcMain:{handle:Function}, assertTrusted:Function, guard:Record<string, any>,
 *   getWindow?:() => any, onEnabledChange?: (enabled:boolean) => void}} o
 */
function registerNetIpc({
  ipcMain,
  assertTrusted,
  guard,
  getWindow = () => null,
  onEnabledChange = () => {}
}) {
  function push() {
    const win = getWindow()
    if (!win) return
    // 这里**只能**调它，不能顺手把 `win.isDestroyed` 本身当布尔看：那是个函数
    // 对象，永远为真，于是一进函数就返回 —— 表现是"主进程状态一切正常，界面
    // 永远停在旧状态"。见 tests/updateIpc.test.js 里同名的那条用例。
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return
    try {
      win.webContents.send('net:changed', guard.getState())
    } catch (_) {
      // 推失败不影响主进程状态：界面下次 invoke 会拿到最新的
    }
  }

  /** `true` / `{enabled:true}` / `'on'` 都收；只认"明确的真" */
  /** @param {any} payload */
  function pickEnabled(payload) {
    if (typeof payload === 'boolean') return payload
    if (payload && typeof payload === 'object') return payload.enabled === true
    return payload === 'on'
  }

  /** `'model'` / `{kind:'model'}` 都收（契约漂移的兜底） */
  /** @param {any} payload */
  function pickKind(payload) {
    if (typeof payload === 'string') return payload
    if (payload && typeof payload === 'object') return String(payload.kind || '')
    return ''
  }

  ipcMain.handle('net:getState', (/** @type {any} */ event) => {
    assertTrusted(event)
    return { ok: true, state: guard.getState() }
  })

  ipcMain.handle('net:setEnabled', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const r = guard.setEnabled(pickEnabled(payload))
    if (r.ok) {
      push()
      // 打开开关后要顺手把"该做而没做"的事补上 —— 目前只有启动更新检查
      // （策略为 off 时不动，那是用户明确说不要）。
      onEnabledChange(r.enabled)
    }
    return { ...r, state: guard.getState() }
  })

  ipcMain.handle('net:grantOnce', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const r = guard.grantOnce(pickKind(payload))
    return { ...r, state: guard.getState() }
  })

  return { push }
}

module.exports = { registerNetIpc }
