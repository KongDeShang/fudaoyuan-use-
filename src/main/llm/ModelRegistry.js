/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 辅导员工作平台 - 模型注册表
 *
 * 管理可用模型档位的元数据、安装状态检测、自动选档逻辑。
 *
 * ⚠️ **本文件是档位元数据的唯一定义源。** 下载地址与 SHA-256 在 modelManager 的
 * 内置清单里，那份清单只写"从哪下、校验值多少"，档位名、文件名、体积、内存门槛、
 * 能力一律从这里取（见 modelManager.listModels 的合并）。此前两份定义各抄一份相同
 * 字段、靠手工对齐，加到第三档时漏改一处即不一致 —— 现在结构上不可能不一致。
 *
 * 档位表（Q4_K_M 量化；**书写顺序即由低到高，勿打乱** —— 「兜底取最低档」依赖它）：
 *   plus    — Qwen3-4B      约 2.33GB ≥8GB      下载，标准档（v2.4 自 Qwen2.5-3B 升级：
 *             原生 32K 上下文 + thinking 双模式，推理能力全面超越 2.5-3B，内存门槛不变）
 *   strong  — Qwen3-8B      约 4.68GB ≥16GB     下载，强力档（v2.4 自 Qwen2.5-7B 升级：
 *             思考模式最强的本机档位，长查询链与复杂写操作都能自主规划）
 *   smart   — Qwen3-30B-A3B-Instruct-2507 约 17.36GB ≥32GB 下载，智能档（2026-11-03 批 1：
 *             MoE 架构 3B 活跃参数——CPU 可跑、质量对标 30B；2507 刷新版。**永不自动推荐**，
 *             只允许手动选择：评分式推荐（hardware.computeRecommendation）的 byScore 上限
 *             仍是 strong，见那边的注释——多数办公机 16GB 塞不下 17GB 权重，自动推荐它
 *             等于把"下载 19GB 后加载失败"送上门）
 *
 * 上下文与输出上限（2026-11-03 批 1 放开）：Qwen3 原生 32K，此前 4096/8192 是
 * 自我限制——多轮对话几轮就截断。现按档位给 8K / 16K / 32K；KV cache 账：
 * 8B（32层×8KV头×128维 f16）16K ≈ 2GB，16GB 机器放得下；smart（48层×4KV头）32K ≈ 3GB。
 *
 * temperature 按生成模式拆分（temperatureByMode）：structured（查询 JSON / Agent 步骤）
 * 要确定性 → 0.3；qa / narrate（自由对话与叙述撰写）要表达 → 0.7。tier.temperature
 * 保留为未注明模式的回退值，不删——老安装的 model-pref 与测试仍读它。
 *
 * 两档**都不随包**（安装包约 250MB）。断网机器改走"手动放模型"（见 README）。
 *
 * 原 `standard` 档（Qwen2.5-1.5B）已删除：4B 在内存门槛不变的前提下全面取代它，
 * 多留一档只多一次选错的机会。
 * 原 `light` 档在 v2.8 删除：它只能做叙述润色，无法承担对话、
 * 规划和完整 AI 体验，保留它只会让低配用户误以为"装了模型就能用 AI"。
 *
 * ⚠️ capabilities 不是"这档装了就能干"的口号，而是**注册表声明的能力**；
 * 声明与接线是两件事，这里必须分开写清楚，否则界面会拿它当成"已实现"——
 *   · narrate（所有档位）：把规则引擎算出的结论改写成通顺中文。
 *     **已经接上线了**：`chatSession` 在权威结论上屏后异步调
 *     `narrateMessage → narrateConclusion`（`tests/narrateWiring.test.js` 钉着这条接线）。
 *   · plan（4B/8B 档位）：把意图表覆盖不到的问题翻成**行动计划**（查询链 / 写操作），
 *     由算法层校验、执行、对账；模型只"想"，不碰数据不产生数字（见
 *     utils/ai/planning.js）。
 *     这一项也是**真的接了线**的，界面会把"这一档能做规划"如实展示出来。
 *
 * 铁律：注册表只做元数据和选档，不加载模型。
 */
const path = require('path')
const fs = require('fs')
const os = require('os')

/** 档位定义（顺序 = 由低到高，见文件头说明） */
/** @type {Array<any>} */
const TIERS = [
  {
    id: 'plus',
    name: '增强档',
    displayName: 'Qwen3-4B-Instruct',
    file: 'Qwen3-4B-Q4_K_M.gguf',
    sizeBytes: 2497280256,
    minMemoryGB: 8,
    capabilities: ['narrate', 'plan'],
    description: '叙述润色加强 + 规划能力：Qwen3 原生 32K 上下文、带思考模式，能自行把问题拆成查询计划或写操作，数字仍由本机算出',
    contextSize: 8192,
    temperature: 0.4,
    temperatureByMode: { structured: 0.3, narrate: 0.7, qa: 0.7 },
    maxTokens: 2048
  },
  {
    id: 'strong',
    name: '强力档',
    displayName: 'Qwen3-8B-Instruct',
    file: 'Qwen3-8B-Q4_K_M.gguf',
    sizeBytes: 5027783488,
    minMemoryGB: 16,
    capabilities: ['narrate', 'plan'],
    description: '叙述润色最高档 + 规划能力最强：思考模式最扎实，长查询链与复杂写操作也能规划，数字仍由本机算出',
    contextSize: 16384,
    temperature: 0.4,
    temperatureByMode: { structured: 0.3, narrate: 0.7, qa: 0.7 },
    maxTokens: 2048
  },
  {
    id: 'smart',
    name: '智能档',
    displayName: 'Qwen3-30B-A3B-Instruct-2507',
    file: 'Qwen_Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf',
    sizeBytes: 18632183808,
    minMemoryGB: 32,
    capabilities: ['narrate', 'plan'],
    description: 'MoE 架构、3B 活跃参数：体感速度接近 8B，知识与推理对标 30B——长上下文分析、复杂多步问题的高配之选；数字仍由本机算出',
    contextSize: 32768,
    temperature: 0.4,
    temperatureByMode: { structured: 0.3, narrate: 0.7, qa: 0.7 },
    maxTokens: 2048
  }
]

/**
 * 旧模型档位 id → 当前档位。
 *
 * v2.8 删除旧最小档后，旧安装的 model-pref.json 里可能仍写着 `light`。
 * 直接丢掉会让"用户明明切过档，升级后却像没设置过"，所以归一化到当前最低档
 * （4B），再由已安装状态决定是否实际加载。
 */
const LEGACY_MODEL_TIER_ALIAS = Object.freeze({ light: 'plus' })

/** 把旧档位 id 归一化为当前档位 id；认不出的原样返回，由调用方决定是否采纳。 */
/** @param {any} id */
function normalizeModelTierId(id) {
  const raw = String(id || '')
  return (/** @type {any} */ (LEGACY_MODEL_TIER_ALIAS))[raw] || raw
}

/**
 * 系统总内存（GB）。选档与"内存是否达标"共用的**唯一口径** —— 界面里给用户看的
 * "本机 16GB / 该档要求 8GB"必须与自动选档用的是同一个数，否则会出现"界面说达标、
 * 自动选档却跳过它"这种自相矛盾。
 * @returns {number}
 */
function totalMemoryGB() {
  return os.totalmem() / (1024 * 1024 * 1024)
}

/**
 * 内存门槛的宽容量（GB）。
 *
 * 必须留这半 GB：`minMemoryGB` 写的是内存条的标称值（16），而 `os.totalmem()` 报的是
 * 系统可用总量，任何 16GB 机器实际都只报 15.6~15.9 —— 直接比大小的话，**所有**标称
 * 16GB 的机器都会被判成"不达标"，界面于是弹出"内存不足（需 16GB，本机 16GB）"
 * 这种自相矛盾的提示。留 0.5GB 吸收标称值与实际报数的差。
 */
const MEMORY_SLACK_GB = 0.5

/**
 * 档位是否满足内存门槛。
 * @param {any} tier 档位定义（含 minMemoryGB）
 * @param {number} [totalGB] 系统内存，省略则现取（批量判断时传入以免重复取）
 * @returns {boolean}
 */
function meetsMemory(tier, totalGB = totalMemoryGB()) {
  return totalGB >= tier.minMemoryGB - MEMORY_SLACK_GB
}

/**
 * 扫描模型目录，检测哪些档位已安装。
 * 双源：resources/models（随包只读）+ userData/models（用户下载）。
 * 目录约定：<root>/<tier.id>/<file>。
 *
 * 顺带附上 memoryOk —— 它是"这台机器能不能跑这一档"的结论，由主进程给出，
 * 渲染层只负责显示。放这里是因为 scanTiers 是所有档位列表的唯一出口，
 * 免得界面另写一遍内存比较而与 autoSelectTier 漂移。
 *
 * @param {string[]} searchDirs 模型搜索目录列表
 * @returns {Object[]} 每个档位附加 installed / installedPath / installedSize / memoryOk
 */
function scanTiers(searchDirs) {
  const totalGB = totalMemoryGB()
  return TIERS.map(tier => {
    let installed = false
    let installedPath = null
    let installedSize = 0

    for (const dir of searchDirs) {
      const filePath = path.join(dir, tier.id, tier.file)
      try {
        if (!fs.existsSync(filePath)) continue
        const stat = fs.statSync(filePath)
        /**
         * **体积要对得上才算装好。**
         *
         * 只看"文件在不在"会把半截文件报成已安装：下载中断留下的残档、被
         * 磁盘写满/杀软拦住的半个文件，都占着正确的路径与文件名。界面于是
         * 显示"已就绪"、用户以为不用再下了，真去用的时候加载失败 ——
         * 那一刻的报错离原因已经很远（"模型加载失败"），而且**没人会想到
         * 要重新下载**。
         *
         * 用严格相等而不是"接近即可"：文件名是从档位表精确拼出来的，同一个
         * 名字不可能对应另一种量化版本，所以体积不等只可能是文件不完整。
         * 下载时校验的 sha256（modelManager 的内置清单）比这一条更严 ——
         * 这里管"扫目录时别把残档报成已安装"，那里管"下下来的就是我们要的那份"。
         *
         * 对不上时 `continue` 而不是 `break`：用户在 userData 里那份残了、
         * 而 resources 目录下手动放的那份是好的，应该继续往后找，
         * 别把一个能用的档位报成未安装。
         */
        if (stat.size !== tier.sizeBytes) continue
        installed = true
        installedPath = filePath
        installedSize = stat.size
        break
      } catch { /* 文件系统错误静默跳过 */ }
    }

    return { ...tier, installed, installedPath, installedSize, memoryOk: meetsMemory(tier, totalGB) }
  })
}

/**
 * 逐根定位某档位（**不短路**），回答"这个档位在哪几份、哪一份会被真正加载"。
 *
 * 为什么不复用 scanTiers：它在第一个命中的根目录就 break。随包副本与下载副本同时存在时，
 * 它只报靠前的那一份 —— 而"这个档位能不能删"问的恰恰是"用户下载的那份在不在"，
 * 短路取值会把"有可删副本"误报成"没有"（删除按钮不出现，1GB 空间释放不掉）；
 * 也会把"删掉下载副本后随包那份还在、档位依然可用"误判成"档位消失"（当前档位被错误改掉）。
 * 删除功能的两类错误（删不掉 / 删了还在）都出在这个短路语义上。
 *
 * @param {any} tier TIERS 中的档位定义
 * @param {string[]} searchDirs 搜索根，顺序即优先级（靠前的先被加载）
 * @returns {{ effective: string|null, roots: Array<{dir:string, path:string|null}> }}
 */
function locateTier(tier, searchDirs) {
  const roots = searchDirs.map((dir) => {
    const filePath = path.join(dir, tier.id, tier.file)
    try {
      if (fs.existsSync(filePath)) return { dir, path: filePath }
    } catch { /* 同 scanTiers：文件系统错误跳过 */ }
    return { dir, path: null }
  })
  const first = roots.find(r => r.path)
  return { effective: first ? first.path : null, roots }
}

/**
 * 档位在磁盘上可能用的目录名。
 *
 * 徐工原版这里还要兼容一个旧版按模型名命名的目录，因为它的老用户
 * 磁盘上留着那种目录。本项目是首次接入本地模型，没有历史包袱，所以只认 <tier.id>。
 * 保留这个函数而不是就地写 tier.id，是为了让"目录名从哪来"始终只有这一个出口 ——
 * 删除、扫描、定位三处都走它。
 */
/** @param {any} tierId */
function tierDirNames(tierId) {
  return [tierId]
}

/**
 * 已安装档位里最低的那一档（不写死任何 id）。
 *
 * 依赖 `scannedTiers` 保持 TIERS 的顺序 —— scanTiers 正是这么产生的。
 * 兜底之所以要"最低"而不是"light"：写死 id 意味着日后删档、改名时这里会返回一个
 * 不存在的档位，而"最低"在任何档位表下都成立。
 *
 * @param {Array<any>} scannedTiers
 * @returns {any|null} 已安装的最低档位；一个都没装时 null
 */
function lowestInstalledTier(scannedTiers) {
  return scannedTiers.find(t => t.installed) || null
}

/**
 * 自动选档：根据系统内存选择最高可用档位。
 *
 * ⚠️ 调用方注意：**一个档位都没装时它返回的是最低档位的 id，而不是"没有档位"**（最后
 * 那行兜底）。因此它不适合用来判断"还剩什么可用"，也不能拿它给"刚刚被删掉的档位"重新
 * 选档 —— 会把指针指到一个不存在的档位上。调用方需自行过滤掉将被删除的档位，并处理
 * "一个都不剩"的情况（llmEngine.deleteModel 就是这么做的）。
 *
 * @param {Object[]} scannedTiers scanTiers 的返回结果
 * @returns {string} 推荐档位 id
 */
/**
 * 「该加载哪一档」的自动选择（2.4 起支持硬件推荐优先）。
 *
 * 优先级：
 *   1) opts.recommendedTierId（2.4 硬件多维评分推荐）—— 已安装且内存达标 → 用它；
 *   2) 已安装且内存达标里的最高档；
 *   3) 已安装档里最低的一档；
 *   4) 名义最低档（加载时会如实报"模型文件不存在"）。
 *
 * @param {Array<any>} scannedTiers scanTiers 的结果
 * @param {object}   [opts]
 * @param {string}   [opts.recommendedTierId] 硬件推荐档（hardware.computeRecommendation 产出）
 * @returns {string|null}
 */
function autoSelectTier(scannedTiers, opts = {}) {
  const totalGB = totalMemoryGB()
  if (opts && opts.recommendedTierId) {
    const rec = scannedTiers.find(t => t.id === opts.recommendedTierId)
    if (rec && rec.installed && meetsMemory(rec, totalGB)) return rec.id
  }
  // 从高到低尝试：内存足够且已安装的最高档位
  for (const tier of [...scannedTiers].reverse()) {
    if (meetsMemory(tier, totalGB) && tier.installed) {
      return tier.id
    }
  }
  // 内存够的档位都没装（或内存不足以跑任何已装档）→ 已安装档位里最低的那档
  const fallback = lowestInstalledTier(scannedTiers)
  if (fallback) return fallback.id
  // 一个都没装：返回最低档作为**名义默认**。返回 null 会让 currentTierId 变成空值，
  // 而它要经 getStatus 报给界面；给一个名义档位，加载时会如实报"模型文件不存在"。
  return TIERS[0] ? TIERS[0].id : null
}

/**
 * 获取档位元数据（不含安装状态）
 * @param {any} id
 * @returns {Object|null}
 */
function getTierMeta(id) {
  return TIERS.find(t => t.id === id) || null
}

/**
 * 「该加载哪一档」的通用兜底：给定一个可能已失效的档位 id，返回一个真实存在的档位。
 *
 * 解决的是原先 `getTierMeta(id) || getTierMeta('light')` 的两个问题：
 *   1) 写死 'light' —— 该档一旦被删/改名就返回 null，紧接着 `.id` 直接 TypeError；
 *   2) 不利用"其实还有别的档已装"这一事实 —— 偏好在磁盘上失效时，宁可退到已装的
 *      最低档，也不该退到一个未必存在的固定档位。
 *
 * 三级兜底，全程不写死任何 id：
 *   期望档存在 → 用它；否则已装档里最低的那档；再否则 TIERS 第一项
 *   （让调用方走到"模型文件不存在"那条可执行的报错上，而不是在这里静默成功）。
 *
 * @param {string|null} preferredId 期望档位 id（可能为 null / 已失效）
 * @param {Array<any>|null} [scannedTiers] scanTiers 的结果；不传则跳过"已装档"这一级
 * @returns {any|null} TIERS 中的一项
 */
function resolveTier(preferredId, scannedTiers = null) {
  const preferred = getTierMeta(preferredId)
  if (preferred) return preferred
  if (scannedTiers) {
    const installed = lowestInstalledTier(scannedTiers)
    if (installed) return getTierMeta(installed.id) || installed
  }
  return TIERS[0] || null
}

module.exports = {
  TIERS,
  LEGACY_MODEL_TIER_ALIAS,
  normalizeModelTierId,
  scanTiers,
  locateTier,
  tierDirNames,
  autoSelectTier,
  lowestInstalledTier,
  getTierMeta,
  resolveTier,
  totalMemoryGB,
  meetsMemory
}
