/**
 * 档位状态（批次 0 · P-02 + 1.2 试用钩子）
 *
 * 只管三件事：现在是什么档位、是不是在试用、授权信息是什么。
 * 「某个功能在这个档位上有没有」一律去问 tierService —— 这里不再写一遍判断，
 * 否则同一条规则会有两份，而分叉时两边都"看着对"。
 *
 * ── 试用（1.2）──────────────────────────────────────────────
 * 首启默认获得 30 天标准版全功能试用。试用记录存 localStorage
 * （Electron 的 localStorage 在 userData 下，NSIS deleteAppDataOnUninstall:false
 * 时卸载重装不重置），形状：
 *   { startAt, endAt, used:true, everStartedAt, maxSeenTime, deviceId }
 * · maxSeenTime 防时间回拨：判过期用 max(now, maxSeenTime)，回拨不能续命；
 * · deviceId 防换机继承：启动时主进程现场采集设备指纹（不落盘），
 *   与试用记录里的指纹不一致 → 不继承试用（used 仍保留）；
 * · 到期回落基础版，IndexedDB 零触碰 —— 数据不分档，试用期录入的数据永久保留。
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import {
  DEFAULT_TIER, TRIAL_TIER, checkFeature, isTierId, tierName
} from './tierService'

/**
 * 只存**界面偏好级**的东西：档位与试用记录。
 * 不进备份、不进诊断包的正经内容，也**不是**授权凭据 ——
 * 真正的授权凭据（RSA 签名的激活码）由主进程负责验签，
 * 存进这里的是一个从主进程问来的结果，不是一个可以被手改的字符串。
 */
const TIER_KEY = 'edu-workbench:tier'
const TRIAL_KEY = 'edu-workbench:trial'
const TRIAL_DAYS = 30
const NO_ELECTRON_DEVICE = 'local-browser'

function readLocal(key) {
  if (typeof localStorage === 'undefined') return null
  try { return localStorage.getItem(key) } catch (_) { return null }
}
function writeLocal(key, val) {
  if (typeof localStorage === 'undefined') return
  try { localStorage.setItem(key, val) } catch (_) { /* 隐私模式写不进去：不影响当次使用 */ }
}

function readTrialInfo() {
  try {
    const raw = readLocal(TRIAL_KEY)
    if (!raw) return null
    const o = JSON.parse(raw)
    if (!o || typeof o !== 'object') return null
    return o
  } catch (_) { return null }
}

function writeTrialInfo(info) {
  writeLocal(TRIAL_KEY, JSON.stringify(info || {}))
}

export const useTierStore = defineStore('tier', () => {
  const stored = readLocal(TIER_KEY)
  /** 已购档位。没有授权时是基础版 —— 基础版是完整工具，不是"什么都用不了" */
  const tier = ref(isTierId(stored) ? stored : DEFAULT_TIER)
  /** 试用记录（对象）。null = 从未开始/已提前结束/换机不继承 */
  const trialInfo = ref(readTrialInfo())
  /** 是否已激活（1.1 验签通过） */
  const activated = ref(false)
  /** 授权信息（档位、到期时间、设备指纹…） */
  const licenseInfo = ref(null)

  /**
   * 试用中（布尔，兼容旧调用方）。三件事同时成立才算：
   * 有试用记录、没激活（激活即转正）、没到期。
   * 到期判定不在这里算 —— checkTrialNow 会在启动/焦点/定时器上算，
   * 算完把「过期」直接写进记录（trialInfo.expired=true），这里只看结果。
   */
  const trial = computed(() => {
    const t = trialInfo.value
    return !!(t && !t.expired && !activated.value)
  })

  /** 剩余天数（ceil）。过期/无记录为 0 */
  const trialDaysLeft = computed(() => {
    const t = trialInfo.value
    if (!t || !t.endAt || t.expired) return 0
    const endAt = new Date(t.endAt).getTime()
    if (Number.isNaN(endAt)) return 0
    const now = Date.now()
    if (now >= endAt) return 0
    return Math.max(1, Math.ceil((endAt - now) / 86400000))
  })

  /** 已付费（激活过授权） */
  const isPaid = computed(() => activated.value)

  /**
   * 判定用的档位：试用期按试用档走。
   * 单独一个 computed 而不是把 tier 直接改掉 —— 试用结束那一刻要能干净地
   * 落回已购档位，而"改过 tier 再改回来"是丢原始值的最常见写法。
   */
  const effectiveTier = computed(() => (trial.value ? TRIAL_TIER : tier.value))

  const tierLabel = computed(() => tierName(effectiveTier.value))

  /** 完整的判定结果（有没有 / 几级 / 降级策略 / 升级提示语） */
  function check(key) {
    return checkFeature(effectiveTier.value, key)
  }

  /** 只要一个是/否 */
  function can(key) {
    return checkFeature(effectiveTier.value, key).ok
  }

  /** 只要级别（'full' / 'basic' / 'keyword' / '3b' …） */
  function levelOf(key) {
    return checkFeature(effectiveTier.value, key).level
  }

  /**
   * 关键操作（如 NL 写改）提交前的**授权二次确认**（1.1）：
   * 先从主进程刷新一次授权状态（license.json 是权威，renderer 改不了），
   * 再按刷新后的档位判定该功能是否可用。返回完整 checkFeature 结果。
   */
  async function assertFeature(key) {
    await refreshLicense()
    return checkFeature(effectiveTier.value, key)
  }

  function setTier(id) {
    if (!isTierId(id)) return false
    tier.value = id
    writeLocal(TIER_KEY, id)
    return true
  }

  /**
   * 确保试用记录存在（1.2）。无记录 → 创建 30 天试用；
   * 有记录但设备指纹不一致（换机）→ 不继承（used 保留、trialInfo 置 expired 语义）。
   * @param {string|null} deviceId 主进程现场采集的指纹；无主进程时用占位指纹
   */
  function ensureTrial(deviceId) {
    const now = Date.now()
    const fp = deviceId || NO_ELECTRON_DEVICE
    // 内存 ref 是当前会话权威（endTrial/checkTrialNow 都只改内存+尽力落盘）；
    // localStorage 只在内存没有时才读（首启）。否则"写不进 localStorage"的
    // 环境（如测试）会在 setTrial(true) 时误判为从未试用而重新发一个。
    const t = trialInfo.value || readTrialInfo()
    if (!t) {
      trialInfo.value = {
        startAt: new Date(now).toISOString(),
        endAt: new Date(now + TRIAL_DAYS * 86400000).toISOString(),
        used: true,
        everStartedAt: new Date(now).toISOString(),
        maxSeenTime: now,
        deviceId: fp
      }
      writeTrialInfo(trialInfo.value)
      return trialInfo.value
    }
    // 占位指纹（浏览器调试先启动）允许被主进程真指纹接管：同一台机第一次识别，
    // 不算换机。真指纹之间不一致才判换机。
    if (t.deviceId && t.deviceId !== fp && t.deviceId !== NO_ELECTRON_DEVICE) {
      // 换机：不继承试用，也不重新发
      trialInfo.value = { ...t, expired: true }
      writeTrialInfo(trialInfo.value)
      return trialInfo.value
    }
    if (t.deviceId === NO_ELECTRON_DEVICE && fp !== NO_ELECTRON_DEVICE) {
      // 占位 → 真指纹接管：更新指纹，其他字段（起止时间）原样保留
      trialInfo.value = { ...t, deviceId: fp }
      writeTrialInfo(trialInfo.value)
      return trialInfo.value
    }
    trialInfo.value = t
    return t
  }

  /**
   * 试用到期/时间防护检查（1.2）。启动、前台焦点、定时器上调用。
   * 判过期用 max(now, maxSeenTime)：时间回拨不能续命；快进超 endAt+30d 直接回落。
   * @returns {{ expired: boolean, daysLeft: number, notice: string|null }}
   *   notice 给 UI 用：'expired-today'（到期当天）/ 'left-7' / 'left-3' / 'left-1' / null
   */
  function checkTrialNow() {
    const t = trialInfo.value
    if (!t || t.expired || activated.value) {
      return { expired: !!(t && t.expired), daysLeft: 0, notice: null }
    }
    const now = Date.now()
    const endAt = new Date(t.endAt).getTime()
    const maxSeen = typeof t.maxSeenTime === 'number' ? t.maxSeenTime : now
    const effectiveNow = Math.max(now, maxSeen)
    // 更新 maxSeenTime（只升不降）
    if (effectiveNow > maxSeen) {
      trialInfo.value = { ...t, maxSeenTime: effectiveNow }
      writeTrialInfo(trialInfo.value)
    }
    if (effectiveNow >= endAt) {
      // 到期回落：档位回基础版，记录标 expired（used/历史保留），数据零触碰
      trialInfo.value = { ...t, expired: true }
      writeTrialInfo(trialInfo.value)
      setTier(DEFAULT_TIER)
      return { expired: true, daysLeft: 0, notice: 'expired-today' }
    }
    const daysLeft = Math.ceil((endAt - effectiveNow) / 86400000)
    const notice = daysLeft === 7 ? 'left-7' : daysLeft === 3 ? 'left-3' : daysLeft === 1 ? 'left-1' : null
    return { expired: false, daysLeft, notice }
  }

  /**
   * 提前结束试用（设置页入口，二次确认后调用）。
   * used 历史保留（防再开），记录标 expired。
   * 只在**未激活**时回落基础版；已激活（授权档位已生效）只关试用、不动档位。
   */
  function endTrial() {
    const t = trialInfo.value
    if (!t) return false
    trialInfo.value = { ...t, expired: true }
    writeTrialInfo(trialInfo.value)
    if (!activated.value) setTier(DEFAULT_TIER)
    return true
  }

  function setTrial(on) {
    // 兼容旧调用：只允许"关"（on=false = 结束试用）；on=true 时确保记录存在
    if (on) { ensureTrial(null) } else { endTrial() }
  }

  /** 1.1 落地后由主进程的验签结果调用 */
  function setLicense(info) {
    licenseInfo.value = info || null
    activated.value = !!(info && info.ok)
    if (info && isTierId(info.tier)) setTier(info.tier)
    // 激活成功 = 转正：关闭试用（保留历史 used，剩余天数作废）
    if (info && info.ok && trialInfo.value) {
      trialInfo.value = { ...trialInfo.value, expired: true }
      writeTrialInfo(trialInfo.value)
    }
  }

  /**
   * 启动/激活后从主进程刷新授权状态（1.1）。
   * status 形如 { activated, tier, licenseInfo?, expiresAt?, reason? }。
   * 主进程是唯一权威：这里只采纳它算好的结论，不自己判断。
   */
  function applyLicenseStatus(status) {
    if (!status) return false
    if (status.activated) {
      licenseInfo.value = status.licenseInfo || null
      activated.value = true
      if (isTierId(status.tier)) setTier(status.tier)
      // 转正：关试用
      if (trialInfo.value && !trialInfo.value.expired) {
        trialInfo.value = { ...trialInfo.value, expired: true }
        writeTrialInfo(trialInfo.value)
      }
      return true
    }
    // 未激活：清掉旧授权信息（试用可能仍在，见 trial）
    activated.value = false
    licenseInfo.value = null
    if (isTierId(status.tier)) setTier(status.tier)
    return false
  }

  /**
   * 从主进程拉一次授权状态并应用（App 启动、Settings 授权区刷新用）。
   * 顺带拉设备指纹 → 确保/校验试用记录 → 做一次到期检查。
   */
  async function refreshLicense() {
    const api = window.electronAPI?.license
    if (!api || !api.status) {
      // 无主进程（浏览器调试）：给占位指纹，试用照常工作
      ensureTrial(NO_ELECTRON_DEVICE)
      return checkTrialNow()
    }
    try {
      let deviceId = null
      if (api.device) {
        try {
          const d = await api.device()
          if (d && d.ok) deviceId = d.fingerprint
        } catch (_) { /* 指纹失败不影响授权主流程 */ }
      }
      ensureTrial(deviceId)
      const status = await api.status()
      applyLicenseStatus(status)
      return checkTrialNow()
    } catch (e) {
      return { ok: false, reason: (e && e.message) || String(e) }
    }
  }

  /** 提交激活码（主进程验签落盘），成功后刷新本 store 状态（转正） */
  async function activate(code) {
    const api = window.electronAPI?.license
    if (!api || !api.activate) return { ok: false, reason: 'no-electron' }
    try {
      const r = await api.activate(code)
      if (r && r.ok) applyLicenseStatus(r)
      return r
    } catch (e) {
      return { ok: false, reason: (e && e.message) || String(e) }
    }
  }

  // 首启：无试用记录 → 立即发 30 天试用（占位指纹）。
  // 真正的设备指纹会在 refreshLicense（App 启动）时接管，不重复发。
  if (!readTrialInfo()) ensureTrial(null)

  return {
    tier, trial, trialInfo, trialDaysLeft, isPaid, activated, licenseInfo,
    effectiveTier, tierLabel,
    check, can, levelOf, setTier, setTrial, setLicense,
    applyLicenseStatus, refreshLicense, activate, assertFeature,
    ensureTrial, checkTrialNow, endTrial
  }
})
