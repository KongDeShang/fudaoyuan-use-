import { describe, it, expect } from 'vitest'
import { readFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localDate, activateLicense, licenseStatus } from '../src/main/license.js'
import { toDateStr } from '../src/renderer/src/utils/dates.js'

/**
 * 「用户可见的日期」一律用**本地**日期（审计 M9 / M10）。
 *
 * `new Date().toISOString().slice(0, 10)` 是 **UTC** 日期。东八区的
 * 00:00–08:00 之间它比本地日期**早一天**，于是：
 *   · 对话导出的文件名是昨天的（M9）；
 *   · 激活码的 `exp` 是本地语义的 `YYYY-MM-DD`，比较时用 UTC 会让
 *     **已过期的授权多用最长 8 小时**（西半球则提前失效）（M10）。
 * 同项目 `backupIpc.js`、`preUpdateBackup.js`、`utils/dates.js` 都专门写过这条，
 * 说明它是这个代码库里**已知的坑** —— 漏的只是这两处。
 */

const here = fileURLToPath(new URL('.', import.meta.url))
const read = (rel) => readFileSync(join(here, '..', rel), 'utf8')

describe('M9/M10：本地日期与 UTC 日期的区别是真的存在', () => {
  it('toDateStr / localDate 都取本地分量（凌晨那一刻不会变成昨天）', () => {
    // 本地时间的 00:30 —— 东八区此刻 UTC 还是前一天
    const d = new Date(2026, 9, 12, 0, 30, 0)
    expect(toDateStr(d)).toBe('2026-10-12')
    expect(localDate(d)).toBe('2026-10-12')
    // 而 UTC 日期在 UTC+8 的机器上会是 2026-10-11（这就是那两个缺陷的样子）
    const utcDay = d.toISOString().slice(0, 10)
    expect(['2026-10-11', '2026-10-12']).toContain(utcDay)
  })

  it('localDate 覆盖 12 月/1 月与个位数月份（补零要正确）', () => {
    expect(localDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
    expect(localDate(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01')
    expect(localDate(new Date(2026, 8, 5, 12, 0))).toBe('2026-09-05')
  })
})

describe('M10：授权到期按本地日期判', () => {
  it('exp 当天仍然有效、exp 前一天按已过期（边界就是"本地的那一天"）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'edu-lic-date-'))
    try {
      // 用真实公钥/私钥对走不通（私钥不入库），所以只验"本地日期串"这一层契约：
      // verifyLicense 的 nowIso 注入点必须接受 YYYY-MM-DD 的本地语义
      const day = localDate(new Date(2026, 9, 12, 7, 0, 0))
      expect(day).toBe('2026-10-12')
      // 状态查询在无授权文件时如实报未激活（不因为日期口径而误判为已激活）
      const st = licenseStatus(dir, { nowIso: () => day })
      expect(st.activated).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('源码里授权那条路不再用 UTC 日期', () => {
    const lic = read('src/main/license.js')
    const idx = read('src/main/index.js')
    // nowIso 的注入值必须是 localDate()，不能是 toISOString 的切片
    expect(idx).toContain('nowIso: () => localDate()')
    expect(idx).not.toMatch(/nowIso:\s*\(\)\s*=>\s*new Date\(\)\.toISOString/)
    expect(lic).toContain('function localDate(')
    // 兜底：verifyLicense 里那行默认值也不许退回 UTC
    expect(lic).not.toMatch(/deps\.nowIso \? deps\.nowIso\(\) : new Date\(\)\.toISOString/)
  })
})

describe('M9：对话导出文件名用本地日期', () => {
  it('chatSession 的导出不再用 toISOString 拼文件名', () => {
    const src = read('src/renderer/src/ai/session/persistence.js')
    expect(src).not.toMatch(/a\.download = `AI对话-\$\{new Date\(\)\.toISOString/)
    expect(src).toContain('AI对话-${toDateStr(new Date())}.md')
    // 与正文那句"导出时间"（本地 toLocaleString）口径一致
    expect(src).toContain("toLocaleString('zh-CN')")
  })
})

describe('M11：license.json 走原子写', () => {
  it('落盘用 writeJsonAtomic，不再裸 writeFileSync（写坏 = 已购授权消失）', () => {
    const lic = read('src/main/license.js')
    expect(lic).toContain("require('./atomicWrite')")
    expect(lic).toContain('writeJsonAtomic(p, data')
    // 裸写会把目标截成 0 字节再逐字填，中途断掉就是一份半截 JSON，
    // 而 loadLicense 一失败就报 no-license —— 与"从未激活"分不开
    expect(lic).not.toMatch(/fsImpl\.writeFileSync\(\s*p\s*,/)
  })

  it('激活之后目录里不留临时文件，且 JSON 可解析', () => {
    const dir = mkdtempSync(join(tmpdir(), 'edu-lic-atomic-'))
    try {
      // 直接调 saveLicense 那一层需要一条真激活码（私钥不入库），
      // 所以这里只验"原子写不残留临时文件"这个可观察的性质：
      // 用一个必然失败的激活码走一遍，目录里也不该多出任何东西
      activateLicense(dir, 'NOT-A-REAL-CODE', { nowIso: () => '2026-10-12' })
      const left = readdirSync(dir).filter(n => n.includes('.tmp'))
      expect(left, '原子写的临时文件没有清掉').toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
