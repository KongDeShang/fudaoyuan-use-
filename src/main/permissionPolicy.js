/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 渲染进程权限白名单（G-8）。
 *
 * 本应用不需要摄像头、麦克风、定位或通知。默认全部拒绝，只保留明确的
 * 剪贴板读取（复制诊断信息/环境信息等纯用户主动动作）。
 */

const ALLOWED_PERMISSIONS = new Set(['clipboard-read'])

/** @param {string} permission */
function isPermissionAllowed(permission) {
  return ALLOWED_PERMISSIONS.has(String(permission || ''))
}

module.exports = { isPermissionAllowed, ALLOWED_PERMISSIONS }
