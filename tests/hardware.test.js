import { describe, it, expect } from 'vitest'
import { computeRecommendation } from '../src/main/hardware'

/**
 * 2.4 硬件检测 → 档位推荐（纯函数，可复算）
 *
 * 评分口径：内存（权重最高）+ 磁盘可用(≤100GB)×0.3 + CPU 线程(≤16)×0.5 + 独立 GPU 加分 3。
 * 阈值：<40 → plus；≥40 → strong；内存低于 8GB → 无可用本地模型。
 */
describe('computeRecommendation（2.4 档位推荐）', () => {
  it('8GB 内存、磁盘 40GB、4 线程、无 GPU → 增强档（3B）', () => {
    const r = computeRecommendation({ totalMemGB: 8, freeDiskGB: 40, cores: 4, gpuAccel: false })
    // 8 + 12 + 2 = 22 → plus
    expect(r.tierId).toBe('plus')
    expect(r.reasons.some(x => x.includes('内存 8GB'))).toBe(true)
  })

  it('4GB 内存 → 无可用本地模型（不再用 0.5B 兜底）', () => {
    const r = computeRecommendation({ totalMemGB: 4, freeDiskGB: 10, cores: 2, gpuAccel: false })
    expect(r.tierId).toBeNull()
    expect(r.unsupported).toBe(true)
    expect(r.reasons.some(x => x.includes('低于本地模型最低要求'))).toBe(true)
  })

  it('32GB 内存、磁盘 100GB、8 线程、独立 GPU → 强力档（8B）', () => {
    const r = computeRecommendation({ totalMemGB: 32, freeDiskGB: 120, cores: 8, gpuAccel: true })
    // 32 + 30 + 4 + 3 = 69 ≥ 40
    expect(r.tierId).toBe('strong')
    expect(r.reasons.some(x => x.includes('独立 GPU'))).toBe(true)
  })

  it('16GB 内存、磁盘 60GB、8 线程、无 GPU → 增强档（4B）', () => {
    const r = computeRecommendation({ totalMemGB: 16, freeDiskGB: 60, cores: 8, gpuAccel: false })
    // 16 + 18 + 4 = 38 < 40
    expect(r.tierId).toBe('plus')
  })

  /**
   * 加分项**不能越级**（审计 S2 的连带修复）。
   *
   * 磁盘(≤30) + 核数(≤8) + GPU(3) = 41 分，**独自就越过了 40 分的强力档线** ——
   * 不设内存上限时，"4GB 内存 + 200GB 磁盘 + 32 线程 + 独显"会被推荐去下 4.68GB 的
   * 8B 模型，而那台机器连它的内存门槛（16GB）都够不着。
   */
  it('磁盘/核数/GPU 的加分不能把内存不够的机器推上高档', () => {
    const r = computeRecommendation({ totalMemGB: 4, freeDiskGB: 200, cores: 32, gpuAccel: true })
    // 评分 4 + 30 + 8 + 3 = 45 ≥ 40，但内存低于最低档门槛
    expect(r.score).toBeGreaterThanOrEqual(40)
    expect(r.tierId).toBeNull()
    expect(r.unsupported).toBe(true)
  })

  it('8GB 内存无论磁盘多大都停在增强档（那台机器装不下 8B 的门槛）', () => {
    const r = computeRecommendation({ totalMemGB: 8, freeDiskGB: 500, cores: 16, gpuAccel: true })
    expect(r.tierId).toBe('plus')
  })

  /**
   * S2 修好之后的一个**行为变化**，在这里明着钉住（不是意外）：
   * 磁盘读数不再恒为 0 之后，16GB 机器只要 C 盘空得够多，就会（按既定评分口径）
   * 达到强力档线 —— 因为 8B 的内存门槛本来就是 16GB（见 ModelRegistry.TIERS）。
   * 若产品上决定"16GB 只给 4B"，该改的是门槛或磁盘权重，不是再把读数打回 0。
   */
  it('16GB + 大磁盘 → 强力档（内存达得到 8B 的门槛，磁盘项如实计入）', () => {
    const r = computeRecommendation({ totalMemGB: 16, freeDiskGB: 100, cores: 8, gpuAccel: false })
    // 16 + 30 + 4 = 50 ≥ 40
    expect(r.tierId).toBe('strong')
    expect(r.reasons.some(x => x.includes('磁盘可用 100GB'))).toBe(true)
  })

  it('无 GPU 且有集显列表时给出 GPU 情况说明（2026-11-03 起不再断言"纯 CPU"——后端由引擎自动选择）', () => {
    const r = computeRecommendation({ totalMemGB: 16, freeDiskGB: 60, cores: 8, gpuAccel: false, gpus: ['Intel UHD Graphics'] })
    expect(r.reasons.some(x => x.includes('独立 GPU') || x.includes('集成显卡'))).toBe(true)
  })

  it('缺失字段按 0 处理，不崩溃（采集失败降级）', () => {
    const r = computeRecommendation({})
    expect(r.tierId).toBeNull()
    expect(r.unsupported).toBe(true)
    expect(typeof r.score).toBe('number')
  })
})

describe('hardware:scan 的 IPC 信任校验', () => {
  it('assertTrusted 收到的是 event 本身，不是 event.sender', async () => {
    // 回归：这里原写作 assertTrusted(event.sender)。trust.js 读的是
    // event.senderFrame.url / event.sender.getURL()，而 WebContents 两者都没有
    // → url 取到 '' → 恒判不可信 → 硬件检测 100% 抛「拒绝来自不可信来源」。
    const { registerHardwareIpc } = await import('../src/main/hardwareIpc.js')
    let seen
    const handlers = {}
    registerHardwareIpc({
      ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
      // 记录参数后抛错，避免真的去跑 powershell/wmic 采集
      assertTrusted: (arg) => { seen = arg; throw new Error('stop') }
    })
    const event = { sender: { id: 1 }, senderFrame: { url: 'file:///app/index.html' } }
    await expect(handlers['hardware:scan'](event)).rejects.toThrow('stop')
    expect(seen).toBe(event)
    // 必须是"带来源信息的 event"，否则 trust 判定永远拿不到 url
    expect(seen.senderFrame && seen.senderFrame.url).toBeTruthy()
  })
})
