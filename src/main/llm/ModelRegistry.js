/**
 * 教育工作台 - 模型注册表
 *
 * 管理可用模型档位的元数据、安装状态检测、自动选档逻辑。
 *
 * 档位设计（Q4_K_M 量化）：
 *   light     — Qwen2.5-0.5B  约 470MB  任意内存  narrate（叙述润色）
 *   standard  — Qwen2.5-1.5B  约 1.04GB ≥8GB      narrate（叙述更长、上下文更大）
 *
 * ⚠️ capabilities 只有 narrate 一项，这是**如实口径**而非遗漏：本地模型在本项目里
 * 只承担"把规则引擎算出的结论改写成通顺中文"这一件事，叙述 prompt 与数字不变量校验
 * 都围绕它构建。徐工原版在 standard 档另声明了 diagnose / summarize，但那是**没有接线**
 * 的预留能力（换到更大档位也不会产生新功能）。宁可在界面少写几项，也不写做不到的事。
 *
 * 铁律：注册表只做元数据和选档，不加载模型。
 */
const path = require('path')
const fs = require('fs')
const os = require('os')

/** 档位定义 */
const TIERS = [
  {
    id: 'light',
    name: '轻量档',
    displayName: 'Qwen2.5-0.5B-Instruct（随包内置）',
    file: 'qwen2.5-0.5b-instruct-q4_k_m.gguf',
    sizeBytes: 491400032,
    minMemoryGB: 0,
    capabilities: ['narrate'],
    description: '叙述润色：把统计结论改写成人话',
    contextSize: 1024,
    temperature: 0.2,
    maxTokens: 128
  },
  {
    id: 'standard',
    name: '标准档',
    displayName: 'Qwen2.5-1.5B-Instruct',
    file: 'qwen2.5-1.5b-instruct-q4_k_m.gguf',
    sizeBytes: 1117320736,
    minMemoryGB: 8,
    capabilities: ['narrate'],
    description: '叙述润色加强：叙述更长、上下文窗口更大',
    contextSize: 2048,
    temperature: 0.3,
    maxTokens: 256
  }
]

/**
 * 扫描模型目录，检测哪些档位已安装。
 * 双源：resources/models（随包只读）+ userData/models（用户下载）。
 * 目录约定：<root>/<tier.id>/<file>。
 *
 * @param {string[]} searchDirs 模型搜索目录列表
 * @returns {Object[]} 每个档位附加 installed / installedPath / installedSize
 */
function scanTiers(searchDirs) {
  return TIERS.map(tier => {
    let installed = false
    let installedPath = null
    let installedSize = 0

    for (const dir of searchDirs) {
      const filePath = path.join(dir, tier.id, tier.file)
      try {
        if (fs.existsSync(filePath)) {
          const stat = fs.statSync(filePath)
          installed = true
          installedPath = filePath
          installedSize = stat.size
          break
        }
      } catch { /* 文件系统错误静默跳过 */ }
    }

    return { ...tier, installed, installedPath, installedSize }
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
 * @param {Object} tier TIERS 中的档位定义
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
 * 徐工原版这里还要兼容一个旧版按模型名命名的目录（qwen2.5-0.5b/），因为它的老用户
 * 磁盘上留着那种目录。本项目是首次接入本地模型，没有历史包袱，所以只认 <tier.id>。
 * 保留这个函数而不是就地写 tier.id，是为了让"目录名从哪来"始终只有这一个出口 ——
 * 删除、扫描、定位三处都走它。
 */
function tierDirNames(tierId) {
  return [tierId]
}

/**
 * 自动选档：根据系统内存选择最高可用档位。
 *
 * ⚠️ 调用方注意：**一个档位都没装时它也会返回 'light'**（最后那行兜底）。因此它不适合
 * 用来判断"还剩什么可用"，也不能拿它给"刚刚被删掉的档位"重新选档 —— 会把指针指到
 * 一个不存在的档位上。调用方需自行过滤掉将被删除的档位，并处理"一个都不剩"的情况。
 *
 * @param {Object[]} scannedTiers scanTiers 的返回结果
 * @returns {string} 推荐档位 id
 */
function autoSelectTier(scannedTiers) {
  const totalGB = os.totalmem() / (1024 * 1024 * 1024)
  // 从高到低尝试：内存足够且已安装的最高档位
  for (const tier of [...scannedTiers].reverse()) {
    if (totalGB >= tier.minMemoryGB && tier.installed) {
      return tier.id
    }
  }
  // 内存不足或没有任何模型已安装，回退到 light（如果已安装）
  const light = scannedTiers.find(t => t.id === 'light')
  if (light && light.installed) return 'light'
  // 什么都没有，返回 light 作为默认（加载时会报文件不存在）
  return 'light'
}

/**
 * 获取档位元数据（不含安装状态）
 * @param {string} id
 * @returns {Object|null}
 */
function getTierMeta(id) {
  return TIERS.find(t => t.id === id) || null
}

module.exports = { TIERS, scanTiers, locateTier, tierDirNames, autoSelectTier, getTierMeta }
