/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * D-3：顶栏同步状态信号（模块级单例，不依赖页面生命周期）。
 */

import { reactive } from 'vue'

export const syncSignal = reactive({
  /** 同步服务是否在跑 */
  running: false,
  /** 本机待同步条数 */
  pending: 0,
  /** 未裁定冲突条数 */
  conflicts: 0,
  /** 本机 HTTP 端口（给成员手工连接用） */
  port: 0,
  /** 是否已绑定班级工作区 */
  bound: false
})

/** @param {any} status @param {number} pending */
export function updateSyncSignal(status, pending) {
  syncSignal.running = !!(status && status.running)
  syncSignal.conflicts = Array.isArray(status && status.conflicts) ? status.conflicts.length : 0
  syncSignal.port = Number(status && status.address && status.address.port) || 0
  syncSignal.pending = Number(pending) || 0
  syncSignal.bound = Boolean(status && status.classId)
}
