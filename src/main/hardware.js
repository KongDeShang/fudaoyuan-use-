/**
 * 教育工作台 - 硬件检测与模型档位推荐（2.4）
 *
 * 主进程采集：CPU 型号/核数、总内存、磁盘可用空间、GPU。
 * 纯函数 computeRecommendation 依据多维评分推荐 0.5B/3B/7B 档位，
 * 内存权重最高，磁盘/核数次之，独立 GPU 加分。评分可复算、可单测。
 */
const os = require('os')
const { execFileSync } = require('child_process')

/** 虚拟显卡 / 无独立 GPU 的兜底显示名（wmic 拿到的微软基础驱动） */
const BASIC_GPU_RE = /Microsoft Basic Render|Virtual|Remote Display|RDP|Citrix/i

/**
 * 采集硬件信息（Windows 桌面端；非 Win 也给出 CPU/内存）。
 * 磁盘与 GPU 查询失败时降级为 null / []——不因探测失败而卡死选档。
 * @returns {Promise<object>}
 */
async function collectHardware() {
  const cpus = os.cpus() || []
  const model = (cpus[0] && cpus[0].model) || '未知 CPU'
  const hw = {
    cpuModel: model,
    cores: cpus.length || 0,
    totalMemGB: +(os.totalmem() / (1024 ** 3)).toFixed(1),
    freeDiskGB: 0,
    gpus: [],
    gpuAccel: false,
    platform: process.platform
  }
  if (process.platform === 'win32') {
    hw.freeDiskGB = queryFreeDiskGB()
    hw.gpus = queryGpus()
    hw.gpuAccel = hw.gpus.some(g => g && !BASIC_GPU_RE.test(g))
  }
  return hw
}

/** 查询系统盘（或安装盘）可用空间（GB）。失败返回 0，不抛。 */
function queryFreeDiskGB() {
  try {
    // 用 PowerShell 一条命令拿所有逻辑盘可用空间，取 C: 为准（软件装在 C:）
    const out = execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object { "$($_.DeviceID):$([math]::Round($_.FreeSpace/1GB,1))" }'
    ], { encoding: 'utf8', timeout: 8000, windowsHide: true })
    const line = String(out).split('\n').map(s => s.trim()).find(l => /^C:/i.test(l))
    if (line) {
      const v = parseFloat(line.split(':')[1])
      if (Number.isFinite(v) && v > 0) return v
    }
    // C: 没查到就取第一行
    const first = String(out).split('\n').map(s => s.trim()).find(l => /^\w:/.test(l))
    if (first) {
      const v = parseFloat(first.split(':')[1])
      if (Number.isFinite(v) && v > 0) return v
    }
    return 0
  } catch { return 0 }
}

/** 查询 GPU 列表（wmic 已弃用，优先 CIM；两者都失败返回 []）。 */
function queryGpus() {
  for (const cmd of [
    ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }']],
    ['wmic.exe', ['path', 'win32_VideoController', 'get', 'name']]
  ]) {
    try {
      const out = execFileSync(cmd[0], cmd[1], { encoding: 'utf8', timeout: 8000, windowsHide: true })
      const names = String(out).split('\n')
        .map(s => s.trim())
        .filter(s => s && !/^name$/i.test(s))
      if (names.length) return names
    } catch { /* 换下一条命令 */ }
  }
  return []
}

/**
 * 多维评分 → 推荐档位（纯函数，可单测）。
 *
 * 评分口径（与验收"推荐与内存/磁盘口径一致"对应）：
 *   内存分 = totalMemGB（权重最高，量级 0~64+）
 *   磁盘分 = min(freeDiskGB, 100) * 0.3（30GB 可用 ≈ 9 分封顶）
 *   核数分 = min(cores, 16) * 0.5（16 核 ≈ 8 分封顶）
 *   GPU 分 = 独立 GPU 存在 ? 3 : 0（加分不越级，仅提升同档内确定性）
 *
 * 阈值：
 *   < 16  → light（0.5B）
 *   16~39 → plus（3B）
 *   ≥ 40  → strong（7B）
 *
 * @param {object} hw collectHardware() 的结果
 * @returns {{tierId:string, score:number, reasons:string[]}}
 */
function computeRecommendation(hw = {}) {
  const mem = Number(hw.totalMemGB) || 0
  const disk = Math.max(0, Number(hw.freeDiskGB) || 0)
  const cores = Math.max(0, Number(hw.cores) || 0)
  const gpu = !!hw.gpuAccel
  const score = mem + Math.min(disk, 100) * 0.3 + Math.min(cores, 16) * 0.5 + (gpu ? 3 : 0)
  const tierId = score < 16 ? 'light' : score < 40 ? 'plus' : 'strong'
  const reasons = []
  reasons.push(`内存 ${mem}GB`)
  if (disk > 0) reasons.push(`磁盘可用 ${Math.round(disk)}GB`)
  if (cores > 0) reasons.push(`CPU ${cores} 线程`)
  if (gpu) reasons.push('检测到独立 GPU')
  else if (hw.gpus && hw.gpus.length) reasons.push('未检测到独立 GPU（默认 CPU 推理）')
  return { tierId, score: Math.round(score * 10) / 10, reasons }
}

/**
 * 档位 → 人类可读推荐语（渲染层直接用）
 * @param {string} tierId
 */
function tierLabelOf(tierId) {
  return ({ light: '轻量档 Qwen2.5-0.5B（随包内置）', plus: '增强档 Qwen2.5-3B', strong: '强力档 Qwen2.5-7B' })[tierId] || '轻量档'
}

module.exports = { collectHardware, computeRecommendation, tierLabelOf, BASIC_GPU_RE }
