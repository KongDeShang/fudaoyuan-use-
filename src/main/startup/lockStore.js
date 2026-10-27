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

/**
 * 找回码字母表与长度。
 *
 * 去掉 `0 O 1 I L` 这几个"抄下来会认错"的字符 —— 找回码是**要用户拿笔抄在纸上**的，
 * 认错一个字符等于这道找回机制不存在。31 个字符 × 8 位 ≈ 40 bit，足够挡住瞎猜。
 */
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const RECOVERY_LEN = 8

/**
 * 「重置界面锁」的确认口令（`lock:resetLock` 必须原样带上它）。
 *
 * 它不是密钥、也不假装是：重置这条路的定义就是"用户已经没有任何凭据了"。
 * 它挡的是**误触** —— 递归地把"清掉界面锁"这件事变成显式动作，
 * 免得某次界面重构顺手把这颗按钮接到了什么别的地方。
 * 值域写死在这里，界面从 `lock:get` 拿不到它，也不需要拿到。
 */
const RESET_CONFIRM = 'RESET-LOCK'

/**
 * 自动上锁策略（J2）——「启动 / 休眠 / 离开」三件事的开关，随 lock.json 一起落盘。
 *
 * 为什么策略在主进程而不是渲染层的 settings：上锁的**触发源**在主进程
 * （powerMonitor 的 suspend/resume 与系统空闲轮询，见 startup/lockTriggers.js），
 * 冷启动判定也要在渲染层挂载前就有答案（StartupGate 读 lock:get）。
 * 存两份迟早漂移 —— 这里就是唯一真源，设置页只是它的编辑界面。
 */
const DEFAULT_LOCK_POLICY = { startupLock: true, lockOnResume: true, idleMinutes: 10 }
const IDLE_MINUTE_CHOICES = [0, 5, 10, 15, 30]

/** 归一化策略：布尔缺省为 true（默认开启），idleMinutes 只接受 0/5/10/15/30
 * @param {any} p
 */
function normalizePolicy(p) {
  const idle = Number(p && p.idleMinutes)
  return {
    startupLock: !(p && p.startupLock === false),
    lockOnResume: !(p && p.lockOnResume === false),
    idleMinutes: IDLE_MINUTE_CHOICES.includes(idle) ? idle : DEFAULT_LOCK_POLICY.idleMinutes
  }
}

/** 生成一个找回码（用 randomInt 而不是 % 取模：后者有偏，虽然量级无关紧要） */
function newRecoveryCode() {
  let out = ''
  for (let i = 0; i < RECOVERY_LEN; i += 1) {
    out += RECOVERY_ALPHABET[crypto.randomInt(0, RECOVERY_ALPHABET.length)]
  }
  return out
}

/** 归一化用户抄回来的找回码：大小写、空格、连字符都不该成为"抄对了却说错"的理由
 * @param {any} text
 */
function normalizeRecovery(text) {
  return String(text == null ? '' : text).toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** 连续失败多少次后开始退避；退避时长 30s 起步翻倍，封顶 15 分钟（进程内存态） */
const MAX_FREE_FAILS = 5
const BACKOFF_BASE_MS = 30 * 1000
const BACKOFF_CAP_MS = 15 * 60 * 1000

/** @param {any} userDataDir */
function lockFilePath(userDataDir) {
  return path.join(userDataDir, 'lock.json')
}

/**
 * 读当前锁状态。
 * @returns {{ pinSet:boolean, onboarded:boolean, hasRecovery:boolean,
 *            policy:{startupLock:boolean, lockOnResume:boolean, idleMinutes:number},
 *            _salt?:string, _hash?:string, _recoverySalt?:string, _recoveryHash?:string }}
 *         私有字段（下划线开头）只供本模块内部用，**不要在 IPC 里外泄**：
 *           · _salt/_hash 是 PIN 的加盐哈希；
 *           · _recoverySalt/_recoveryHash 是**找回码**的加盐哈希。
 *         找回码本身（明文）只在生成那一刻返回一次，之后文件里只有它的哈希。
 * @param {any} userDataDir
 */
function readLock(userDataDir) {
  try {
    const raw = fs.readFileSync(lockFilePath(userDataDir), 'utf-8')
    const obj = JSON.parse(raw)
    const salt = obj && typeof obj.salt === 'string' ? obj.salt : null
    const hash = obj && typeof obj.hash === 'string' ? obj.hash : null
    const rSalt = obj && typeof obj.recoverySalt === 'string' ? obj.recoverySalt : null
    const rHash = obj && typeof obj.recoveryHash === 'string' ? obj.recoveryHash : null
    return {
      pinSet: !!(salt && hash),
      onboarded: !!(obj && obj.onboarded),
      hasRecovery: !!(rSalt && rHash),
      policy: normalizePolicy(obj && obj.lockPolicy),
      _salt: salt,
      _hash: hash,
      _recoverySalt: rSalt,
      _recoveryHash: rHash
    }
  } catch (_) {
    // 文件不存在 / 半截 / 格式坏 → 一律当"未设置 PIN、未完成引导"。
    //
    // ⚠️ 这是一处**刻意的**fail-open（评审时确认过，不要"顺手"改成 fail-closed）：
    // 主进程分不清"这是第一次启动"和"文件被写坏了"，改成拒绝放行会把
    // 一次磁盘故障连同用户一起挡在门外 —— 而这道锁的全部意义只是"挡住顺手点开
    // 这台电脑的人"，不值得为此让数据不可达。真忘记 PIN 也有出路（找回码 / 重置锁）。
    return { pinSet: false, onboarded: false, hasRecovery: false, policy: { ...DEFAULT_LOCK_POLICY } }
  }
}

/**
 * @param {any} userDataDir
 * @param {any} state
 */
function persist(userDataDir, state) {
  writeJsonAtomic(lockFilePath(userDataDir), {
    salt: state._salt || null,
    hash: state._hash || null,
    // 找回码与 PIN 一起落盘、一起轮换：不给它留"上一层留下的旧码还能用"的口子
    recoverySalt: state._recoverySalt || null,
    recoveryHash: state._recoveryHash || null,
    onboarded: !!state.onboarded,
    // 自动上锁策略（J2）：与是否设了 PIN 无关地保留 —— 关锁再开锁不该丢偏好
    lockPolicy: normalizePolicy(state.policy)
  })
}

/**
 * @param {any} pin
 * @param {any} salt
 */
function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32).toString('hex')
}

/** 异步 scrypt：不占主进程主线程（E6 ④）。错误交给调用方（视为校验失败）。
 * @param {any} pin
 * @param {any} salt
 */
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
 * @param {any} a
 * @param {any} b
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

  /** @param {any} now */
  function lockedForSeconds(now) {
    return Math.max(0, Math.ceil((lockedUntil - now) / 1000))
  }

  /** 失败一次：攒满 MAX_FREE_FAILS 后开始指数退避（30s、60s、120s…封顶 15 分钟） */
  /** @param {any} now */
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
   * @param {any} pin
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
  ipcMain.handle('lock:get', (/** @type {any} */ event) => {
    assertTrusted(event)
    const s = readLock(userDataDir())
    // hasRecovery 让界面知道"该不该给用户指恢复码这条路"：老版本设的锁没有它
    // policy（J2）：自动上锁策略 —— 启动判定与锁屏设置卡都读它
    return { pinSet: s.pinSet, onboarded: s.onboarded, hasRecovery: s.hasRecovery, policy: s.policy }
  })

  /**
   * 设置 / 更换 PIN。仅 4–6 位数字；已设 PIN 时必须先验旧 PIN（E6 ②）。
   *
   * 每次设置都**同时签发一张新的找回码**并把明文**只在这一刻**返回给界面：
   * 落盘的只有它的加盐哈希。这是"忘记 PIN 怎么办"的正面回答 ——
   * 在这之前，忘了 PIN 的用户除了删 lock.json 没有任何出路。
   * 换 PIN 会一并轮换找回码（旧码随之失效）：不给"上一层留下的旧码还能开门"的口子。
   *
   * @returns {{ok:boolean, pinSet?:boolean, reason?:string, lockedFor?:number, recoveryCode?:string}}
   */
  ipcMain.handle('lock:setPin', async (/** @type {any} */ event, /** @type {any} */ payload) => {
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
    const rSalt = crypto.randomBytes(16).toString('hex')
    const recoveryCode = newRecoveryCode()
    persist(userDataDir(), {
      _salt: salt,
      _hash: await scryptPinAsync(pin, salt),
      _recoverySalt: rSalt,
      _recoveryHash: await scryptPinAsync(recoveryCode, rSalt),
      onboarded: cur.onboarded,
      policy: cur.policy
    })
    return { ok: true, pinSet: true, recoveryCode }
  })

  // 清除 PIN（设置页可关掉界面锁）。必须先验当前 PIN —— 否则锁一清就白锁了。
  ipcMain.handle('lock:clearPin', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const cur = readLock(userDataDir())
    if (cur.pinSet) {
      const oldPin = String((payload && payload.currentPin) || '').trim()
      const chk = await checkPin(oldPin)
      if (!chk.ok) return { ok: false, reason: 'current-pin', lockedFor: chk.lockedFor || 0 }
    }
    // 连同找回码一起作废：没有 PIN 了，留着一张能"清锁"的码是多余的把柄
    persist(userDataDir(), { onboarded: cur.onboarded, policy: cur.policy })
    return { ok: true, pinSet: false }
  })

  // 校验 PIN（开锁）。未设置 PIN 时一律放行（锁没设就等于没这道门）。
  ipcMain.handle('lock:verify', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const pin = String((payload && payload.pin) || '').trim()
    if (!PIN_RE.test(pin)) return { ok: false }
    const r = await checkPin(pin)
    // lockedFor 一定要带回去：界面要靠它显示"还要等多少秒"。
    // 原先渲染层把这个字段整个丢掉、一律说"PIN 不正确"，于是在退避期里
    // **正确的 PIN 也被说成是错的** —— 用户会以为是自己记错了密码。
    return r.ok ? { ok: true } : { ok: false, lockedFor: r.lockedFor || 0 }
  })

  /**
   * 用**找回码**清掉 PIN（忘记 PIN 的正式出路，不需要旧 PIN）。
   *
   * 为什么不验旧 PIN：这条路的定义就是"旧 PIN 已经不记得了"。
   * 安全上它不弱于 PIN 本身 —— 找回码同样只在设置那一刻显示一次、同样只存哈希，
   * 而且和 PIN 共用同一套失败退避（见 checkPin 里的 lockedUntil），
   * 所以暴力枚举找回码会被同一道闸门挡住。
   *
   * @returns {{ok:boolean, pinSet?:boolean, reason?:string, lockedFor?:number}}
   */
  ipcMain.handle('lock:verifyRecovery', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const cur = readLock(userDataDir())
    if (!cur.pinSet) return { ok: true, pinSet: false, reason: 'no-pin' }
    if (!cur.hasRecovery) return { ok: false, reason: 'no-recovery' }

    const now = Date.now()
    const remain = lockedForSeconds(now)
    if (remain > 0) return { ok: false, reason: 'locked', lockedFor: remain }

    const code = normalizeRecovery(payload && payload.code)
    if (!code) return { ok: false, reason: 'invalid' }
    let h
    try {
      h = await scryptPinAsync(code, cur._recoverySalt)
    } catch (_) {
      noteFail(now)
      return { ok: false, reason: 'failed', lockedFor: lockedForSeconds(now) }
    }
    if (!h || !safeEqual(h, cur._recoveryHash)) {
      noteFail(now)
      return { ok: false, reason: 'wrong', lockedFor: lockedForSeconds(now) }
    }
    failCount = 0
    lockedUntil = 0
    // 清 PIN 与找回码（一次性），保留 onboarded：用户只是清了锁，不是重来一遍引导
    persist(userDataDir(), { onboarded: cur.onboarded, policy: cur.policy })
    return { ok: true, pinSet: false }
  })

  /**
   * 重置界面锁（既不记得 PIN、也没留下找回码时的**最后一条出路**）。
   *
   * ⚠️ **这条路故意不校验任何凭据** —— 它解决的是"用户被自己锁在门外、
   * 而数据本来就没被加密"这个具体问题：界面锁的定位是"挡住顺手点开这台电脑的人"
   * （见文件头），不是文件加密；数据库文件任何 SQLite 工具都能直接打开。
   * 所以给一把"坐到键盘前就能按"的重置按钮，**不降低真实的安全边界**，
   * 却把"忘了密码 = 永久打不开"这个最坏结果拿掉了。
   *
   * 仍然要一道确认闸（`confirm` 必须等于 RESET_CONFIRM）：防的是**误触**
   * （这一下会把门整个摘掉），不是防攻击者 —— 攻击者本来就能删 lock.json。
   * 界面上必须把这段话说给用户听（见 LockScreen 的忘记 PIN 面板），
   * 而不是默默留一个后门。
   *
   * @returns {{ok:boolean, pinSet?:boolean, reason?:string}}
   */
  ipcMain.handle('lock:resetLock', async (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const confirm = String((payload && payload.confirm) || '')
    if (confirm !== RESET_CONFIRM) return { ok: false, reason: 'need-confirm' }
    const cur = readLock(userDataDir())
    persist(userDataDir(), { onboarded: cur.onboarded, policy: cur.policy })
    failCount = 0
    lockedUntil = 0
    return { ok: true, pinSet: false }
  })

  // 标记"首次引导已看完"（做完 Onboarding 后渲染层调一次）。
  ipcMain.handle('lock:setOnboarded', (/** @type {any} */ event) => {
    assertTrusted(event)
    const cur = readLock(userDataDir())
    persist(userDataDir(), { ...cur, onboarded: true })
    return { ok: true, onboarded: true }
  })

  /**
   * 保存自动上锁策略（J2）。设置页改的是这里；触发判定在主进程
   * startup/lockTriggers.js，每次判定时现读 lock.json，因此改完立即生效。
   */
  ipcMain.handle('lock:setPolicy', (/** @type {any} */ event, /** @type {any} */ payload) => {
    assertTrusted(event)
    const cur = readLock(userDataDir())
    const policy = normalizePolicy(payload)
    persist(userDataDir(), { ...cur, policy })
    return { ok: true, policy }
  })
}

module.exports = {
  registerLockIpc,
  readLock,
  hashPin,
  scryptPinAsync,
  safeEqual,
  lockFilePath,
  newRecoveryCode,
  normalizeRecovery,
  PIN_RE,
  RESET_CONFIRM,
  RECOVERY_LEN,
  DEFAULT_LOCK_POLICY,
  IDLE_MINUTE_CHOICES,
  normalizePolicy
}
