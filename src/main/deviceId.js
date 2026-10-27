/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 辅导员工作平台 - 设备指纹（1.1 / 1.2 复用）
 *
 * 指纹 = SHA-256(MAC 集合(排序) + CPU 型号 + 主机名)，取"这台机器"的稳定集合：
 *   · 网卡 MAC 取全部非内网、非虚拟网卡的物理地址，排序后参与 ——
 *     拔插网线/切 Wi-Fi 不会变，换网卡会变（可接受，见下）；
 *   · CPU 型号与主机名兜底（虚拟机/无网卡环境仍有区分度）。
 *
 * 用途：1.2 试用防刷（换机不继承试用）、授权设备绑定。
 * 不是安全边界 —— 指纹只做"设备是否同一台"的判定，可被逆向伪造；
 * 真正的授权边界是激活码验签（license.js）。
 *
 * 除整串指纹外另给一份**分量摘要**（deviceParts）与容错判定（sameDevice）：
 * 整串指纹只能回答"变没变"，而插拔网卡/改机器名这类"变了但没换机"的情况
 * 必须按同一台处理，见 sameDevice 的注释。
 */

const os = require('os')
const crypto = require('crypto')

/** 收集稳定硬件信息（可被 node 直接测） */
function collectDeviceSignals() {
  const ifaces = os.networkInterfaces() || {}
  const macs = []
  for (const name of Object.keys(ifaces)) {
    for (const it of ifaces[name] || []) {
      const mac = String(it.mac || '').trim()
      if (!mac || mac === '00:00:00:00:00:00') continue
      // 跳过虚拟网卡：VMware/VirtualBox/Hyper-V 常见前缀
      if (/^(00:0c:29|00:50:56|00:15:5d|02:42|ac:de:48|08:00:27)/i.test(mac)) continue
      macs.push(mac.toLowerCase())
    }
  }
  macs.sort()
  const cpus = os.cpus()
  const cpuModel = cpus && cpus[0] ? cpus[0].model : ''
  return {
    macs,
    cpuModel: String(cpuModel).trim(),
    hostname: String(os.hostname()).trim()
  }
}

/** deps 直接是信号对象 { macs, cpuModel, hostname }（测试注入）；没给 macs 就现场采集。 */
/** @param {any} deps */
function signalsOf(deps) {
  return (deps && deps.macs) ? deps : collectDeviceSignals()
}

/**
 * 计算设备指纹（64 位 hex）。
 * @param {object} [deps] 测试可注入 { macs, cpuModel, hostname }
 */
function deviceFingerprint(deps = {}) {
  const s = signalsOf(deps)
  const macs = (s.macs || []).join(',')
  const src = `mac:${macs}|cpu:${s.cpuModel || ''}|host:${s.hostname || ''}`
  return crypto.createHash('sha256').update(src, 'utf8').digest('hex')
}

const sha = (/** @type {any} */ s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex')

/**
 * 分量摘要：{ mac?, cpu?, host? }（空分量不出现）。
 *
 * 为什么要另存一份分量的摘要：整串指纹是三者**拼在一起**再哈希的，
 * 任何一个分量变一点，整串就完全不同 —— 它只能回答"变没变"，回答不了
 * "变了多少"。而"是不是同一台机器"恰恰要看变了多少。
 * 存摘要不存原值：MAC/主机名是设备标识信息，落到 localStorage 里没必要。
 */
function deviceParts(deps = {}) {
  const s = signalsOf(deps)
  const out = {}
  const macs = s.macs || []
  // 网卡集合为空时**不放** mac 分量：空集合的摘要对谁都是同一个常量，
  // 留着会让"两台都没有网卡的机器"凭空多出一个命中项。
  if (macs.length) out.mac = sha(macs.join(','))
  if (s.cpuModel) out.cpu = sha(s.cpuModel)
  if (s.hostname) out.host = sha(s.hostname)
  return out
}

/** 一次采集同时给出整串指纹与分量摘要（主进程 IPC 用） */
function deviceIdentity(deps = {}) {
  const s = signalsOf(deps)
  return { fingerprint: deviceFingerprint(s), parts: deviceParts(s) }
}

/**
 * 「是不是同一台机器」的容错判定。
 *
 * 旧实现只比整串指纹，且零容错 —— 于是下面这些**都不是换机**的情况会被判成换机：
 *   · 插拔一块 USB/雷电网卡、开个虚拟机多出一张虚拟网卡 → MAC 集合变了
 *   · 公司改了名、机器重命名 → 主机名变了
 * 判成换机的后果是静默掐掉剩余试用天数，且**不给任何提示**，
 * 用户看到的是"试用突然没了"，连为什么都不知道。
 *
 * 现在的判定（两侧都按分量摘要比）：
 *   · cpu + 主机名 都命中                  → 同一台（网卡怎么变都认）
 *   · 网卡 + （cpu 或 主机名）命中          → 同一台（改了机器名也认）
 *   · 其余                                  → 判换机
 * 任一侧没有分量摘要（老记录、采集失败、浏览器模式）→ 无从判定，按同一台处理。
 *
 * 宽松是**有意**的：这里不是安全边界（见文件头），指纹在 localStorage 里，
 * 想绕的人直接改记录就是了；真正的边界是激活码验签。把真用户误判成换机，
 * 比让极少数人多用几天试用严重得多。判定结果连同"哪几项对不上"一起返回，
 * 便于上层给出可解释的提示而不是一句"已过期"。
 *
 * @returns {{same:boolean, matched:string[], changed:string[], text:string}}
 */
/** @param {any} anchorParts @param {any} currentParts */
function sameDevice(anchorParts, currentParts) {
  const a = anchorParts || {}
  const c = currentParts || {}
  const keys = ['mac', 'cpu', 'host']
  /** @type {Record<string, string>} */
  const label = { mac: '网卡', cpu: 'CPU', host: '主机名' }
  const known = keys.filter(k => a[k] && c[k])
  const matched = known.filter(k => a[k] === c[k])
  const changed = known.filter(k => a[k] !== c[k])

  if (!known.length) {
    // 两边都没有可比的分量：老记录（只有整串指纹）或采集失败。
    // 判"同一台"并且让调用方去补上分量摘要，别拿一次无法比较当成换机证据。
    return { same: true, matched: [], changed: [], text: '' }
  }
  const hasAll = (/** @type {any[]} */ arr) => arr.every((/** @type {any} */ k) => matched.includes(k))
  /**
   * ⚠️ **只有网卡一项可比**时，网卡对上就算同一台（审计 L4）。
   *
   * 原判据是 `hasAll(['cpu','host']) || (matched.mac && (matched.cpu || matched.host))`：
   * 两个子句都要求 cpu/host **可比**，于是在"老记录只存了网卡摘要"或
   * "那两项采集失败"时恒为假 ⇒ 判成换机、静默掐掉剩余试用天数。
   * 这与本文件反复强调的"宽松是故意的、把真用户误判成换机比让人多用几天严重得多"
   * 正好相反 —— 而且没有任何分量可比时（`!known.length`）反而是按同一台处理的，
   * 逻辑上自相矛盾：**能比的只有一项且它命中了，结果还不如一项都比不了**。
   */
  const onlyMacComparable = known.length === 1 && known[0] === 'mac'
  const same = (onlyMacComparable && matched.includes('mac'))
    || hasAll(['cpu', 'host'])
    || (matched.includes('mac') && (matched.includes('cpu') || matched.includes('host')))

  const text = same
    ? (changed.length ? `${changed.map(k => label[k]).join('、')}变了（已按同一台机器处理）` : '')
    : `${changed.map(k => label[k]).join('、')}与试用开始时不一致`
  return { same, matched, changed, text }
}

module.exports = {
  deviceFingerprint, collectDeviceSignals, deviceParts, deviceIdentity, sameDevice
}
