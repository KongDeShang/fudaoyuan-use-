/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 硬件检测 IPC（2.4）：hardware:scan
 * 渲染层「检测我的电脑」/ 模型中心硬件卡共用同一份采集。
 * 返回 { hw, recommendation } —— recommendation 由 computeRecommendation 给出，
 * 与 ModelRegistry.autoSelectTier 的可选推荐共用同一评分口径。
 */
const { collectHardware, computeRecommendation } = require('./hardware')

/**
 * @param {{ipcMain:{handle:(channel:string, fn:Function)=>void}, assertTrusted:Function}} deps
 *   ipcMain 只需要 handle；assertTrusted 是来源校验（trust.js）
 */
function registerHardwareIpc({ ipcMain, assertTrusted }) {
  ipcMain.handle('hardware:scan', async (/** @type {any} */ event) => {
    assertTrusted(event)
    const hw = await collectHardware()
    const recommendation = computeRecommendation(hw)
    return { hw, recommendation }
  })
}

module.exports = { registerHardwareIpc }
