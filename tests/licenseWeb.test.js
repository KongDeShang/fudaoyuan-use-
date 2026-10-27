// @vitest-environment node
/**
 * 密钥签发工作台 · 单测（api.mjs 纯逻辑 + server.mjs CSRF 集成）。
 * 全部使用临时台账目录（mkdtemp），绝不触碰真实台账。
 * 签发相关用例仅在本地密钥配对时运行（skipIf），CI/干净 clone 无私钥则跳过。
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { mkdtempSync } from 'node:fs'

import {
  apiHealth, apiMeta, apiKeys, apiSummary, apiListCustomers, apiAddCustomer,
  apiListOrders, apiAddOrder, apiListLicenses, apiIssue, apiRenew,
  apiRevoke, apiNote, apiActivity, apiBackup, apiExport
} from '../tools/license-web/api.mjs'
import { verifyCode, keyInfo, decodePayload } from '../tools/license-console/lib/signCore.mjs'
import { readLedger, chainCheck, foldLicenses, FILES } from '../tools/license-console/lib/ledger.mjs'
import { createApp } from '../tools/license-web/server.mjs'

let tmpDir, ctx

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'license-web-test-'))
  ctx = { ledgerDir: tmpDir }
})

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

const paired = keyInfo().pairing === 'ok'

/** 便捷：折叠 licenses 当前状态（Map） */
function foldedState() {
  const { records } = readLedger(ctx.ledgerDir, FILES.licenses)
  return foldLicenses(records).state
}

function licCount() {
  return readLedger(ctx.ledgerDir, FILES.licenses).records.length
}

function addDays(n) {
  return new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
}

/* ────────────────────────── 基础与业务 ────────────────────────── */

describe('api 基础', () => {
  it('health 返回台账目录', () => {
    const r = apiHealth(ctx)
    expect(r.ok).toBe(true)
    expect(r.ledgerDir).toBe(tmpDir)
  })

  it('meta：档位与产品清单由签发内核下发（两档收敛 + 辅导员/班委）', () => {
    const r = apiMeta()
    expect(r.ok).toBe(true)
    expect(r.tiers.map(t => t.id)).toEqual(['basic', 'standard'])
    expect(r.tiers.map(t => t.name)).toEqual(['基础版', '标准版'])
    // 基础版永久免费：清单里保留（验签要认），但不可签发
    expect(r.tiers.filter(t => t.signable).map(t => t.id)).toEqual(['standard'])
    expect(r.products.map(p => p.id)).toEqual(['counselor', 'cadre'])
    expect(r.products.map(p => p.name)).toEqual(['辅导员端', '班委端'])
  })

  it('初始 summary：零码、零客户、链完整', () => {
    const r = apiSummary(ctx)
    expect(r.ok).toBe(true)
    expect(r.counts.total).toBe(0)
    expect(r.customers).toBe(0)
    expect(r.orders).toBe(0)
    for (const name of Object.values(FILES)) expect(r.chain[name].ok).toBe(true)
  })

  it('keys 只返回指纹（无私钥内容）', () => {
    const r = apiKeys(ctx)
    expect(r.ok).toBe(true)
    expect(r.keys).not.toHaveProperty('privateKey')
    expect(r.keys).not.toHaveProperty('privatePem')
    expect(typeof r.keys.publicFingerprint).toBe('string')
  })

  it('添加客户与订单：编号自动递增、可回读', () => {
    const c = apiAddCustomer(ctx, { name: '测试客户', contact: '微信:test' })
    expect(c.ok).toBe(true)
    expect(c.id).toBe('C-001')
    const o = apiAddOrder(ctx, { customerId: 'C-001', tier: 'standard', seats: 30, amount: 3000 })
    expect(o.ok).toBe(true)
    expect(o.id).toBe('O-001')

    const cs = apiListCustomers(ctx)
    expect(cs.list).toHaveLength(1)
    expect(cs.list[0].name).toBe('测试客户')
    const os = apiListOrders(ctx)
    expect(os.list).toHaveLength(1)
    expect(os.list[0].tier).toBe('standard')
    expect(os.list[0].amount).toBe(3000)
  })

  it('客户名称为空 → BAD_ARGS', () => {
    expect(() => apiAddCustomer(ctx, { name: '  ' })).toThrowError(/不能为空/)
  })

  it('订单必须关联客户 → BAD_ARGS', () => {
    expect(() => apiAddOrder(ctx, { tier: 'standard' })).toThrowError(/必须关联客户/)
  })
})

/* ────────────────────────── 签发（需私钥配对） ────────────────────────── */

describe.skipIf(!paired)('签发与台账', () => {
  it('签发 3 枚：逐枚验签通过、批号一致、台账 3 条、客户订单落库', () => {
    const r = apiIssue(ctx, {
      tier: 'standard', exp: '2027-12-31', count: 3,
      customerId: 'C-001', orderId: 'O-001'
    })
    expect(r.ok).toBe(true)
    expect(r.codes).toHaveLength(3)
    expect(r.verified).toBe(true)
    expect(r.batch).toMatch(/^B\d{8}-\d{3}$/)

    for (const code of r.codes) {
      const v = verifyCode(code)
      expect(v.ok).toBe(true)
    }

    const { records } = readLedger(ctx.ledgerDir, FILES.licenses)
    const issues = records.filter(r => r.t === 'issue')
    expect(issues).toHaveLength(3)
    for (const ev of issues) {
      expect(ev.batch).toBe(r.batch)
      expect(ev.customerId).toBe('C-001')
      expect(ev.orderId).toBe('O-001')
      expect(ev.actor).toBe('web')
    }

    // CLI 同源：折叠后能看到这批
    const state = foldedState()
    expect(state.size).toBe(3)
  })

  it('产品（角色）：班委码在载荷/台账/筛选三处一致；非法产品拒绝且不落库', () => {
    const iso = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-product-'))
    const c = { ledgerDir: iso }
    try {
      const r = apiIssue(c, { product: 'cadre', tier: 'standard', exp: '2027-12-31', count: 1, buyer: '一班班长' })
      expect(r.product).toBe('cadre')
      expect(r.firstPayload.product).toBe('cadre')
      expect(readLedger(iso, FILES.licenses).records[0].product).toBe('cadre')

      const cadreRows = apiListLicenses(c, { product: 'cadre' }).list
      expect(cadreRows).toHaveLength(1)
      expect(cadreRows[0].product).toBe('cadre')
      expect(apiListLicenses(c, { product: 'counselor' }).list).toHaveLength(0)

      expect(() => apiIssue(c, { product: 'teacher', tier: 'standard', exp: '2027-12-31', count: 1 }))
        .toThrowError(/产品非法/)
      expect(readLedger(iso, FILES.licenses).records).toHaveLength(1)
    } finally {
      fs.rmSync(iso, { recursive: true, force: true })
    }
  })

  it('续期继承产品：班委码续期后仍是班委码（不回落成辅导员端）', () => {
    const iso = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-renew-product-'))
    const c = { ledgerDir: iso }
    try {
      const issued = apiIssue(c, { product: 'cadre', tier: 'standard', exp: '2027-12-31', count: 1 })
      const lic = issued.firstPayload.lic
      const r = apiRenew(c, { lic, exp: '2028-06-30' })
      expect(r.product).toBe('cadre')
      expect(verifyCode(r.code).ok).toBe(true)
      expect(decodePayload(r.code).product).toBe('cadre')
      const { state } = foldLicenses(readLedger(iso, FILES.licenses).records)
      expect(state.get(lic).product).toBe('cadre')
    } finally {
      fs.rmSync(iso, { recursive: true, force: true })
    }
  })

  it('订单档位与签发档位不一致 → 拒绝，台账零写入', () => {
    const before = licCount()
    apiAddOrder(ctx, { customerId: 'C-001', tier: 'standard', seats: 1 })
    expect(() => apiIssue(ctx, { tier: 'basic', exp: '2027-12-31', count: 1, orderId: 'O-002' }))
      .toThrowError(/档位是 standard/)
    expect(licCount()).toBe(before)
  })

  it('非法档位 → BAD_ARGS，台账零写入', () => {
    const before = licCount()
    expect(() => apiIssue(ctx, { tier: 'ultra', exp: '2027-12-31', count: 1 }))
      .toThrowError(/档位非法/)
    expect(licCount()).toBe(before)
  })

  it('网页不签基础版：不激活就是基础版（永久免费），签了反而把试用中的标准版降级', () => {
    const before = licCount()
    expect(() => apiIssue(ctx, { tier: 'basic', exp: '2027-12-31', count: 1 }))
      .toThrowError(/基础版永久免费/)
    expect(licCount()).toBe(before)
  })

  it('数量超上限(>200) → 拒绝', () => {
    expect(() => apiIssue(ctx, { tier: 'standard', exp: '2027-12-31', count: 201 }))
      .toThrowError(/一次最多签 200/)
  })

  it('到期格式错或早于今天 → 拒绝', () => {
    expect(() => apiIssue(ctx, { tier: 'standard', exp: '2027/12/31', count: 1 }))
      .toThrowError(/YYYY-MM-DD/)
    expect(() => apiIssue(ctx, { tier: 'standard', exp: '2020-01-01', count: 1 }))
      .toThrowError(/早于今天/)
  })

  it('购买人字段：buyer 写入 customerId（web 简化表单路径，独立目录不污染共享 ctx）', () => {
    const iso = mkdtempSync(path.join(os.tmpdir(), 'lw-buyer-'))
    const myCtx = { ledgerDir: iso }
    const r = apiIssue(myCtx, { tier: 'standard', exp: '2027-12-31', count: 1, buyer: '机械学院 苏老师', note: '种子期' })
    expect(r.ok).toBe(true)
    const { records } = readLedger(myCtx.ledgerDir, FILES.licenses)
    const ev = records.filter(x => x.t === 'issue').pop()
    expect(ev.customerId).toBe('机械学院 苏老师')
    expect(ev.note).toBe('种子期')
    expect(ev.orderId).toBe('')
  })

  it('筛选：status / tier / customer / 码前缀', () => {
    // 上面已签 3 枚 standard / C-001 / exp 2027（active）
    const all = apiListLicenses(ctx)
    expect(all.list).toHaveLength(3)
    expect(apiListLicenses(ctx, { status: 'active' }).list).toHaveLength(3)
    expect(apiListLicenses(ctx, { tier: 'standard' }).list).toHaveLength(3)
    expect(apiListLicenses(ctx, { customer: 'C-001' }).list).toHaveLength(3)
    const lic = all.list[0].lic
    expect(apiListLicenses(ctx, { q: lic.slice(0, 6) }).list.length).toBeGreaterThanOrEqual(1)
  })

  it('快到期标记：exp 在 30 天内 → status=expiring', () => {
    apiIssue(ctx, { tier: 'standard', exp: addDays(10), count: 1 })
    const expiring = apiListLicenses(ctx, { status: 'expiring' }).list
    expect(expiring).toHaveLength(1)
    expect(expiring[0].daysLeft).toBeLessThanOrEqual(30)
  })

  it('续期：exp 更新、换新码、记录 renewedAt', () => {
    const before = foldedState()
    const lic = [...before.keys()][0]
    const r = apiRenew(ctx, { lic, exp: '2028-06-30' })
    expect(r.ok).toBe(true)
    expect(r.newExp).toBe('2028-06-30')
    expect(r.code).not.toBe(before.get(lic).code)

    const s = foldedState().get(lic)
    expect(s.exp).toBe('2028-06-30')
    expect(s.renewedAt).toBeTruthy()
  })

  it('作废：标记 revokedAt/reason；作废后不可续期', () => {
    const state = foldedState()
    const lic = [...state.keys()][0]
    expect(() => apiRevoke(ctx, { lic })).toThrowError(/必须填写原因/)
    const r = apiRevoke(ctx, { lic, reason: '退款测试' })
    expect(r.ok).toBe(true)

    const s = foldedState().get(lic)
    expect(s.revokedAt).toBeTruthy()
    expect(s.revokedReason).toBe('退款测试')

    expect(() => apiRenew(ctx, { lic, exp: '2028-06-30' })).toThrowError(/已作废/)
    expect(() => apiRevoke(ctx, { lic, reason: '再来一次' })).toThrowError(/已经作废/)
  })

  it('备注更新：apiNote 追加事件不改写历史、折叠取最新（独立目录）', () => {
    const iso = mkdtempSync(path.join(os.tmpdir(), 'lw-note-'))
    const myCtx = { ledgerDir: iso }
    const issued = apiIssue(myCtx, { tier: 'standard', exp: '2027-12-31', count: 1, buyer: '苏老师', note: '旧备注' })
    const lic = issued.firstPayload.lic

    const r = apiNote(myCtx, { lic, note: '新备注：2026 秋季学期' })
    expect(r.ok).toBe(true)
    expect(r.note).toBe('新备注：2026 秋季学期')

    // 折叠后取最新备注
    const row = apiListLicenses(myCtx).list.find(x => x.lic === lic)
    expect(row.note).toBe('新备注：2026 秋季学期')

    // 事件流：note 是独立追加事件，issue 记录原样保留
    const { records } = readLedger(myCtx.ledgerDir, FILES.licenses)
    const issueEv = records.find(x => x.t === 'issue' && x.lic === lic)
    expect(issueEv.note).toBe('旧备注')
    expect(records.some(x => x.t === 'note' && x.lic === lic && x.note === '新备注：2026 秋季学期')).toBe(true)

    // 哈希链完整
    expect(chainCheck(myCtx.ledgerDir, FILES.licenses).ok).toBe(true)

    // 不存在的码 → NOT_FOUND
    expect(() => apiNote(myCtx, { lic: 'EW-NOTEXIST', note: 'x' })).toThrowError(/不存在/)
    // 空备注 → BAD_ARGS
    expect(() => apiNote(myCtx, { lic, note: '  ' })).toThrowError(/不能为空/)
  })

  it('永久激活码：exp=9999-12-31 正常签发、折叠状态 active、daysLeft 巨大', () => {
    const iso = mkdtempSync(path.join(os.tmpdir(), 'lw-perm-'))
    const myCtx = { ledgerDir: iso }
    const r = apiIssue(myCtx, { tier: 'standard', exp: '9999-12-31', count: 1, buyer: '永久客户' })
    expect(r.ok).toBe(true)
    const lic = r.firstPayload.lic
    const row = apiListLicenses(myCtx).list.find(x => x.lic === lic)
    expect(row.exp).toBe('9999-12-31')
    expect(row.status).toBe('active')
    expect(row.daysLeft).toBeGreaterThan(36500)
  })

  it('搜索 q：匹配授权编号 / 购买人 / 备注（不区分大小写）', () => {
    const iso = mkdtempSync(path.join(os.tmpdir(), 'lw-search-'))
    const myCtx = { ledgerDir: iso }
    apiIssue(myCtx, { tier: 'standard', exp: '2027-12-31', count: 1, buyer: '机械学院 苏老师', note: '2026 春季学期' })
    const lic = apiListLicenses(myCtx).list[0].lic

    // 按购买人搜（输入"苏老师"也能找到）
    expect(apiListLicenses(myCtx, { q: '苏老师' }).list).toHaveLength(1)
    // 按备注搜
    expect(apiListLicenses(myCtx, { q: '春季学期' }).list).toHaveLength(1)
    // 按编号前缀搜（原能力保留）
    expect(apiListLicenses(myCtx, { q: lic.slice(0, 6) }).list.length).toBeGreaterThanOrEqual(1)
    // 大小写不敏感（码是十六进制大写）
    expect(apiListLicenses(myCtx, { q: lic.toLowerCase().slice(0, 6) }).list.length).toBeGreaterThanOrEqual(1)
    // 搜不到返回空
    expect(apiListLicenses(myCtx, { q: '不存在的名字' }).list).toHaveLength(0)
  })

  it('台账损坏 → 所有写操作拒绝（LEDGER_CORRUPT，独立目录不污染其他用例）', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'license-web-corrupt-'))
    try {
      const c = { ledgerDir: dir }
      const issued = apiIssue(c, { tier: 'standard', exp: '2027-12-31', count: 1 }) // 先签一枚，链成立
      const lic = issued.firstPayload.lic
      fs.appendFileSync(path.join(dir, FILES.licenses), '{broken-json\n', 'utf8')
      expect(() => apiIssue(c, { tier: 'standard', exp: '2027-12-31', count: 1 }))
        .toThrowError(/哈希链断了|读不出来/)
      expect(() => apiRenew(c, { lic, exp: '2028-01-01' }))
        .toThrowError(/哈希链断了|读不出来/)
      expect(() => apiAddCustomer(c, { name: '不该写进去' }))
        .toThrowError(/哈希链断了|读不出来/)
      // 只读操作不受影响
      expect(apiListLicenses(c).ok).toBe(true)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('导出 CSV：带 BOM、表头正确、公式前缀净化', () => {
    // note 以 "=" 开头（公式注入模拟）
    apiIssue(ctx, { tier: 'standard', exp: '2027-12-31', count: 1, note: '=1+1' })
    const r = apiExport(ctx, { format: 'csv' })
    expect(r.ok).toBe(true)
    expect(r.csv.startsWith('\uFEFF')).toBe(true)
    const lines = r.csv.replace(/^\uFEFF/, '').split('\n')
    expect(lines[0]).toContain('lic,tier,product,exp')
    expect(r.csv).toContain("'=1+1")
  })

  it('导出 JSON：形状正确', () => {
    const r = apiExport(ctx, { format: 'json' })
    expect(r.ok).toBe(true)
    expect(Array.isArray(r.list)).toBe(true)
    expect(r.list[0]).toHaveProperty('lic')
    expect(r.list[0]).toHaveProperty('status')
  })

  it('activity：四类事件按时间倒序、含审计字段', () => {
    const r = apiActivity(ctx, {})
    expect(r.ok).toBe(true)
    expect(r.list.length).toBeGreaterThan(0)
    const times = r.list.map(x => x.at)
    const sorted = [...times].sort((a, b) => String(b).localeCompare(String(a)))
    expect(times).toEqual(sorted)
    for (const ev of r.list) expect(ev).toHaveProperty('t')
  })

  it('backup：四份台账 + 链状态', () => {
    const r = apiBackup(ctx)
    expect(r.ok).toBe(true)
    for (const name of Object.values(FILES)) {
      expect(Array.isArray(r.files[name])).toBe(true)
      expect(r.chain[name].ok).toBe(true)
    }
  })

  it('summary 聚合计数正确', () => {
    const r = apiSummary(ctx)
    // total = 折叠后的状态行数（每枚码一行；renew/revoke 是事件不增加行数）
    expect(r.counts.total).toBe(apiListLicenses(ctx).list.length)
    expect(r.customers).toBe(1)
    expect(r.orders).toBe(2)
    expect(r.lastIssueAt).toBeTruthy()
  })
})

/* ────────────────────────── server 集成（CSRF 防护） ────────────────────────── */

describe('server CSRF 防护', () => {
  let server, base

  beforeAll(async () => {
    server = http.createServer(createApp(tmpDir))
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    base = `http://127.0.0.1:${server.address().port}`
  })

  afterAll(() => new Promise((r) => server.close(r)))

  it('无 X-Requested-With 头的 POST → 403，台账零写入', async () => {
    const before = licCount()
    const res = await fetch(`${base}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '恶意网页' })
    })
    expect(res.status).toBe(403)
    expect(licCount()).toBe(before)
  })

  it('无头的 GET 也拒绝（本地工具统一门槛）', async () => {
    const res = await fetch(`${base}/api/summary`)
    expect(res.status).toBe(403)
  })

  it('带头请求正常（200 + 合法 JSON）', async () => {
    const res = await fetch(`${base}/api/summary`, { headers: { 'X-Requested-With': 'license-web' } })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
  })

  it('带头 POST 写操作可达（CSRF 头不误伤正常前端）', async () => {
    const res = await fetch(`${base}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'license-web' },
      body: JSON.stringify({ name: '正常客户' })
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
  })

  it('未知端点 → 404', async () => {
    const res = await fetch(`${base}/api/nope`, { headers: { 'X-Requested-With': 'license-web' } })
    expect(res.status).toBe(404)
  })

  it('静态首页可访问（无头 OK，index.html 存在时）', async () => {
    const res = await fetch(`${base}/`)
    expect(res.status).toBe(200)
    expect((await res.text())).toContain('<!DOCTYPE')
  })
})

/* ────────────────────────── 独立文件：台账链独立校验 ────────────────────────── */

describe('台账链完整性（直接校验）', () => {
  it('全部四份台账链完整', () => {
    for (const name of Object.values(FILES)) {
      expect(chainCheck(ctx.ledgerDir, name).ok).toBe(true)
    }
  })
})
