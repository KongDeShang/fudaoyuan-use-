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
  it('三档俱全，且不含已删除的 standard', () => {
    expect(TIERS.map(t => t.id)).toEqual(['light', 'plus', 'strong'])
    expect(getTierMeta('standard')).toBeNull()
  })

  it('**顺序必须是由低到高** —— 兜底取最低档依赖它', () => {
    // lowestInstalledTier / autoSelectTier 的兜底都写成"数组里第一个已安装的即最低档"，
    // 只有顺序单调不减时才成立。打乱顺序不会报错，只会静默选错档位。
    const mems = TIERS.map(t => t.minMemoryGB)
    expect(mems).toEqual([...mems].sort((a, b) => a - b))
    const sizes = TIERS.map(t => t.sizeBytes)
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b))
  })

  it('3B / 7B 的实测体积与内存门槛（第 2 批的决定，改这里要先改计划）', () => {
    expect(getTierMeta('plus')).toMatchObject({
      file: 'Qwen2.5-3B-Instruct-Q4_K_M.gguf',
      sizeBytes: 1929903264,
      minMemoryGB: 8,
      contextSize: 2048,
      temperature: 0.3,
      maxTokens: 384
    })
    expect(getTierMeta('strong')).toMatchObject({
      file: 'Qwen2.5-7B-Instruct-Q4_K_M.gguf',
      sizeBytes: 4683074240,
      minMemoryGB: 16,
      contextSize: 4096,
      temperature: 0.3,
      maxTokens: 512
    })
  })

  it('capabilities 的档位归属：light 只有 narrate，plus/strong 另带 plan', () => {
    const light = TIERS.find(t => t.id === 'light')
    expect(light.capabilities).toEqual(['narrate'])
    // plan 由 utils/ai/planning.js 接线（提示词/解析/对账/校验/执行/确认卡），
    // 3B/7B 上下文足够承载结构化规划，故声明；0.5B 只有 1024 上下文，不声明。
    //
    // narrate 只是**档位归属**的正确性：叙述层今天在渲染层没有调用点
    // （见 utils/ai/narrate.js 顶部），所以界面把它标为"（预留）"。
    // 断言的是注册表怎么写，不是"这项已经在跑"。
    for (const t of TIERS) {
      if (t.id === 'light') continue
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

  it('0.5B 必须留在清单里 —— 在线包不带模型，这是唯一的获取途径', () => {
    // electron-builder.online.yml 刻意没有 extraResources，在线装的用户手上一个模型都没有。
    // 把 light 从清单里删掉，等于让在线装的用户永远只能用"文件不存在"的报错。
    expect(entries().map(m => m.tier)).toContain('light')
  })
})

describe('选档兜底（不再写死 light）', () => {
  const T = (id, installed, minMemoryGB = 0) => ({ id, installed, minMemoryGB })

  it('lowestInstalledTier 取数组里第一个已安装的（即最低档）', () => {
    expect(lowestInstalledTier([T('light', false), T('plus', true), T('strong', true)]).id).toBe('plus')
    expect(lowestInstalledTier([T('light', true), T('plus', true)]).id).toBe('light')
    expect(lowestInstalledTier([T('light', false), T('plus', false)])).toBeNull()
  })

  it('resolveTier：期望档存在就用它', () => {
    expect(resolveTier('strong').id).toBe('strong')
  })

  it('resolveTier：期望档已失效时退到**已装档里最低的那档**，而不是某个写死的档位', () => {
    // 原实现是 getTierMeta(id) || getTierMeta('light')：后者一旦被删就返回 null，
    // 紧接着调用方取 .id 直接 TypeError。这里锁住"不写死"这条。
    expect(resolveTier('standard', [T('light', false, 0), T('plus', true, 8)]).id).toBe('plus')
  })

  it('resolveTier：连一个已装档都没有时退到档位表第一项（让加载走到可执行的报错上）', () => {
    expect(resolveTier(null, [T('light', false), T('plus', false)]).id).toBe('light')
    expect(resolveTier(null).id).toBe('light')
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
    const light = TIERS[0]
    const root = tmpDir()
    put(root, light, light.sizeBytes - 12345)
    const since = scanTiers([root]).find(t => t.id === light.id)
    expect(since.installed).toBe(false)
    expect(since.installedPath).toBeNull()
    expect(since.installedSize).toBe(0)
  })

  it('体积相符才算已安装，并带上实际体积', () => {
    const light = TIERS[0]
    const root = tmpDir()
    const p = put(root, light, light.sizeBytes)
    const since = scanTiers([root]).find(t => t.id === light.id)
    expect(since.installed).toBe(true)
    expect(since.installedPath).toBe(p)
    expect(since.installedSize).toBe(light.sizeBytes)
  })

  it('前一个目录是残档时继续往后找，不把一个能用的档位报成未安装', () => {
    const light = TIERS[0]
    const bad = tmpDir()
    const good = tmpDir()
    put(bad, light, 1024)                        // 随包那份残了
    const goodPath = put(good, light, light.sizeBytes)  // 用户下载的那份是好的
    const since = scanTiers([bad, good]).find(t => t.id === light.id)
    expect(since.installed).toBe(true)
    expect(since.installedPath).toBe(goodPath)
  })

  it('一个文件都没有时全部报未安装（不是"列表为空"）', () => {
    const scanned = scanTiers([tmpDir()])
    expect(scanned).toHaveLength(TIERS.length)
    expect(scanned.every(t => t.installed === false)).toBe(true)
  })
})
