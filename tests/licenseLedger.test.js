import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  FILES, readLedger, appendLedger, chainCheck, foldLicenses,
  hashOf, stableStringify, isExpired, daysLeft
} from '../tools/license-console/lib/ledger.mjs'

/**
 * 授权台账：追加式 JSONL + 哈希链 + 折叠。
 *
 * 台账是审计的地基 —— 它要回答"这一枚码是谁什么时候签的、后来有没有被改过"。
 * 而它的信任来源不是"文件在我们手上"，而是**哈希链**：改写任何一条，
 * 后面的链条就对不上。这一组用例测的就是"它真的抓得住"。
 */

let dir
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'edu-ledger-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const issue = (lic, extra = {}) => ({
  t: 'issue', batch: 'B20260214-001', lic, kid: 'k1', tier: 'standard',
  exp: '2027-02-14', seat: 1, code: `CODE-${lic}`, actor: 'owner',
  at: '2026-02-14T10:00:00.000Z', ...extra
})

/** 读回原始行（用来手工篡改，模拟"有人改了台账"） */
const rawLines = (name) => readFileSync(path.join(dir, name), 'utf8').trim().split('\n')

describe('台账：追加与哈希链', () => {
  it('追加时自动补 prev 与 hash，且链自洽', () => {
    const written = appendLedger(dir, FILES.licenses, [issue('EW-1'), issue('EW-2')])
    expect(written).toHaveLength(2)
    expect(written[0].prev).toBe('')                       // 第一条没有前驱
    expect(written[1].prev).toBe(written[0].hash)          // 第二条接在第一条上
    expect(written.every(r => /^[0-9a-f]{64}$/.test(r.hash))).toBe(true)
    expect(chainCheck(dir, FILES.licenses).ok).toBe(true)
  })

  it('分两次追加也接得上（控制台是"签几笔、关掉、过几天再签"）', () => {
    appendLedger(dir, FILES.licenses, [issue('EW-1')])
    const second = appendLedger(dir, FILES.licenses, [issue('EW-2')])
    expect(chainCheck(dir, FILES.licenses).ok).toBe(true)
    const { records } = readLedger(dir, FILES.licenses)
    expect(records).toHaveLength(2)
    expect(second[0].prev).toBe(records[0].hash)
  })

  it('读回来的就是写进去的（除 prev/hash 外一字不差）', () => {
    const [w] = appendLedger(dir, FILES.licenses, [issue('EW-1', { note: '中文备注' })])
    const { records } = readLedger(dir, FILES.licenses)
    expect(records[0].lic).toBe('EW-1')
    expect(records[0].note).toBe('中文备注')
    expect(records[0].hash).toBe(w.hash)
  })
})

describe('台账：篡改必须被发现', () => {
  it('改一条的内容 → 报出"这一条被改过"', () => {
    appendLedger(dir, FILES.licenses, [issue('EW-1'), issue('EW-2'), issue('EW-3')])
    const lines = rawLines(FILES.licenses)
    const rec = JSON.parse(lines[1])
    rec.exp = '2099-12-31'                       // 把有效期往后改
    lines[1] = JSON.stringify(rec)
    writeFileSync(path.join(dir, FILES.licenses), lines.join('\n') + '\n', 'utf8')

    const r = chainCheck(dir, FILES.licenses)
    expect(r.ok).toBe(false)
    expect(r.brokenAt).toBe(2)
    expect(r.reason).toContain('hash')
  })

  it('删掉中间一条 → 报出"链在这里断了"', () => {
    appendLedger(dir, FILES.licenses, [issue('EW-1'), issue('EW-2'), issue('EW-3')])
    const lines = rawLines(FILES.licenses)
    lines.splice(1, 1)                            // 抽掉第二条
    writeFileSync(path.join(dir, FILES.licenses), lines.join('\n') + '\n', 'utf8')

    const r = chainCheck(dir, FILES.licenses)
    expect(r.ok).toBe(false)
    expect(r.brokenAt).toBe(2)
    expect(r.reason).toContain('prev')
  })

  it('把两条对调 → 一样抓得住', () => {
    appendLedger(dir, FILES.licenses, [issue('EW-1'), issue('EW-2')])
    const lines = rawLines(FILES.licenses)
    writeFileSync(path.join(dir, FILES.licenses), [lines[1], lines[0]].join('\n') + '\n', 'utf8')
    expect(chainCheck(dir, FILES.licenses).ok).toBe(false)
  })

  it('坏行：readLedger 报 corrupt，且**拒绝**再往上追加（免得把断点埋进历史中间）', () => {
    appendLedger(dir, FILES.licenses, [issue('EW-1')])
    const lines = rawLines(FILES.licenses)
    lines.push('{ 这不是 JSON')
    writeFileSync(path.join(dir, FILES.licenses), lines.join('\n') + '\n', 'utf8')

    const { corrupt } = readLedger(dir, FILES.licenses)
    expect(corrupt).toHaveLength(1)
    expect(corrupt[0].line).toBe(2)
    expect(() => appendLedger(dir, FILES.licenses, [issue('EW-2')])).toThrow(/损坏/)
    // 报出来的行号要指得准（不然修的人都不知道从哪看起）
    expect(chainCheck(dir, FILES.licenses).brokenAt).toBe(2)
  })

  it('空台账与不存在的文件都不算坏（全新开始）', () => {
    expect(readLedger(dir, FILES.licenses)).toEqual({ records: [], corrupt: [] })
    expect(chainCheck(dir, FILES.licenses).ok).toBe(true)
  })
})

describe('台账：稳定序列化（哈希不能随键序变）', () => {
  it('同样的内容、不同的键序 → 同一个哈希', () => {
    // 这条是哈希链的前提：如果哈希跟着插入顺序走，同一份数据换个构造路径
    // 就会算出不同的值，于是"校验失败"而其实谁都没改过 —— 假报警会让人不再相信它。
    expect(stableStringify({ a: 1, b: [2, { d: 4, c: 3 }] }))
      .toBe(stableStringify({ b: [2, { c: 3, d: 4 }], a: 1 }))
    expect(hashOf({ t: 'x', a: 1, b: 2 })).toBe(hashOf({ b: 2, a: 1, t: 'x' }))
  })

  it('hash 字段本身不参与哈希（否则永远算不出来）', () => {
    const rec = { t: 'x', a: 1 }
    expect(hashOf({ ...rec, hash: '随便什么' })).toBe(hashOf(rec))
  })
})

describe('台账：折叠成当前状态', () => {
  it('issue → renew → revoke 折叠出正确状态', () => {
    appendLedger(dir, FILES.licenses, [
      issue('EW-1'),
      { t: 'renew', lic: 'EW-1', oldExp: '2027-02-14', newExp: '2028-02-14', code: 'CODE-NEW', at: '2027-01-20T00:00:00.000Z' },
      { t: 'revoke', lic: 'EW-1', reason: '退款', at: '2027-03-01T00:00:00.000Z' }
    ])
    const { state, unknown } = foldLicenses(readLedger(dir, FILES.licenses).records)
    const s = state.get('EW-1')
    expect(s.exp).toBe('2028-02-14')          // 续期改的是 exp
    expect(s.code).toBe('CODE-NEW')           // 码也换成新的
    expect(s.revokedAt).toBe('2027-03-01T00:00:00.000Z')
    expect(s.revokedReason).toBe('退款')
    expect(s.tier).toBe('standard')           // 档位不变
    expect(unknown).toEqual([])
  })

  it('续期/作废指向不存在的 lic 时安静跳过（不凭空造一条）', () => {
    appendLedger(dir, FILES.licenses, [
      { t: 'renew', lic: 'EW-无此人', newExp: '2028-01-01', code: 'X', at: 'a' }
    ])
    const { state } = foldLicenses(readLedger(dir, FILES.licenses).records)
    expect(state.size).toBe(0)
  })

  it('不认识的事件类型被跳过但**计入 unknown**（将来加新事件时旧代码不会用错）', () => {
    const { state, unknown } = foldLicenses([issue('EW-1'), { t: '将来才有的类型', lic: 'EW-1' }])
    expect(state.size).toBe(1)
    expect(unknown).toEqual(['将来才有的类型'])
  })
})

describe('台账：有效期口径（与 license.js 同一条：按自然日比字符串）', () => {
  it('isExpired 以自然日为准', () => {
    expect(isExpired('2026-02-13', '2026-02-14')).toBe(true)
    expect(isExpired('2026-02-14', '2026-02-14')).toBe(false) // 当天仍有效
    expect(isExpired('2026-02-15', '2026-02-14')).toBe(false)
  })

  it('daysLeft 给的是自然日差，能用来做"该续费了"的看板', () => {
    expect(daysLeft('2026-03-01', '2026-02-14')).toBe(15)
    expect(daysLeft('2026-02-14', '2026-02-14')).toBe(0)
    expect(daysLeft('2026-01-01', '2026-02-14')).toBeLessThan(0)
    expect(daysLeft('不是日期', '2026-02-14')).toBe(null)
  })
})
