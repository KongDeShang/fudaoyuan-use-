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
 * 纯函数 computeRecommendation 依据多维评分推荐模型档位，
 * 内存权重最高，磁盘/核数次之，独立 GPU 加分。评分可复算、可单测。
 *
 * ⚠️ 内存同时是推荐的**上限**（见 memoryCeiling）：磁盘/核数/GPU 的加分只能在
 * 内存允许的范围内提升，不能把一台 4GB 的机器推上强力档。
 */
const os = require('os')
const { execFile } = require('child_process')
// 档位元数据（含每个档位的内存门槛）的**唯一定义源**。内存门槛这件事只有一处口径，
// 这里再抄一份"8GB 能跑 4B"迟早会和 ModelRegistry 分家。
const { TIERS, meetsMemory } = require('./llm/ModelRegistry')

/** 虚拟显卡 / 无独立 GPU 的兜底显示名（wmic 拿到的微软基础驱动） */
const BASIC_GPU_RE = /Microsoft Basic Render|Virtual|Remote Display|RDP|Citrix/i

/**
 * **集成显卡**的显示名（审计 L5）。
 *
 * 原先只有 `BASIC_GPU_RE` 一条排除规则，于是 Intel HD/UHD/Iris/Xe、AMD 的
 * Radeon Graphics / Vega 这些**集显**全都落到"有 GPU"那一支：加 3 分，而且
 * 界面上照着这段逻辑写的是"**检测到独立 GPU**" —— 两句话都不对。
 * 推理后端由 node-llama-cpp 自动选择（Vulkan 二进制随包，见 electron-builder.yml
 * "win-x64-vulkan 不能剪"注释），集显即使被用作后端、共享内存带宽也决定了它
 * 对推理帮助有限，所以评分不加分类似独显的分。
 *
 * 认名字是无奈之举（CIM 的 Name 里没有"是不是独显"这个字段），所以这里按
 * **宁可少报**写：认不出的一律算集显之外（保守给予独显待遇）—— 反过来
 * 把真独显误判成集显，会让本该推荐的档位被压低，那是更常见的错。
 */
const INTEGRATED_GPU_RE = /Intel.*(HD|UHD|Iris|Arc|Graphics)|Radeon.*(Graphics|Vega)|Apple M\d|Adreno|Mali|Qualcomm/i

/** 是把 GPU 名字分成独显 / 集显 / 没有三类（纯函数，可单测）
 * @param {any} gpus
 */
function classifyGpus(gpus) {
  const list = (Array.isArray(gpus) ? gpus : []).map(g => String(g || '').trim()).filter(Boolean)
  const real = list.filter(g => !BASIC_GPU_RE.test(g))
  if (!real.length) return { kind: 'none', gpus: list }
  // 有任何一块认不出的（按上面"宁可少报"的规矩）就算独显
  const discrete = real.some(g => !INTEGRATED_GPU_RE.test(g))
  return { kind: discrete ? 'discrete' : 'integrated', gpus: list }
}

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
 * @param {any} file
 * @param {any} args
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
  /** @type {Record<string, any>} */
  const hw = {
    cpuModel: model,
    cores: cpus.length || 0,
    totalMemGB: +(os.totalmem() / (1024 ** 3)).toFixed(1),
    freeDiskGB: 0,
    gpus: [],
    gpuAccel: false,
    gpuKind: 'none',
    platform
  }
  if (platform === 'win32') {
    const [freeDiskGB, gpus] = await Promise.all([queryFreeDiskGB({ run }), queryGpus({ run })])
    hw.freeDiskGB = freeDiskGB
    hw.gpus = gpus
    // 只有**独立**显卡才算"有 GPU 加速"（集显在这条链路上是 CPU 推理，见 classifyGpus）
    const cls = classifyGpus(gpus)
    hw.gpuKind = cls.kind
    hw.gpuAccel = cls.kind === 'discrete'
  }
  return hw
}

/**
 * 解析一行磁盘输出 → `{ drive, gb }`；认不出返回 null。
 *
 * 兼容两种格式，因为它们都真实出现过：
 *   · **`C:|123.4`**（当前命令的输出）—— 用竖线分隔，盘符与数值之间没有任何歧义；
 *   · **`C::123.4`**（上一版的输出）—— 上一版写的是 `"$($_.DeviceID):$GB"`，
 *     而 `Win32_LogicalDisk.DeviceID` **本身就带冒号**（形如 `C:`），于是拼出来是
 *     双冒号；当时的解析用 `line.split(':')[1]`，取到的是**空串** → `parseFloat('')`
 *     = NaN → 两个分支都不返回 → **磁盘可用空间恒为 0**。
 *     后果不是"少显示一个数"：`computeRecommendation` 的磁盘项上限 30 分恒丢，
 *     16GB/8 线程/带显的机器评分从 ~52 掉到 ~22，**推荐档位从 Qwen3-8B 掉到 4B**。
 * 所以这里取**最后一个**冒号之后的数字，而不是第一个。
 *
 * ⚠️ 单测夹具必须用**真实命令产出的格式**（`C:|12.5`）。上一版夹具写的是
 * `C:12.5` —— 一个真实命令永远不会产出的字符串，于是这条解析从未接触过现实，
 * 一路绿灯（tests/hardwareProbe.test.js 现在两种格式都测）。
 */
/** 盘符归一成 `C:`（`C::`/`c:` 都是同一个盘；冒号个数只是格式残留，不是信息）
 * @param {any} s
 */
function normDrive(s) {
  const m = String(s || '').trim().match(/^([A-Za-z]):*/)
  return m ? m[1].toUpperCase() + ':' : ''
}

/** @param {any} line */
function parseDiskLine(line) {
  const s = String(line == null ? '' : line).trim()
  if (!s) return null
  const bar = s.indexOf('|')
  if (bar >= 0) {
    const drive = normDrive(s.slice(0, bar))
    const gb = parseFloat(s.slice(bar + 1).trim())
    if (!drive) return null
    return { drive, gb: Number.isFinite(gb) ? gb : NaN }
  }
  const m = s.match(/^([A-Za-z]:+)\s*([\d.]+)$/)
  if (!m) return null
  return { drive: normDrive(m[1]), gb: parseFloat(m[2]) }
}

/** 查询系统盘（或安装盘）可用空间（GB）。失败返回 0，不抛。 */
async function queryFreeDiskGB({ run = runCommand } = {}) {
  try {
    // 用 PowerShell 一条命令拿所有逻辑盘可用空间，取 C: 为准（软件装在 C:）。
    // 分隔符用**竖线**：DeviceID 自带冒号，再用冒号当分隔符就会拼出 `C::12.5`
    // 这种要靠"取最后一个冒号"才能救回来的字符串（见 parseDiskLine）。
    const out = await run('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object { "$($_.DeviceID)|$([math]::Round($_.FreeSpace/1GB,1))" }'
    ], { timeout: CMD_TIMEOUT_MS })
    const parsed = /** @type {any[]} */ (String(out).split('\n').map(parseDiskLine).filter(Boolean))
    // 先看 C:（软件装在 C:）
    const onC = parsed.find(p => /^C:/i.test(p.drive))
    if (onC && onC.gb > 0) return onC.gb
    // C: 没查到（或它报 0 / 读不出来）→ 取第一块**报得出正数**的盘，
    // 至少给一个数而不是 0（0 会被下游当成"磁盘不可用"）
    const any = parsed.find(p => p.gb > 0)
    if (any) return any.gb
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
 * 阈值（**只是评分线**，还要过 memoryCeiling 那道内存上限）：
 *   < 40  → 增强档
 *   ≥ 40  → 强力档
 *   本机内存低于增强档门槛（8GB）→ 无可用本地模型，不把任何一档硬塞给用户。
 *
 * @param {Record<string, any>} hw collectHardware() 的结果（字段随采集项增删）
 * @returns {{tierId:string|null, unsupported:boolean, score:number, reasons:string[]}}
 */
/** 档位序号（TIERS 由低到高），认不出返回 -1
 * @param {string} id
 */
function rankOfTier(id) {
  return TIERS.findIndex(t => t.id === id)
}

/**
 * 本机内存允许的**最高**档位。
 *
 * 为什么必须有这一道：评分表里磁盘(≤30) + 核数(≤8) + GPU(3) 加起来是 41 分，
 * **独自就越过了 40 分的强力档线** —— 于是"4GB 内存 + 200GB 磁盘 + 32 线程 + 独显"
 * 会被推荐去下 4.68GB 的 8B 模型，而那台机器连它的内存都不够（该档门槛 16GB）。
 * 评分是"这台机器有多强"的粗略度量，内存却是**能不能跑**的硬约束，两者不能相互抵消。
 *
 * 门槛只从 ModelRegistry 取（`minMemoryGB` + `meetsMemory` 的 0.5GB 宽容量），
 * 不在这里另写一份数字：那半 GB 是给"标称 16GB 实际报 15.6"留的，两处各写一遍
 * 就会出现"界面说达标、推荐却没过"这种自相矛盾。
 *
 * @param {number} memGB
 * @returns {Record<string, any> | null} TIERS 中的一项；内存不足以跑最低档时 null
 */
function memoryCeiling(memGB) {
  let best = null
  for (const t of TIERS) if (meetsMemory(t, memGB)) best = t
  return best
}

/** @param {Record<string, any>} hw */
function computeRecommendation(hw = {}) {
  const mem = Number(hw.totalMemGB) || 0
  const disk = Math.max(0, Number(hw.freeDiskGB) || 0)
  const cores = Math.max(0, Number(hw.cores) || 0)
  // 只有独显加分（集显不加：见 classifyGpus 的说明）。老调用方只传 gpuAccel 时按原样用。
  const gpu = !!hw.gpuAccel
  const score = mem + Math.min(disk, 100) * 0.3 + Math.min(cores, 16) * 0.5 + (gpu ? 3 : 0)
  // 评分上限**刻意**只到 strong（2026-11-03 批 1 加 smart 档时确认）：
  // smart（30B-A3B，17.36GB 权重 + 32GB 内存门槛）是高配机的手动选择，
  // 不进自动推荐——评分式推荐若把它推给"磁盘大、核多但内存 16GB"的机器，
  // 用户下载 19GB 后加载失败，这是把失望送上门。内存 32GB 的机器也仍推 strong：
  // 推荐讲"大多数人最稳的选择"，smart 讲"知道自己机器好的人的选项"。
  const byScore = score < 40 ? 'plus' : 'strong'
  // 内存允许的上限（见 memoryCeiling）：加分项**不能越级**。
  // 不设这一条时，加分自己就能越线 —— 4GB 内存 + 200GB 磁盘 + 32 线程 + 独显
  // 算出 45 分（≥40）被推荐强力档，而那台机器连 4.68GB 的模型都装不进内存。
  const ceiling = memoryCeiling(mem)
  const reasons = []
  reasons.push(`内存 ${mem}GB`)
  if (disk > 0) reasons.push(`磁盘可用 ${Math.round(disk)}GB`)
  if (cores > 0) reasons.push(`CPU ${cores} 线程`)
  if (gpu) reasons.push('检测到独立 GPU')
  else if (hw.gpuKind === 'integrated') reasons.push('检测到集成显卡（对推理帮助有限，不加分）')
  else if (hw.gpus && hw.gpus.length) reasons.push('未检测到独立 GPU')
  if (!ceiling) {
    const need = Math.min(...TIERS.map(t => t.minMemoryGB || 0))
    reasons.push(`本机内存低于本地模型最低要求（${need}GB），暂不推荐下载`)
    return { tierId: null, unsupported: true, score: Math.round(score * 10) / 10, reasons }
  }
  const capped = rankOfTier(byScore) > rankOfTier(ceiling.id)
  const tierId = capped ? ceiling.id : byScore
  // 只在**真的被内存压下来**时补一句：否则界面会出现"评分很高、推荐却很小"
  // 这种看起来自相矛盾的结果，而用户无从知道原因
  if (capped) reasons.push(`内存达不到更高档位的要求，已按本机内存推荐`)
  return { tierId, unsupported: false, score: Math.round(score * 10) / 10, reasons }
}

/**
 * 档位 → 人类可读推荐语（"增强档 Qwen3-4B-Instruct"）。
 *
 * 名字与型号都**从 ModelRegistry 现取**，不再手抄：这里原先写死一张表，而注释自己
 * 写着"与 ModelRegistry.displayName 保持一致，勿手抄" —— 手抄的正是换模型那一版
 * 漏改，界面于是拿旧型号介绍新档位（与审计 D2/D6 同一类缺陷）。
 * 本函数当前**没有调用点**（界面走 models:list 拿档位对象，见 ModelPanel.vue:537），
 * 留着是为了"档位怎么说人话"只有一个出口；也正因为它没人用，更不能让它悄悄过期。
 *
 * @param {string} tierId
 */
function tierLabelOf(tierId) {
  const t = TIERS.find(x => x.id === tierId) || TIERS[0]
  return `${t.name} ${t.displayName}`
}

module.exports = {
  collectHardware,
  computeRecommendation,
  tierLabelOf,
  // C4：这两条探测是"跑子进程"的那一半，靠注入的 run 就能把解析与降级规则跑真
  queryFreeDiskGB,
  parseDiskLine,
  queryGpus,
  runCommand,
  memoryCeiling,
  rankOfTier,
  BASIC_GPU_RE,
  // L5：独显 / 集显 / 没有 这三分类是"判规则"的一类，纯函数，钉住它才谈得上界面说得对
  INTEGRATED_GPU_RE,
  classifyGpus
}
