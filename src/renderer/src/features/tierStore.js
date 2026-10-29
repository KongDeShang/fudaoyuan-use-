/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 档位状态（批次 0 · P-02 + 1.2 试用钩子）
 *
 * 只管三件事：现在是什么档位、是不是在试用、授权信息是什么。
 * 「某个功能在这个档位上有没有」一律去问 tierService —— 这里不再写一遍判断，
 * 否则同一条规则会有两份，而分叉时两边都"看着对"。
 *
 * ── 试用（1.2）──────────────────────────────────────────────
 * 首启默认获得 30 天**标准版**全功能试用（含完整 AI、4B/8B 模型 ——
 * 试用期的任务是让用户体验到"真正可用"的那一档，理由见 tierService.TRIAL_TIER）。
 * 试用记录存 localStorage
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
import { daysUntil } from '../utils/dates'
import { useAppStore } from '../stores/appStore'
import { tickDependency } from '../utils/nowTick'
import { isPermanentLicenseDate } from '../utils/licenseNotice'
import {
  DEFAULT_TIER, TRIAL_TIER, checkFeature, isTierId, normalizeTierId, tierName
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

/** @param {any} key */
function readLocal(key) {
  if (typeof localStorage === 'undefined') return null
  try { return localStorage.getItem(key) } catch (_) { return null }
}
/** @param {any} key @param {any} val */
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

/** @param {any} info */
function writeTrialInfo(info) {
  writeLocal(TRIAL_KEY, JSON.stringify(info || {}))
}

export const useTierStore = defineStore('tier', () => {
  const stored = normalizeTierId(readLocal(TIER_KEY))
  /** 已购档位。没有授权时是基础版 —— 基础版是完整工具，不是"什么都用不了" */
  const tier = ref(isTierId(stored) ? stored : DEFAULT_TIER)
  /** 试用记录（对象）。null = 从未开始/已提前结束/换机不继承 */
  const trialInfo = ref(readTrialInfo())
  /** 是否已激活（1.1 验签通过） */
  const activated = ref(false)
  /** 授权信息（档位、到期时间、设备指纹…） */
  const licenseInfo = /** @type {any} */ (ref(null))
  /** 未激活时的原因（降级提示）：过期 / 被吊销 / 绑定其他设备… 供界面如实展示 */
  const licenseNotice = /** @type {any} */ (ref(null))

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

  /** 已购授权的自然日剩余天数（含到期当天）；永久授权返回 null。 */
  const licenseDaysLeft = computed(() => {
    tickDependency()
    if (!activated.value) return null
    const exp = String(licenseInfo.value?.exp || '').slice(0, 10)
    if (!exp || isPermanentLicenseDate(exp)) return null
    return daysUntil(exp)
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
  /** @param {any} key */
  function check(key) {
    return checkFeature(effectiveTier.value, key)
  }

  /** 只要一个是/否 */
  /** @param {any} key */
  function can(key) {
    return checkFeature(effectiveTier.value, key).ok
  }

  /** 只要级别（'full' / 'basic' / 'keyword' / '4b' …） */
  /** @param {any} key */
  function levelOf(key) {
    return checkFeature(effectiveTier.value, key).level
  }

  /**
   * 关键操作（如 NL 写改）提交前的**授权二次确认**（1.1）：
   * 先从主进程刷新一次授权状态（license.json 是权威，renderer 改不了），
   * 再按刷新后的档位判定该功能是否可用。返回完整 checkFeature 结果。
   */
  async function assertFeature(/** @type {any} */ key) {
    await refreshLicense()
    return checkFeature(effectiveTier.value, key)
  }

  /** @param {any} id */
  function setTier(id) {
    const next = normalizeTierId(id)
    if (!isTierId(next)) return false
    tier.value = next
    writeLocal(TIER_KEY, next)
    return true
  }

  /**
   * 确保试用记录存在（1.2）。无记录 → 创建 30 天试用；
   * 有记录但设备判为换了机器 → 不继承（used 保留、trialInfo 置 expired 语义）。
   *
   * @param {string|null} deviceId 主进程现场采集的指纹；无主进程时用占位指纹
   * @param {object|null} [deviceParts] 本次采集的分量摘要（{mac?,cpu?,host?}）
   * @param {{same?:boolean, matched?:string[], changed?:string[], text?:string}|null} [match]
 *   主进程给的判定结论：same 是否同一台；matched/changed 是命中的与漂移的分量；
 *   text 是给用户看的一句话。形状原来只写在说明里，于是 `match.same` 取不到。
   *   判定不在渲染层重算：判据只在 deviceId.js 一份（见那里 sameDevice 的注释）。
   */
  function ensureTrial(deviceId, deviceParts, match) {
    const now = Date.now()
    const fp = deviceId || NO_ELECTRON_DEVICE
    const parts = deviceParts && typeof deviceParts === 'object' ? deviceParts : null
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
        deviceId: fp,
        deviceParts: parts || undefined
      }
      writeTrialInfo(trialInfo.value)
      return trialInfo.value
    }
    // 占位指纹（浏览器调试先启动）允许被主进程真指纹接管：同一台机第一次识别，
    // 不算换机。真指纹之间不一致才判换机。
    if (t.deviceId === NO_ELECTRON_DEVICE && fp !== NO_ELECTRON_DEVICE) {
      // 占位 → 真指纹接管：更新指纹，其他字段（起止时间）原样保留
      trialInfo.value = { ...t, deviceId: fp, deviceParts: parts || t.deviceParts }
      writeTrialInfo(trialInfo.value)
      return trialInfo.value
    }
    // 换机判定。优先用主进程给的分量容错结论（插拔网卡/改机器名不算换机）；
    // 没有分量摘要可比（老记录，本版之前只存整串指纹）时才退回整串严格比对 ——
    // 那一路没有容错余地，属于历史遗留，下次写入就会补上分量摘要。
    const anchorParts = t.deviceParts && typeof t.deviceParts === 'object' ? t.deviceParts : null
    if (fp === NO_ELECTRON_DEVICE) {
      // 浏览器调试模式：没有可比的真指纹，原样沿用
      trialInfo.value = t
      return t
    }
    const expireAsChanged = (/** @type {any} */ text) => {
      trialInfo.value = {
        ...t,
        expired: true,
        expiredReason: 'device-changed',
        // 可解释文案：以前只标 expired、界面上一句解释都没有，
        // 用户看到的是"试用突然没了"，连是不是自己换了机器都判断不了
        expiredNotice: text || '这与试用开始时不是同一台设备'
      }
      writeTrialInfo(trialInfo.value)
      return trialInfo.value
    }
    if (anchorParts && parts) {
      // 两侧都有分量摘要：以主进程的容错结论为准
      if (!match) {
        // 没拿到结论（主进程没回 match）→ 不判换机。宁可少拦一次，
        // 也不要用一次没跑过的比较去掐掉真用户的试用。
        trialInfo.value = t
        return t
      }
      if (!match.same) return expireAsChanged(match.text)
      // 同一台但信号漂了（换了网卡/改了机器名）：**锚点不动**，只记下漂移。
      // 锚点跟着漂，漂几次就能漂到另一台机器上去。
      const drift = match.changed || []
      const prev = (t.deviceDrift || []).join(',')
      if (drift.join(',') !== prev) {
        trialInfo.value = { ...t, deviceDrift: drift }
        writeTrialInfo(trialInfo.value)
        return trialInfo.value
      }
      trialInfo.value = t
      return t
    }
    if (t.deviceId && t.deviceId !== fp) {
      // 没有分量摘要可比（本版之前的老记录只存整串指纹）→ 退回整串严格比对，
      // 这一路没有容错余地；下次写入会把分量摘要补上
      return expireAsChanged('这与试用开始时不是同一台设备')
    }
    if (parts && !anchorParts) {
      // 整串对得上：补上分量摘要（老记录升级路径），下次判定就有容错余地了
      trialInfo.value = { ...t, deviceParts: parts }
      writeTrialInfo(trialInfo.value)
      return trialInfo.value
    }
    trialInfo.value = t
    return t
  }

  /**
   * 试用到期/时间防护检查（1.2）。启动、前台焦点、定时器上调用。
   * 判过期用 max(now, maxSeenTime)：时间回拨不能续命；快进超 endAt+30d 直接回落。
   * @returns {{ expired: boolean, daysLeft: number, notice: string|null, noticeText?: string }}
 *   noticeText 是「换机」那条路的可解释文案（实现在返回、类型原先漏了）。
   *   notice 给 UI 用：'expired-today'（到期当天）/ 'left-7' / 'left-3' / 'left-1' / null
   */
  function checkTrialNow() {
    const t = trialInfo.value
    if (!t || t.expired || activated.value) {
      // 换机导致的作废要**说清楚**：不然界面只会告诉你"已回落基础版"，
      // 用户无从判断是自己换了机器、还是软件出问题了
      if (t && t.expired && t.expiredReason === 'device-changed' && !activated.value) {
        return {
          expired: true,
          daysLeft: 0,
          notice: 'device-changed',
          noticeText: t.expiredNotice || '这与试用开始时不是同一台设备'
        }
      }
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

  /** @param {any} on */
  function setTrial(on) {
    // 兼容旧调用：只允许"关"（on=false = 结束试用）；on=true 时确保记录存在
    if (on) { ensureTrial(null) } else { endTrial() }
  }

  /** 1.1 落地后由主进程的验签结果调用 */
  /** @param {any} info */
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
  /** @param {any} status */
  function applyLicenseStatus(status) {
    if (!status) return false
    if (status.activated) {
      licenseInfo.value = status.licenseInfo || null
      licenseNotice.value = null
      activated.value = true
      if (isTierId(status.tier)) setTier(status.tier)
      // 转正：关试用
      if (trialInfo.value && !trialInfo.value.expired) {
        trialInfo.value = { ...trialInfo.value, expired: true }
        writeTrialInfo(trialInfo.value)
      }
      return true
    }
    // 未激活：清掉旧授权信息（试用可能仍在，见 trial），并保留"为什么没激活"给界面
    activated.value = false
    licenseInfo.value = null
    licenseNotice.value = status.reason || null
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
      let deviceParts = null
      let match = null
      if (api.device) {
        try {
          // 把记录里存的锚点摘要带过去：主进程顺手把"是不是同一台"判了
          const anchor = trialInfo.value && trialInfo.value.deviceParts
          const d = await api.device(anchor || undefined)
          if (d && d.ok) {
            deviceId = d.fingerprint
            deviceParts = d.parts || null
            match = d.match || null
          } else if (typeof d === 'string' && d) {
            // 兼容只回裸指纹的旧主进程
            deviceId = d
          }
        } catch (_) { /* 指纹失败不影响授权主流程 */ }
      }
      ensureTrial(deviceId, deviceParts, match)
      if (api.syncTrial && trialInfo.value) {
        try {
          await api.syncTrial({
            startAt: trialInfo.value.startAt,
            endAt: trialInfo.value.endAt,
            maxSeenTime: trialInfo.value.maxSeenTime,
            deviceId: trialInfo.value.deviceId
          })
        } catch (_) { /* 同步失败不阻塞授权主流程；主进程下次刷新会重新校验 */ }
      }
      const status = await api.status()
      applyLicenseStatus(status)
      return checkTrialNow()
    } catch (e) {
      return { ok: false, reason: (e && e.message) || String(e) }
    }
  }

  /** 提交激活码（主进程验签落盘），成功后刷新本 store 状态（转正） */
  async function activate(/** @type {any} */ code) {
    const api = window.electronAPI?.license
    if (!api || !api.activate) return { ok: false, reason: 'no-electron' }
    try {
      const r = await api.activate(code)
      if (r && r.ok) {
        applyLicenseStatus(r)
        // 商业化最小闭环：激活结果进操作日志（只记档位与授权编号，不记激活码原文）。
        try {
          const store = useAppStore()
          if (typeof store.addLog === 'function') {
            store.addLog({
              module: '授权',
              action: '激活',
              target: `${String((/** @type {any} */ (r)).tier || 'standard')} · ${String((/** @type {any} */ (r)).licenseInfo?.lic || '')}`,
              undoDelete: null
            })
          }
        } catch (_) { /* 日志失败不影响激活结果 */ }
      }
      return r
    } catch (e) {
      return { ok: false, reason: (e && e.message) || String(e) }
    }
  }

  // 首启：无试用记录 → 立即发 30 天试用（占位指纹）。
  // 真正的设备指纹会在 refreshLicense（App 启动）时接管，不重复发。
  if (!readTrialInfo()) ensureTrial(null)

  return {
    tier, trial, trialInfo, trialDaysLeft, licenseDaysLeft, isPaid, activated, licenseInfo, licenseNotice,
    effectiveTier, tierLabel,
    check, can, levelOf, setTier, setTrial, setLicense,
    applyLicenseStatus, refreshLicense, activate, assertFeature,
    ensureTrial, checkTrialNow, endTrial
  }
})
