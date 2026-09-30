/**
 * 应用安全工具
 * 参考辅导员平台 security.js + 矿山智工 appLock.js
 * PIN 锁 + 空闲自动锁 + 暴力破解防护
 */

const LOCK_KEY = 'edu-workbench:lock'
const FAIL_KEY = 'edu-workbench:lock-failures'
const IDLE_KEY = 'edu-workbench:lock-idle-timeout'

let _idleTimer = null
let _unlocked = false

/**
 * FNV-1a 双重哈希（16 字符十六进制）
 * @param {string} text
 * @returns {string}
 */
export function hashText(text) {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 ^= c; h1 = Math.imul(h1, 0x01000193)
    h2 ^= c; h2 = Math.imul(h2, 0x811c9dc5)
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')
}

/**
 * 设置 PIN 码
 */
export function setPin(pin) {
  const hash = hashText(pin)
  localStorage.setItem(LOCK_KEY, hash)
  localStorage.removeItem(FAIL_KEY)
}

/**
 * 验证 PIN 码
 * @returns {boolean} 是否验证成功
 */
export function verifyPin(pin) {
  const stored = localStorage.getItem(LOCK_KEY)
  if (!stored) return true // 未设置锁

  const failures = parseInt(localStorage.getItem(FAIL_KEY) || '0', 10)

  // 5 次失败后锁定 1 分钟
  if (failures >= 5) {
    const lockUntil = parseInt(localStorage.getItem(LOCK_KEY + ':lockUntil') || '0', 10)
    if (Date.now() < lockUntil) return false
    localStorage.removeItem(FAIL_KEY)
  }

  const hash = hashText(pin)
  if (hash === stored) {
    localStorage.removeItem(FAIL_KEY)
    return true
  }

  // 记录失败
  const newFailures = failures + 1
  localStorage.setItem(FAIL_KEY, String(newFailures))
  if (newFailures >= 5) {
    localStorage.setItem(LOCK_KEY + ':lockUntil', String(Date.now() + 60000))
  }
  return false
}

/**
 * 是否设置了锁
 */
export function hasLock() {
  return !!localStorage.getItem(LOCK_KEY)
}

/**
 * 移除锁
 */
export function removeLock() {
  localStorage.removeItem(LOCK_KEY)
  localStorage.removeItem(FAIL_KEY)
  localStorage.removeItem(LOCK_KEY + ':lockUntil')
}

/**
 * 获取剩余锁定时间（秒）
 */
export function getLockRemaining() {
  const lockUntil = parseInt(localStorage.getItem(LOCK_KEY + ':lockUntil') || '0', 10)
  const remaining = Math.ceil((lockUntil - Date.now()) / 1000)
  return remaining > 0 ? remaining : 0
}

/**
 * 设置空闲自动锁超时（分钟）
 * @param {number} minutes - 超时分钟数，0 表示禁用
 */
export function setIdleTimeout(minutes) {
  localStorage.setItem(IDLE_KEY, String(minutes))
  _armIdleTimer()
}

/**
 * 获取空闲自动锁超时（分钟）
 * @returns {number}
 */
export function getIdleTimeout() {
  return parseInt(localStorage.getItem(IDLE_KEY) || '30', 10)
}

/**
 * 启动空闲自动锁计时器
 */
function _armIdleTimer() {
  clearTimeout(_idleTimer)
  const minutes = getIdleTimeout()
  if (minutes <= 0 || !hasLock()) return
  _idleTimer = setTimeout(() => {
    _unlocked = false
    // 触发锁屏事件，让 UI 层响应
    window.dispatchEvent(new CustomEvent('app:lock', { detail: { reason: 'idle' } }))
  }, minutes * 60000)
}

/**
 * 重置空闲计时器（用户活动时调用）
 */
export function touch() {
  if (_unlocked) _armIdleTimer()
}

/**
 * 解锁后启动空闲监控
 */
export function onUnlocked() {
  _unlocked = true
  _armIdleTimer()
}

/**
 * 锁定后停止空闲监控
 */
export function onLocked() {
  _unlocked = false
  clearTimeout(_idleTimer)
}

/**
 * 验证 PIN 码（增强版：含空闲锁状态管理）
 * @returns {boolean}
 */
export function verifyAndUnlock(pin) {
  const ok = verifyPin(pin)
  if (ok) onUnlocked()
  return ok
}

/**
 * 手动锁定
 */
export function lockNow() {
  _unlocked = false
  clearTimeout(_idleTimer)
  window.dispatchEvent(new CustomEvent('app:lock', { detail: { reason: 'manual' } }))
}

/**
 * 初始化安全模块（页面加载时调用）
 */
export function initSecurity() {
  // 监听用户活动
  const events = ['mousedown', 'keydown', 'touchstart', 'scroll']
  const handler = () => touch()
  events.forEach(e => document.addEventListener(e, handler, { passive: true }))
  // 启动空闲计时器
  _armIdleTimer()
}