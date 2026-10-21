/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * IPC 错误的可读文案。
 *
 * 主进程 `ipcMain.handle` 里 `throw new Error('不支持的文件类型：.exe')`，
 * 渲染层 `invoke` 收到的是**被 Electron 包了一层壳**的错误：
 *
 *     Error invoking remote method 'docs:addFile': Error: 不支持的文件类型：.exe
 *
 * 那层壳是框架的实现细节（换个 Electron 版本可能就变了），而我们要给用户看的
 * 只是主进程写的那半句。直接把整串摆到提示条上，用户不仅看不懂，还会以为是自己
 * 点错了 —— 而真相往往是"这个类型本来就不收"。
 *
 * 另外，"An object could not be cloned." 这类英文也翻一下：它出现的原因是渲染层
 * 把一个不能结构化克隆的东西（函数、Proxy…）递给了主进程，属于内部错误，
 * 不该让用户对着英文猜。
 *
 * 放在这里而不是各写一份：备份与资料库两条链路都要显示主进程的拒绝原因，
 * "剥壳"的正则一旦分家，两边对同一种错误就会给出不一样的文案。
 */

/** `Error invoking remote method 'docs:addFile': Error: 真正的意思` → 真正的意思 */
const INVOKE_WRAP = /^Error invoking remote method '[^']*':\s*(?:Error:\s*)?/

/** @param {any} e */
export function readableIpcError(e) {
  // 只认"字符串"与"带 message 的对象"两种。
  //
  // 原先兜底写的是 `String(e)` —— 于是一个普通对象（`{}`、事件对象、IPC 回包）
  // 会原样变成 `[object Object]` 显示给用户："打开文件夹失败：[object Object]"。
  // 那正是这个函数存在的意义（不让用户对着内部形状猜）。测不出来是因为没人喂过它非 Error。
  const raw = typeof e === 'string' ? e : ((e && typeof e.message === 'string') ? e.message : '')
  if (/could not be cloned/i.test(raw)) return '数据无法传给后台进程（内部错误）'
  const msg = raw.replace(INVOKE_WRAP, '').trim()
  return msg || '未知原因'
}
