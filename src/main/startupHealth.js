/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

const fs = require('fs')
const path = require('path')

/**
 * 启动自检（P1-5 / 愿景 F3）：用 userData 下的 running.lock 判断上次是否异常退出。
 *
 * 正常启动写标记，正常退出（before-quit 清理完）删标记；下次启动若标记还在，
 * 说明上次没走完退出流程（崩溃 / 强杀 / 断电）—— 配合「存在恢复点/备份」给用户
 * 一次恢复提示。
 */

const MARKER = 'running.lock'

/** @param {string} userDataDir */
function markerPath(userDataDir) {
  return path.join(userDataDir, MARKER)
}

/** 上次是否异常退出（标记还在 = 上次没清掉）
 * @param {string} userDataDir
 * @param {any} [fsImpl]
 */
function wasAbnormalExit(userDataDir, fsImpl = fs) {
  try { return fsImpl.existsSync(markerPath(userDataDir)) } catch (_) { return false }
}

/** 本次运行开始：写标记
 * @param {string} userDataDir
 * @param {any} [fsImpl]
 */
function markRunning(userDataDir, fsImpl = fs) {
  try {
    fsImpl.mkdirSync(userDataDir, { recursive: true })
    fsImpl.writeFileSync(markerPath(userDataDir), String(Date.now()))
  } catch (_) { /* 写不进不阻塞启动 */ }
}

/** 正常退出：删标记
 * @param {string} userDataDir
 * @param {any} [fsImpl]
 */
function markCleanShutdown(userDataDir, fsImpl = fs) {
  try { fsImpl.rmSync(markerPath(userDataDir), { force: true }) } catch (_) { /* 删不掉不影响 */ }
}

module.exports = { wasAbnormalExit, markRunning, markCleanShutdown }
