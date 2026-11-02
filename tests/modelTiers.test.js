import { describe, it, expect, vi, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'

/**
 * 模型档位表与内置清单的**结构性**约束。
 *
 * 这组用例防的不是"某次改错了"，而是整个第 2 批要解决的那类问题：
 *   档位元数据（ModelRegistry.TIERS）与下载源（modelManager.FALLBACK_MANIFEST）
 *   曾经各抄一份相同字段、靠手工对齐，加到第三档时必然漂移 —— 比如清单里的
 *   sizeBytes 与档位表不同，界面就会按清单的体积告诉用户"还需下载多少"。
 *
 * 现在清单只允许写"从哪下、校验值多少"，其余一律取自档位表。下面第 3 条
 * 就是把这个约束钉住的（清单里出现 file / sizeBytes 等字段即失败）。
 *
 * modelManager 顶层 require('electron')，所以这里把 electron 换成空壳 ——
 * app.getPath 是**调用时**才用，不在 import 期，给个返回值就够。
 */
vi.mock('electron', () => ({
  app: { getPath: () => 'C:/tmp/edu-test', isPackaged: false },
  shell: { openPath: () => {} }
}))

const { TIERS, getTierMeta, lowestInstalledTier, resolveTier, meetsMemory, scanTiers } = await import('../src/main/llm/ModelRegistry.js')
const { _FALLBACK_MANIFEST: MANIFEST } = await import('../src/main/llm/modelManager.js')

const entries = () => MANIFEST.models || []

describe('档位表（ModelRegistry.TIERS）', () => {
  it('三档：4B / 8B / 30B（smart 智能档 2026-11-03 加入），不含已删除的 standard / light', () => {
    expect(TIERS.map(t => t.id)).toEqual(['plus', 'strong', 'smart'])
    expect(getTierMeta('standard')).toBeNull()
    expect(getTierMeta('light')).toBeNull()
  })

  it('**顺序必须是由低到高** —— 兜底取最低档依赖它', () => {
    // lowestInstalledTier / autoSelectTier 的兜底都写成"数组里第一个已安装的即最低档"，
    // 只有顺序单调不减时才成立。打乱顺序不会报错，只会静默选错档位。
    const mems = TIERS.map(t => t.minMemoryGB)
    expect(mems).toEqual([...mems].sort((a, b) => a - b))
    const sizes = TIERS.map(t => t.sizeBytes)
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b))
  })

  it('各档实测体积/内存门槛/上下文（plus/strong v2.4 换 Qwen3；2026-11-03 批 1 放开上下文并加 smart，改这里要先改计划）', () => {
    expect(getTierMeta('plus')).toMatchObject({
      file: 'Qwen3-4B-Q4_K_M.gguf',
      sizeBytes: 2497280256,
      minMemoryGB: 8,
      contextSize: 8192,
      temperature: 0.4,
      maxTokens: 2048
    })
    expect(getTierMeta('strong')).toMatchObject({
      file: 'Qwen3-8B-Q4_K_M.gguf',
      sizeBytes: 5027783488,
      minMemoryGB: 16,
      contextSize: 16384,
      temperature: 0.4,
      maxTokens: 2048
    })
    // smart：Qwen3-30B-A3B-Instruct-2507（bartowski 镜像仓库的官方文件名），
    // 18,632,183,808 B 来自魔搭 API 登记值；32GB 门槛 + 32K 上下文见计划批次 1。
    expect(getTierMeta('smart')).toMatchObject({
      file: 'Qwen_Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf',
      sizeBytes: 18632183808,
      minMemoryGB: 32,
      contextSize: 32768,
      temperature: 0.4,
      maxTokens: 2048
    })
    // 温度按模式拆分：structured 低（确定性）、qa/narrate 高（表达）
    for (const id of ['plus', 'strong', 'smart']) {
      const t = getTierMeta(id)
      expect(t.temperatureByMode.structured).toBeLessThan(t.temperatureByMode.qa)
      expect(t.temperatureByMode.narrate).toBe(t.temperatureByMode.qa)
    }
  })

  it('capabilities 的档位归属：4B/8B 都带 narrate 与 plan', () => {
    // plan 由 utils/ai/planning.js 接线（提示词/解析/对账/校验/执行/确认卡），
    // 两档上下文都足够承载结构化规划，故都声明。
    for (const t of TIERS) {
      expect(t.capabilities).toContain('narrate')
      expect(t.capabilities).toContain('plan')
    }
  })

  it('每个档位都有定位文件所必需的字段', () => {
    for (const t of TIERS) {
      expect(t.id).toBeTruthy()
      expect(t.file).toMatch(/\.gguf$/)
      expect(t.displayName).toBeTruthy()
      expect(t.sizeBytes).toBeGreaterThan(0)
      expect(typeof t.minMemoryGB).toBe('number')
    }
  })
})

describe('内置清单（FALLBACK_MANIFEST）', () => {
  it('**只写下载源**：不得出现档位元数据字段', () => {
    // 这是"两份定义收敛成一份"的结构保证。日后有人图方便把 file/sizeBytes 抄回来，
    // 就会重新长出两份可能不一致的定义 —— 此条即报错。
    const FORBIDDEN = ['id', 'name', 'file', 'sizeBytes', 'minMemoryGB', 'capabilities', 'displayName', 'description']
    for (const m of entries()) {
      for (const k of FORBIDDEN) {
        expect(m, `清单条目 ${m.tier} 混入了档位元数据字段 ${k}`).not.toHaveProperty(k)
      }
    }
  })

  it('每个条目都指向档位表里真实存在的档位', () => {
    for (const m of entries()) {
      expect(getTierMeta(m.tier), `清单登记了档位表中不存在的档位 ${m.tier}`).not.toBeNull()
    }
  })

  it('没有重复登记的档位', () => {
    const ids = entries().map(m => m.tier)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('每个条目都必须有可用的下载地址', () => {
    for (const m of entries()) {
      expect(Array.isArray(m.urls)).toBe(true)
      expect(m.urls.length, `${m.tier} 没有下载源`).toBeGreaterThan(0)
      for (const u of m.urls) expect(u.startsWith('https://')).toBe(true)
    }
  })

  it('sha256 要么是 64 位小写十六进制，要么是 null —— 不编造', () => {
    for (const m of entries()) {
      if (m.sha256 === null) continue
      expect(m.sha256, `${m.tier} 的 sha256 格式不对`).toMatch(/^[0-9a-f]{64}$/)
    }
  })

  it('清单与档位表一致：登记 plus / strong / smart', () => {
    expect(entries().map(m => m.tier)).toEqual(['plus', 'strong', 'smart'])
  })
})

describe('选档兜底（不写死任何档位 id）', () => {
  const T = (id, installed, minMemoryGB = 0) => ({ id, installed, minMemoryGB })

  it('lowestInstalledTier 取数组里第一个已安装的（即最低档）', () => {
    expect(lowestInstalledTier([T('plus', false), T('strong', true)]).id).toBe('strong')
    expect(lowestInstalledTier([T('plus', true), T('strong', true)]).id).toBe('plus')
    expect(lowestInstalledTier([T('plus', false), T('strong', false)])).toBeNull()
  })

  it('resolveTier：期望档存在就用它', () => {
    expect(resolveTier('strong').id).toBe('strong')
  })

  it('resolveTier：期望档已失效时退到**已装档里最低的那档**，而不是某个写死的档位', () => {
    // 期望档失效时，退到已装档里最低的那档，而不是某个写死的档位。
    expect(resolveTier('standard', [T('plus', true, 8), T('strong', true, 16)]).id).toBe('plus')
  })

  it('resolveTier：连一个已装档都没有时退到档位表第一项（让加载走到可执行的报错上）', () => {
    expect(resolveTier(null, [T('plus', false), T('strong', false)]).id).toBe('plus')
    expect(resolveTier(null).id).toBe('plus')
  })

  it('内存门槛留了宽容量的余量（否则标称 16GB 的机器统统判不达标）', () => {
    // 16GB 机器 os.totalmem() 实际报 15.6~15.9，直接比 >= 16 会让界面弹出
    // "内存不足（需 16GB，本机 16GB）"这种自相矛盾的提示。
    expect(meetsMemory({ minMemoryGB: 16 }, 15.6)).toBe(true)
    expect(meetsMemory({ minMemoryGB: 16 }, 15.4)).toBe(false)
    expect(meetsMemory({ minMemoryGB: 8 }, 7.7)).toBe(true)
    expect(meetsMemory({ minMemoryGB: 8 }, 4)).toBe(false)
    expect(meetsMemory({ minMemoryGB: 0 }, 0)).toBe(true)
  })
})

/**
 * scanTiers 是"这个档位能不能用"的**唯一出口** —— llmEngine 的选档
 * （`scanned.find(t => t.id === pref && t.installed)`）、切档校验、删档后重新选档
 * 都读它。所以"文件在不在"不够，得是"文件是**完整的**那份"。
 *
 * 半截文件在真机上很常见：下载中断留下的残档、磁盘写满、杀软拦了一半。
 * 只看存在的后果是界面报"已就绪"，用户以为不用再下了 —— 真去用时加载失败，
 * 而那句报错里没有一个字提示"重新下载"。
 *
 * 正确体积靠 `truncateSync` 造（NTFS/APFS 上它是稀疏的，1ms 就到位，
 * 不会真写 470MB）。
 */
describe('scanTiers：体积对不上就不算已安装', () => {
  const tmpDirs = []
  const tmpDir = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-tscan-'))
    tmpDirs.push(d)
    return d
  }
  afterEach(() => {
    while (tmpDirs.length) {
      try { fs.rmSync(tmpDirs.pop(), { recursive: true, force: true }) } catch (_) { /* 让系统自己清 */ }
    }
  })

  /** 在 root/<tier.id>/<tier.file> 放一个指定体积的文件 */
  const put = (root, tier, size) => {
    const p = path.join(root, tier.id, tier.file)
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, 'x')
    if (size !== 1) fs.truncateSync(p, size)
    return p
  }

  it('半截文件（体积不符）不报 installed', () => {
    const lowest = TIERS[0]
    const root = tmpDir()
    put(root, lowest, lowest.sizeBytes - 12345)
    const since = scanTiers([root]).find(t => t.id === lowest.id)
    expect(since.installed).toBe(false)
    expect(since.installedPath).toBeNull()
    expect(since.installedSize).toBe(0)
  })

  it('体积相符才算已安装，并带上实际体积', () => {
    const lowest = TIERS[0]
    const root = tmpDir()
    const p = put(root, lowest, lowest.sizeBytes)
    const since = scanTiers([root]).find(t => t.id === lowest.id)
    expect(since.installed).toBe(true)
    expect(since.installedPath).toBe(p)
    expect(since.installedSize).toBe(lowest.sizeBytes)
  })

  it('前一个目录是残档时继续往后找，不把一个能用的档位报成未安装', () => {
    const lowest = TIERS[0]
    const bad = tmpDir()
    const good = tmpDir()
    put(bad, lowest, 1024)                        // 随包那份残了
    const goodPath = put(good, lowest, lowest.sizeBytes)  // 用户下载的那份是好的
    const since = scanTiers([bad, good]).find(t => t.id === lowest.id)
    expect(since.installed).toBe(true)
    expect(since.installedPath).toBe(goodPath)
  })

  it('一个文件都没有时全部报未安装（不是"列表为空"）', () => {
    const scanned = scanTiers([tmpDir()])
    expect(scanned).toHaveLength(TIERS.length)
    expect(scanned.every(t => t.installed === false)).toBe(true)
  })
})
