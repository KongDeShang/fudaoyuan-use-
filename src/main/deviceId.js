/**
 * 教育工作台 - 设备指纹（1.1 / 1.2 复用）
 *
 * 指纹 = SHA-256(MAC 集合(排序) + CPU 型号 + 主机名)，取"这台机器"的稳定集合：
 *   · 网卡 MAC 取全部非内网、非虚拟网卡的物理地址，排序后参与 ——
 *     拔插网线/切 Wi-Fi 不会变，换网卡会变（可接受，见下）；
 *   · CPU 型号与主机名兜底（虚拟机/无网卡环境仍有区分度）。
 *
 * 用途：1.2 试用防刷（换机不继承试用）、授权设备绑定。
 * 不是安全边界 —— 指纹只做"设备是否同一台"的判定，可被逆向伪造；
 * 真正的授权边界是激活码验签（license.js）。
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

/**
 * 计算设备指纹（64 位 hex）。
 * @param {object} [deps] 测试可注入 { macs, cpuModel, hostname }
 */
function deviceFingerprint(deps = {}) {
  // deps 直接是信号对象 { macs, cpuModel, hostname }（测试注入）；
  // 没给 macs 就现场采集。
  const s = (deps && deps.macs) ? deps : collectDeviceSignals()
  const macs = (s.macs || []).join(',')
  const src = `mac:${macs}|cpu:${s.cpuModel || ''}|host:${s.hostname || ''}`
  return crypto.createHash('sha256').update(src, 'utf8').digest('hex')
}

module.exports = { deviceFingerprint, collectDeviceSignals }
