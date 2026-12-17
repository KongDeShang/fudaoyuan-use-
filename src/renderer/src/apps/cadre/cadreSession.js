/* ==================================================
 * 班干部工作平台 · 登录会话
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { ref } from 'vue'

/**
 * 登录会话只放身份快照，**不放密码、不放凭据**。
 *
 * 用 sessionStorage 而不是 settings：关闭应用就要重新登录，符合「账号在人在」的
 * 班干部端使用方式；同时避免把「已登录」写进 JSON 备份、导出或诊断包。
 * 会话不是权限源 —— 每次进入应用都会和本机账号表比对一次，账号被停用或
 * 被重新下发时，会话立即失效。
 */

export const CADRE_SESSION_KEY = 'cadre-auth-session'

/** @returns {any|null} */
function loadSession() {
  try {
    const raw = sessionStorage.getItem(CADRE_SESSION_KEY)
    if (!raw) return null
    const value = JSON.parse(raw)
    if (!value || typeof value !== 'object' || !value.accountId) return null
    return value
  } catch (_) {
    return null
  }
}

/** 全局会话响应式状态：门禁与顶栏身份徽标共享同一份，不在组件里各存一份。 */
export const cadreSession = ref(loadSession())

/** @returns {any|null} */
export function readCadreSession() {
  return cadreSession.value
}

/** @param {any} session */
export function setCadreSession(session) {
  try {
    if (!session) sessionStorage.removeItem(CADRE_SESSION_KEY)
    else sessionStorage.setItem(CADRE_SESSION_KEY, JSON.stringify(session))
  } catch (_) {
    // 隐私模式/配额异常：内存态仍可继续用，只是重启后要重新登录。
  }
  cadreSession.value = session || null
}

export function clearCadreSession() {
  setCadreSession(null)
}

/**
 * 从账号生成会话快照。
 * @param {any} account
 */
export function sessionFromAccount(account) {
  if (!account || !account.id) return null
  const position = String(account.position || '').trim()
  return {
    // 有职务 = 班干部；无职务 = 普通学生（同一套学号 + 密码登录，权限按只读口径）
    role: position ? 'cadre' : 'student',
    accountId: account.id,
    studentNo: account.studentNo,
    name: account.name,
    organization: account.organization || '',
    position,
    className: account.className,
    classId: account.classId || '',
    mustChangePassword: account.mustChangePassword === true,
    loginAt: new Date().toISOString()
  }
}

/**
 * 普通浏览会话：学号进入、无密码、只读。班干部端是单班设备，
 * 学号在这里仅作身份标识，不携带任何权限。
 * @param {{studentNo:string, name?:string, classId?:string, className?:string, verified?:boolean}} student
 */
export function sessionFromStudent(student) {
  const studentNo = String(student && student.studentNo || '').trim()
  if (!studentNo) return null
  return {
    role: 'student',
    studentNo,
    name: String(student.name || ''),
    organization: '',
    position: '',
    className: String(student.className || ''),
    classId: String(student.classId || ''),
    verified: student.verified !== false,
    loginAt: new Date().toISOString()
  }
}
