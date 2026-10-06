/**
 * 档位状态（批次 0 · P-02）
 *
 * 只管三件事：现在是什么档位、是不是在试用、授权信息是什么。
 * 「某个功能在这个档位上有没有」一律去问 tierService —— 这里不再写一遍判断，
 * 否则同一条规则会有两份，而分叉时两边都"看着对"。
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import {
  DEFAULT_TIER, TRIAL_TIER, checkFeature, isTierId, tierName
} from './tierService'

/**
 * 只存**界面偏好级**的东西：档位与试用开关。
 * 不进备份、不进诊断包的正经内容，也**不是**授权凭据 ——
 * 真正的授权凭据（RSA 签名的激活码）由长期线 B1 的主进程负责验签，
 * 存进这里的是一个从主进程问来的结果，不是一个可以被手改的字符串。
 */
const TIER_KEY = 'edu-workbench:tier'
const TRIAL_KEY = 'edu-workbench:trial'

function readLocal(key) {
  if (typeof localStorage === 'undefined') return null
  try { return localStorage.getItem(key) } catch (_) { return null }
}
function writeLocal(key, val) {
  if (typeof localStorage === 'undefined') return
  try { localStorage.setItem(key, val) } catch (_) { /* 隐私模式写不进去：不影响当次使用 */ }
}

export const useTierStore = defineStore('tier', () => {
  const stored = readLocal(TIER_KEY)
  /** 已购档位。没有授权时是基础版 —— 基础版是完整工具，不是"什么都用不了" */
  const tier = ref(isTierId(stored) ? stored : DEFAULT_TIER)
  /**
   * 试用中。默认**开**：批次 0 不许改变任何功能行为，而现在是全功能跑着的
   * （见 tierService 的 TRIAL_TIER）。B3 接上真实的 30 天计时后，
   * 这一项会由主进程按 deviceId 与首次启动时间算出来，界面不再自己写。
   */
  const trial = ref(readLocal(TRIAL_KEY) !== '0')
  /** 是否已激活（B1 验签通过）。这一版恒 false —— 没有授权体系就没有"已激活" */
  const activated = ref(false)
  /** 授权信息（档位、到期时间、设备指纹…）。B1 之前恒 null */
  const licenseInfo = ref(null)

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

  function setTrial(on) {
    trial.value = !!on
    writeLocal(TRIAL_KEY, on ? '1' : '0')
  }

  /** B1 落地后由主进程的验签结果调用 */
  function setLicense(info) {
    licenseInfo.value = info || null
    activated.value = !!(info && info.ok)
    if (info && isTierId(info.tier)) setTier(info.tier)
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
      return true
    }
    // 未激活：清掉旧授权信息，回到基础版（试用可能仍在，见 trial）
    activated.value = false
    licenseInfo.value = null
    if (isTierId(status.tier)) setTier(status.tier)
    return false
  }

  /** 从主进程拉一次授权状态并应用（App 启动、Settings 授权区刷新用） */
  async function refreshLicense() {
    const api = window.electronAPI?.license
    if (!api || !api.status) return { ok: false, reason: 'no-electron' }
    try {
      const status = await api.status()
      applyLicenseStatus(status)
      return status
    } catch (e) {
      return { ok: false, reason: (e && e.message) || String(e) }
    }
  }

  /** 提交激活码（主进程验签落盘），成功后刷新本 store 状态 */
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

  return {
    tier, trial, activated, licenseInfo,
    effectiveTier, tierLabel,
    check, can, levelOf, setTier, setTrial, setLicense,
    applyLicenseStatus, refreshLicense, activate, assertFeature
  }
})
