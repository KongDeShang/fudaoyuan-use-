/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 恢复出厂的步骤编排（评审 0.2）。
 *
 * 恢复出厂是**不可逆**的：清数据目录里的文件、清 IndexedDB / localStorage、清会话存储。
 * 原先这一整段被包在一个 `try { ... } catch (_) {}` 里 —— 任何一步抛错都被吞掉，
 * 界面上一句话都没有。用户面对的是「点了没反应」：要么以为已经清干净了，要么反复点。
 * 对不可逆操作来说，**静默失败比直接报错更糟**。
 *
 * 把「有哪几步、各自失败怎么记」抽成这个不依赖 Vue、不依赖 Electron 的纯函数，
 * 好处是它能在 node 里直接跑：三步分别注入，逐条验「失败被如实收进 failures、
 * 成功一条都不收」。界面那一层只负责把 failures 弹出来。
 *
 * @param {{isElectron?:boolean, resetElectron?:Function, destroyStorage?:Function, clearSession?:Function}} [o]
 *   isElectron：桌面端才去删用户数据目录下的文件；
 *   resetElectron：调主进程 app:factoryReset（返回 { ok, failed?, error? }）；
 *   destroyStorage：清 IndexedDB / localStorage（store.destroyStorage）；
 *   clearSession：清 sessionStorage。
 * @returns {Promise<{failures: string[], electronResult: object|null}>}
 *   failures 是逐条人话；空数组 = 全部成功。electronResult 保留补删、剩余项与释放量，
 *   由设置页决定是刷新界面还是退出后完成最后清理。
 */
export async function runFactoryResetSteps({ isElectron, resetElectron, destroyStorage, clearSession } = {}) {
  const failures = []
  let electronResult = null

  // 先关连接、作废在途写入、清两级存储，再让主进程删 userData。
  // 反过来（先删目录、再 destroyStorage）会留下两个坑：
  //   1. Chromium 还可能握着 IndexedDB / Local Storage 的文件句柄，主进程删到一半失败；
  //   2. destroyStorage 晚一步执行，可能在已删目录上重建库或把内存数据写回去。
  // 这个顺序与“不可逆”匹配：先让应用停止持有数据，再删文件。
  try {
    if (typeof destroyStorage === 'function') await destroyStorage()
  } catch (e) {
    failures.push('清空本地数据库失败：' + ((e && e.message) || e))
  }

  if (isElectron && typeof resetElectron === 'function') {
    try {
      const r = await resetElectron()
      electronResult = r && typeof r === 'object' ? r : null
      if (r && r.ok === false) {
        // 主进程把「删不掉的文件」列在 failed 里（见 main/appIpc.js 的 app:factoryReset）
        for (const item of (r.failed || [])) {
          const name = (item && item.name) || String(item)
          const detail = item && item.error ? `：${item.error}` : ''
          failures.push(`${name}${detail}`)
        }
      } else if (r && r.error) {
        failures.push(String(r.error))
      }
    } catch (e) {
      failures.push('删除数据目录里的文件失败：' + ((e && e.message) || e))
    }
  }

  // 会话存储清不掉不影响数据安全（它只在本次会话内有效），所以失败不记账
  try {
    if (typeof clearSession === 'function') clearSession()
  } catch (_) { /* 隐私模式下可能不可用 */ }

  return { failures, electronResult }
}
