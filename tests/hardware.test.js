import { describe, it, expect } from 'vitest'
import { computeRecommendation } from '../src/main/hardware'

/**
 * 2.4 硬件检测 → 档位推荐（纯函数，可复算）
 *
 * 评分口径：内存（权重最高）+ 磁盘可用(≤100GB)×0.3 + CPU 线程(≤16)×0.5 + 独立 GPU 加分 3。
 * 阈值：<16 → light；16~39 → plus；≥40 → strong。
 */
describe('computeRecommendation（2.4 档位推荐）', () => {
  it('8GB 内存、磁盘 40GB、4 线程、无 GPU → 增强档（3B）', () => {
    const r = computeRecommendation({ totalMemGB: 8, freeDiskGB: 40, cores: 4, gpuAccel: false })
    // 8 + 12 + 2 = 22 → plus
    expect(r.tierId).toBe('plus')
    expect(r.reasons.some(x => x.includes('内存 8GB'))).toBe(true)
  })

  it('4GB 内存、磁盘 10GB、2 线程 → 轻量档（0.5B 随包内置）', () => {
    const r = computeRecommendation({ totalMemGB: 4, freeDiskGB: 10, cores: 2, gpuAccel: false })
    // 4 + 3 + 1 = 8 < 16
    expect(r.tierId).toBe('light')
  })

  it('32GB 内存、磁盘 100GB、8 线程、独立 GPU → 强力档（7B）', () => {
    const r = computeRecommendation({ totalMemGB: 32, freeDiskGB: 120, cores: 8, gpuAccel: true })
    // 32 + 30 + 4 + 3 = 69 ≥ 40
    expect(r.tierId).toBe('strong')
    expect(r.reasons.some(x => x.includes('独立 GPU'))).toBe(true)
  })

  it('16GB 内存、磁盘 60GB、8 线程、无 GPU → 增强档（3B）', () => {
    const r = computeRecommendation({ totalMemGB: 16, freeDiskGB: 60, cores: 8, gpuAccel: false })
    // 16 + 18 + 4 = 38 < 40
    expect(r.tierId).toBe('plus')
  })

  it('无 GPU 且有集显列表时给出 CPU 推理提示', () => {
    const r = computeRecommendation({ totalMemGB: 16, freeDiskGB: 60, cores: 8, gpuAccel: false, gpus: ['Intel UHD Graphics'] })
    expect(r.reasons.some(x => x.includes('CPU 推理'))).toBe(true)
  })

  it('缺失字段按 0 处理，不崩溃（采集失败降级）', () => {
    const r = computeRecommendation({})
    expect(['light', 'plus', 'strong']).toContain(r.tierId)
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
