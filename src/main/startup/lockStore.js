/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 界面锁（v2.3 阶段 D）：PIN 的存储、校验与持久化，外加"首次引导完成"标记。
 *
 * 为什么 PIN 的加盐哈希只在这里算、从不回给渲染层：
 *   渲染层只拿 `{ pinSet, onboarded }` 两个布尔，以及提交"待校验的 PIN"；
 *   哈希 / 盐 / 明文一概不进渲染层。界面锁本意是"挡住顺手点开这台电脑的人"，
 *   不是要变成一个强安全系统（本地单机、无远端），所以不追求白名单式防御，
 *   但"明文或可逆哈希落到渲染层 / 落盘"这种低级错也不该犯 —— 那会让
 *   "锁了个寂寞"。
 *
 * 落盘位置：userData/lock.json（与 license.json 同目录，同一套原子写）。
 * 结构：{ salt, hash, onboarded }。salted = scrypt(pin, salt)。PIN 允许 4–6 位数字。
 */

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { writeJsonAtomic } = require('../atomicWrite')

const PIN_RE = /^\d{4,6}$/

function lockFilePath(userDataDir) {
  return path.join(userDataDir, 'lock.json')
}

/**
 * 读当前锁状态。
 * @returns {{ pinSet:boolean, onboarded:boolean, _salt?:string, _hash?:string }}
 *         私有字段（_salt/_hash）只供本模块内部用，不要在 IPC 里外泄。
 */
function readLock(userDataDir) {
  try {
    const raw = fs.readFileSync(lockFilePath(userDataDir), 'utf-8')
    const obj = JSON.parse(raw)
    const salt = obj && typeof obj.salt === 'string' ? obj.salt : null
    const hash = obj && typeof obj.hash === 'string' ? obj.hash : null
    return {
      pinSet: !!(salt && hash),
      onboarded: !!(obj && obj.onboarded),
      _salt: salt,
      _hash: hash
    }
  } catch (_) {
    // 文件不存在 / 半截 / 格式坏 → 一律当"未设置 PIN、未完成引导"。
    return { pinSet: false, onboarded: false }
  }
}

function persist(userDataDir, state) {
  writeJsonAtomic(lockFilePath(userDataDir), {
    salt: state._salt || null,
    hash: state._hash || null,
    onboarded: !!state.onboarded
  })
}

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32).toString('hex')
}

/**
 * 常时等长比较，避免通过返回时间猜 PIN（纯防御性，界面锁场景价值有限，
 * 但成本为零，写上也顺手）。
 */
function safeEqual(a, b) {
  const ba = Buffer.from(String(a), 'hex')
  const bb = Buffer.from(String(b), 'hex')
  if (ba.length !== bb.length) return false
  return crypto.timingSafeEqual(ba, bb)
}

/**
 * 注册界面锁相关的全部 IPC。
 * @param {{ ipcMain:{handle:(channel:string, fn:Function)=>void}, userDataDir:()=>string }} options
 *   ipcMain 只声明用得到的 handle（理由同 feedbackIpc：`{object}` 会让每次调用都报错）
 */
function registerLockIpc({ ipcMain, userDataDir }) {
  // 状态查询：渲染层只知道两个布尔。
  ipcMain.handle('lock:get', () => {
    const s = readLock(userDataDir())
    return { pinSet: s.pinSet, onboarded: s.onboarded }
  })

  // 设置 / 更换 PIN。仅 4–6 位数字；成功返回 pinSet:true。
  ipcMain.handle('lock:setPin', (_event, payload) => {
    const pin = String((payload && payload.pin) || '').trim()
    if (!PIN_RE.test(pin)) return { ok: false, reason: 'invalid' }
    const cur = readLock(userDataDir())
    const salt = crypto.randomBytes(16).toString('hex')
    persist(userDataDir(), {
      _salt: salt,
      _hash: hashPin(pin, salt),
      onboarded: cur.onboarded
    })
    return { ok: true, pinSet: true }
  })

  // 清除 PIN（设置页可关掉界面锁）。
  ipcMain.handle('lock:clearPin', () => {
    const cur = readLock(userDataDir())
    persist(userDataDir(), { onboarded: cur.onboarded })
    return { ok: true, pinSet: false }
  })

  // 校验 PIN。未设置 PIN 时一律放行（锁没设就等于没这道门）。
  ipcMain.handle('lock:verify', (_event, payload) => {
    const pin = String((payload && payload.pin) || '').trim()
    if (!PIN_RE.test(pin)) return { ok: false }
    const s = readLock(userDataDir())
    if (!s.pinSet) return { ok: true }
    return { ok: safeEqual(hashPin(pin, s._salt), s._hash) }
  })

  // 标记"首次引导已看完"（做完 Onboarding 后渲染层调一次）。
  ipcMain.handle('lock:setOnboarded', () => {
    const cur = readLock(userDataDir())
    persist(userDataDir(), { ...cur, onboarded: true })
    return { ok: true, onboarded: true }
  })
}

module.exports = { registerLockIpc, readLock, hashPin, safeEqual, lockFilePath, PIN_RE }
