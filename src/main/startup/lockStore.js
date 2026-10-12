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
 *
 * 2.3.4 · E6 安全加固（此前本文件是全项目唯一游离在安全纪律之外的 IPC 模块）：
 *   ① 全部 handler 接入 assertTrusted —— 之前任何人都能调；
 *   ② clearPin 必须先验当前 PIN —— 之前不验即可把界面锁整个摘掉，锁形同虚设；
 *      setPin 在已设 PIN 时同样要验旧 PIN（否则"换 PIN"= 不用旧密码就能顶掉它）；
 *   ③ verify 加失败计数 + 指数退避 —— 之前可以无限次暴力猜 4 位数字 PIN；
 *   ④ scryptSync → 异步 crypto.scrypt —— 同步版每次校验卡主进程几十毫秒，
 *      配合限次逻辑（故意让失败变慢）也更自然。
 */

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { writeJsonAtomic } = require('../atomicWrite')

const PIN_RE = /^\d{4,6}$/

/** 连续失败多少次后开始退避；退避时长 30s 起步翻倍，封顶 15 分钟（进程内存态） */
const MAX_FREE_FAILS = 5
const BACKOFF_BASE_MS = 30 * 1000
const BACKOFF_CAP_MS = 15 * 60 * 1000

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

/** 异步 scrypt：不占主进程主线程（E6 ④）。错误交给调用方（视为校验失败）。 */
function scryptPinAsync(pin, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(pin), salt, 32, (err, key) => {
      if (err) reject(err)
      else resolve(key.toString('hex'))
    })
  })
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
 * @param {{ ipcMain:{handle:(channel:string, fn:Function)=>void},
 *           userDataDir:()=>string,
 *           assertTrusted:(event:any)=>void }} options
 *   ipcMain 只声明用得到的 handle（理由同 feedbackIpc：`{object}` 会让每次调用都报错）
 */
function registerLockIpc({ ipcMain, userDataDir, assertTrusted }) {
  // —— 失败退避（进程内存态；重启即清，界面锁本就挡"顺手开电脑的人"）——
  let failCount = 0
  let lockedUntil = 0

  function lockedForSeconds(now) {
    return Math.max(0, Math.ceil((lockedUntil - now) / 1000))
  }

  /** 失败一次：攒满 MAX_FREE_FAILS 后开始指数退避（30s、60s、120s…封顶 15 分钟） */
  function noteFail(now) {
    failCount += 1
    if (failCount >= MAX_FREE_FAILS) {
      const delay = Math.min(BACKOFF_BASE_MS * 2 ** (failCount - MAX_FREE_FAILS), BACKOFF_CAP_MS)
      lockedUntil = now + delay
    }
  }

  /**
   * 校验一个 PIN（verify 与 clearPin/setPin 的旧 PIN 校验共用）。
   * @returns {Promise<{ok:boolean, lockedFor?:number}>}
   */
  async function checkPin(pin) {
    const now = Date.now()
    const remain = lockedForSeconds(now)
    if (remain > 0) return { ok: false, lockedFor: remain }
    const s = readLock(userDataDir())
    if (!s.pinSet) return { ok: true } // 锁没设就等于没这道门（与原行为一致）
    try {
      const h = await scryptPinAsync(pin, s._salt)
      if (safeEqual(h, s._hash)) {
        failCount = 0
        lockedUntil = 0
        return { ok: true }
      }
    } catch (_) {
      noteFail(now) // 哈希算不出来按失败计，不给"绕过计算"留口子
      return { ok: false, lockedFor: lockedForSeconds(now) }
    }
    noteFail(now)
    return { ok: false, lockedFor: lockedForSeconds(now) }
  }

  // 状态查询：渲染层只知道两个布尔。
  ipcMain.handle('lock:get', (event) => {
    assertTrusted(event)
    const s = readLock(userDataDir())
    return { pinSet: s.pinSet, onboarded: s.onboarded }
  })

  // 设置 / 更换 PIN。仅 4–6 位数字；已设 PIN 时必须先验旧 PIN（E6 ②）。
  ipcMain.handle('lock:setPin', async (event, payload) => {
    assertTrusted(event)
    const pin = String((payload && payload.pin) || '').trim()
    if (!PIN_RE.test(pin)) return { ok: false, reason: 'invalid' }
    const cur = readLock(userDataDir())
    if (cur.pinSet) {
      const oldPin = String((payload && payload.currentPin) || '').trim()
      const chk = await checkPin(oldPin)
      if (!chk.ok) return { ok: false, reason: 'current-pin', lockedFor: chk.lockedFor || 0 }
    }
    const salt = crypto.randomBytes(16).toString('hex')
    persist(userDataDir(), {
      _salt: salt,
      _hash: await scryptPinAsync(pin, salt),
      onboarded: cur.onboarded
    })
    return { ok: true, pinSet: true }
  })

  // 清除 PIN（设置页可关掉界面锁）。必须先验当前 PIN —— 否则锁一清就白锁了。
  ipcMain.handle('lock:clearPin', async (event, payload) => {
    assertTrusted(event)
    const cur = readLock(userDataDir())
    if (cur.pinSet) {
      const oldPin = String((payload && payload.currentPin) || '').trim()
      const chk = await checkPin(oldPin)
      if (!chk.ok) return { ok: false, reason: 'current-pin', lockedFor: chk.lockedFor || 0 }
    }
    persist(userDataDir(), { onboarded: cur.onboarded })
    return { ok: true, pinSet: false }
  })

  // 校验 PIN（开锁）。未设置 PIN 时一律放行（锁没设就等于没这道门）。
  ipcMain.handle('lock:verify', async (event, payload) => {
    assertTrusted(event)
    const pin = String((payload && payload.pin) || '').trim()
    if (!PIN_RE.test(pin)) return { ok: false }
    const r = await checkPin(pin)
    return r.ok ? { ok: true } : { ok: false, lockedFor: r.lockedFor || 0 }
  })

  // 标记"首次引导已看完"（做完 Onboarding 后渲染层调一次）。
  ipcMain.handle('lock:setOnboarded', (event) => {
    assertTrusted(event)
    const cur = readLock(userDataDir())
    persist(userDataDir(), { ...cur, onboarded: true })
    return { ok: true, onboarded: true }
  })
}

module.exports = { registerLockIpc, readLock, hashPin, scryptPinAsync, safeEqual, lockFilePath, PIN_RE }
