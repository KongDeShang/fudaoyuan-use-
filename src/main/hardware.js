/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 辅导员工作平台 - 硬件检测与模型档位推荐（2.4）
 *
 * 主进程采集：CPU 型号/核数、总内存、磁盘可用空间、GPU。
 * 纯函数 computeRecommendation 依据多维评分推荐 0.5B/3B/7B 档位，
 * 内存权重最高，磁盘/核数次之，独立 GPU 加分。评分可复算、可单测。
 */
const os = require('os')
const { execFile } = require('child_process')

/** 虚拟显卡 / 无独立 GPU 的兜底显示名（wmic 拿到的微软基础驱动） */
const BASIC_GPU_RE = /Microsoft Basic Render|Virtual|Remote Display|RDP|Citrix/i

/** 单条探测命令的最长等待。到点就杀掉子进程，按"查不到"降级。 */
const CMD_TIMEOUT_MS = 8000
/** stdout 上限（execFile 的默认值也是 1MB，写明是为了让"超了怎么办"有个确定的答案） */
const CMD_MAX_BUFFER = 1024 * 1024

/**
 * 跑一条命令、取回 stdout。**必须是异步的**（审查 C4）。
 *
 * 原来是 `execFileSync`：采集一次硬件最多会串起三条子进程
 * （磁盘 8s + GPU 的 powershell 8s + wmic 8s），而 `execFileSync` 期间
 * **整个主进程的事件循环是停的** —— 没有 IPC、没有窗口重绘、没有
 * `setTimeout`。也就是说"检测我的电脑"最坏能让界面**冻 24 秒**：
 * 用户点完按钮，界面卡住、鼠标转圈，最后可能被 Windows 判成"程序未响应"。
 * 而这个采集本来就是"点一下、等一会儿"的交互，没有理由拿整台应用去等它。
 *
 * 换成异步之后，等待期间事件循环照常转（渲染层画它的 loading、窗口能拖动），
 * 而调用方那一侧的形状完全没变：`collectHardware` 本来就是 `async`，
 * `hardware:scan` 本来就 `await` 它。
 *
 * 失败一律 reject（和 `execFileSync` 一样抛），由各自的调用方决定降级成什么 ——
 * 这里不做"查不到就返回空串"，那会把"命令没跑起来"和"跑了但没有输出"
 * 混成同一件事。
 */
function runCommand(file, args, { timeout = CMD_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { encoding: 'utf8', timeout, windowsHide: true, maxBuffer: CMD_MAX_BUFFER }, (error, stdout) => {
      if (error) {
        reject(error)
        return
      }
      resolve(String(stdout || ''))
    })
  })
}

/**
 * 采集硬件信息（Windows 桌面端；非 Win 也给出 CPU/内存）。
 * 磁盘与 GPU 查询失败时降级为 null / []——不因探测失败而卡死选档。
 *
 * 磁盘与 GPU 是**互不相干的两件事**，所以并发发出去（`Promise.all`）：
 * 串行的话最坏情况把两条命令的等待时间加在一起，而它们谁都不需要等谁。
 *
 * @param {{run?:(file:string, args:string[], opts?:{timeout?:number}) => Promise<any>,
 *   platform?:string}} [deps]
 *   run 要写成**具体签名**而不是 `Function` —— 它被赋给一个已声明签名的形参，
 *   泛指的函数匹配不上（本期第四次踩这个坑）。
 *   run：单测注入假的命令执行器（不传就真的跑子进程）；platform 可注入（默认 process.platform）
 * @returns {Promise<object>}
 */
async function collectHardware({ run = runCommand, platform = process.platform } = {}) {
  const cpus = os.cpus() || []
  const model = (cpus[0] && cpus[0].model) || '未知 CPU'
  const hw = {
    cpuModel: model,
    cores: cpus.length || 0,
    totalMemGB: +(os.totalmem() / (1024 ** 3)).toFixed(1),
    freeDiskGB: 0,
    gpus: [],
    gpuAccel: false,
    platform
  }
  if (platform === 'win32') {
    const [freeDiskGB, gpus] = await Promise.all([queryFreeDiskGB({ run }), queryGpus({ run })])
    hw.freeDiskGB = freeDiskGB
    hw.gpus = gpus
    hw.gpuAccel = gpus.some(g => g && !BASIC_GPU_RE.test(g))
  }
  return hw
}

/** 查询系统盘（或安装盘）可用空间（GB）。失败返回 0，不抛。 */
async function queryFreeDiskGB({ run = runCommand } = {}) {
  try {
    // 用 PowerShell 一条命令拿所有逻辑盘可用空间，取 C: 为准（软件装在 C:）
    const out = await run('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object { "$($_.DeviceID):$([math]::Round($_.FreeSpace/1GB,1))" }'
    ], { timeout: CMD_TIMEOUT_MS })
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
async function queryGpus({ run = runCommand } = {}) {
  for (const cmd of [
    ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }']],
    ['wmic.exe', ['path', 'win32_VideoController', 'get', 'name']]
  ]) {
    try {
      const out = await run(cmd[0], cmd[1], { timeout: CMD_TIMEOUT_MS })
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
 * @param {Record<string, any>} hw collectHardware() 的结果（字段随采集项增删）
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
 * v2.4：plus/strong 换 Qwen3-4B/8B（与 ModelRegistry.displayName 保持一致，勿手抄）
 * @param {string} tierId
 */
function tierLabelOf(tierId) {
  return ({ light: '轻量档 Qwen2.5-0.5B', plus: '增强档 Qwen3-4B', strong: '强力档 Qwen3-8B' })[tierId] || '轻量档'
}

module.exports = {
  collectHardware,
  computeRecommendation,
  tierLabelOf,
  // C4：这两条探测是"跑子进程"的那一半，靠注入的 run 就能把解析与降级规则跑真
  queryFreeDiskGB,
  queryGpus,
  runCommand,
  BASIC_GPU_RE
}
