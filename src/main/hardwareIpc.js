/**
 * 硬件检测 IPC（2.4）：hardware:scan
 * 渲染层「检测我的电脑」/ 模型中心硬件卡共用同一份采集。
 * 返回 { hw, recommendation } —— recommendation 由 computeRecommendation 给出，
 * 与 ModelRegistry.autoSelectTier 的可选推荐共用同一评分口径。
 */
const { collectHardware, computeRecommendation } = require('./hardware')

/**
 * @param {object} deps { ipcMain, assertTrusted }
 */
function registerHardwareIpc({ ipcMain, assertTrusted }) {
  ipcMain.handle('hardware:scan', async (event) => {
    assertTrusted(event.sender)
    const hw = await collectHardware()
    const recommendation = computeRecommendation(hw)
    return { hw, recommendation }
  })
}

module.exports = { registerHardwareIpc }
