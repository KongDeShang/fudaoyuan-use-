/**
 * 密钥签发工作台 · 纯逻辑层（不依赖 http，可被 vitest 直接测）。
 *
 * ── 复用铁律 ─────────────────────────────────────────────────────
 * 签发/验签/台账全部 import 自 license-console 的 signCore.mjs 与 ledger.mjs，
 * 这里只做：路由参数处理、筛选/折叠、计数编号、CSV 导出序列化。
 * 台账事件形状与 cli.mjs 完全一致（actor 用 'web' 与 CLI 区分）。
 */

import {
  keyInfo, issueOne, validateIssue, verifyCode, batchId,
  TIER_META, PRODUCT_META, SIGNABLE_TIERS
} from '../license-console/lib/signCore.mjs'
import {
  FILES, readLedger, appendLedger, chainCheck, foldLicenses, daysLeft, defaultLedgerDir
} from '../license-console/lib/ledger.mjs'

/* ────────────────────────── 工具 ────────────────────────── */

const NOW = () => new Date().toISOString().slice(0, 10)
const nowIso = () => new Date().toISOString()
const ACTOR = 'web'

/** 与 cli.mjs 同一规则：今天已有几个批次（批号去重） */
function nextBatchSeq(ledgerDir) {
  const { records } = readLedger(ledgerDir, FILES.licenses)
  const d = NOW().replace(/-/g, '')
  const seen = new Set(records.filter(r => r.t === 'issue' && String(r.batch || '').startsWith(`B${d}-`)).map(r => r.batch))
  return seen.size + 1
}

function nextCustomerId(ledgerDir) {
  const { records } = readLedger(ledgerDir, FILES.customers)
  return `C-${String(records.length + 1).padStart(3, '0')}`
}

function nextOrderId(ledgerDir) {
  const { records } = readLedger(ledgerDir, FILES.orders)
  return `O-${String(records.length + 1).padStart(3, '0')}`
}

/** 写操作前置：四份台账链都完整才允许写（与 cli.guardChain 同规则） */
function guardChain(ledgerDir) {
  const bad = Object.values(FILES).map(name => ({ name, r: chainCheck(ledgerDir, name) })).filter(x => !x.r.ok)
  if (bad.length) {
    const { name, r } = bad[0]
    throw Object.assign(new Error(`${name} 的哈希链断了：${r.reason}（台账可能被改过，先查清再写）`), { code: 'LEDGER_CORRUPT' })
  }
}

function bad(message) { throw Object.assign(new Error(message), { code: 'BAD_ARGS' }) }
function notFound(message) { throw Object.assign(new Error(message), { code: 'NOT_FOUND' }) }
function revoked(message) { throw Object.assign(new Error(message), { code: 'REVOKED' }) }
function notPaired(message) { throw Object.assign(new Error(message), { code: 'NOT_PAIRED' }) }

/** 折叠客户台账 → 列表（每条附 id 顺序） */
function foldCustomers(records) {
  return records.map(r => ({
    id: r.id, name: r.name, contact: r.contact || '', channel: r.channel || '',
    note: r.note || '', at: r.at
  }))
}

function foldOrders(records) {
  return records.map(r => ({
    id: r.id, customerId: r.customerId || '', tier: r.tier || '', seats: r.seats ?? 1,
    amount: r.amount, currency: r.currency || 'CNY', paidAt: r.paidAt || '', channel: r.channel || '',
    note: r.note || '', at: r.at
  }))
}

/** 折叠 licenses 事件流 → 状态行（含计算字段：daysLeft/status；note 取最近一次 issue/note 事件） */
function foldLicenseRows(records, today = NOW()) {
  const { state } = foldLicenses(records)
  const noteByLic = {}
  for (const r of records) if (r.t === 'issue' || r.t === 'note') noteByLic[r.lic] = r.note || ''
  const rows = []
  for (const s of state.values()) {
    const dl = daysLeft(s.exp, today)
    let status = 'active'
    if (s.revokedAt) status = 'revoked'
    else if (dl !== null && dl <= 0) status = 'expired'
    else if (dl !== null && dl <= 30) status = 'expiring'
    rows.push({ ...s, note: noteByLic[s.lic] || '', daysLeft: dl, status })
  }
  return rows
}

/** CSV 单元格净化（防公式注入，与前端 exportSheets 同思路） */
function csvCell(v) {
  const s = String(v ?? '')
  return /^[=+\-@]/.test(s) ? `'${s}` : s
}

function toCsv(headers, rows) {
  const esc = (v) => {
    const s = String(v ?? '')
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  return headers.map(esc).join(',') + '\n' +
    rows.map(r => headers.map(h => esc(csvCell(r[h]))).join(',')).join('\n') + '\n'
}

/* ────────────────────────── API 处理器 ────────────────────────── */

export function apiHealth(ctx) {
  return { ok: true, ledgerDir: ctx.ledgerDir }
}

/**
 * 界面元数据：合法档位与产品清单一律由签发内核下发，页面不再手写卡片。
 *
 * 2026-10-26 档位收敛两档 + 增加 product（辅导员/班委）后，页面里写死的
 * pro/flagship 卡片成了两个点了必报「档位非法」的死按钮 —— 硬编码在界面上
 * 就是口径漂移的入口，所以这里连名字一起下发。
 */
export function apiMeta() {
  return {
    ok: true,
    tiers: TIER_META.map(t => ({ ...t })),
    products: PRODUCT_META.map(p => ({ ...p }))
  }
}

export function apiKeys(ctx) {
  return { ok: true, keys: keyInfo() }
}

export function apiSummary(ctx) {
  const { records } = readLedger(ctx.ledgerDir, FILES.licenses)
  const rows = foldLicenseRows(records)
  const counts = {
    total: rows.length,
    active: rows.filter(r => r.status === 'active').length,
    expiring: rows.filter(r => r.status === 'expiring').length,
    expired: rows.filter(r => r.status === 'expired').length,
    revoked: rows.filter(r => r.status === 'revoked').length
  }
  const customers = readLedger(ctx.ledgerDir, FILES.customers).records.length
  const orders = readLedger(ctx.ledgerDir, FILES.orders).records.length
  const chain = {}
  for (const name of Object.values(FILES)) chain[name] = chainCheck(ctx.ledgerDir, name)
  const issues = records.filter(r => r.t === 'issue')
  const lastIssueAt = issues.length ? issues[issues.length - 1].at : null
  return { ok: true, ledgerDir: ctx.ledgerDir, counts, customers, orders, chain, lastIssueAt, today: NOW() }
}

export function apiListCustomers(ctx) {
  const { records } = readLedger(ctx.ledgerDir, FILES.customers)
  return { ok: true, list: foldCustomers(records) }
}

export function apiAddCustomer(ctx, p) {
  if (!p || !String(p.name || '').trim()) bad('客户名称不能为空')
  guardChain(ctx.ledgerDir)
  const id = String(p.id || '').trim() || nextCustomerId(ctx.ledgerDir)
  appendLedger(ctx.ledgerDir, FILES.customers, [{
    t: 'customer', id, name: String(p.name).trim(), contact: String(p.contact || '').trim(),
    channel: String(p.channel || '').trim(), note: String(p.note || '').trim(),
    actor: ACTOR, at: nowIso()
  }])
  return { ok: true, id }
}

export function apiListOrders(ctx) {
  const { records } = readLedger(ctx.ledgerDir, FILES.orders)
  return { ok: true, list: foldOrders(records) }
}

export function apiAddOrder(ctx, p) {
  if (!p || !String(p.customerId || '').trim()) bad('订单必须关联客户')
  if (!p.tier) bad('订单必须指定档位')
  guardChain(ctx.ledgerDir)
  const id = String(p.id || '').trim() || nextOrderId(ctx.ledgerDir)
  appendLedger(ctx.ledgerDir, FILES.orders, [{
    t: 'order', id, customerId: String(p.customerId).trim(), tier: p.tier,
    seats: Number(p.seats ?? 1), amount: p.amount === undefined || p.amount === '' || p.amount === null ? null : Number(p.amount),
    currency: String(p.currency || 'CNY'), paidAt: String(p.paidAt || NOW()),
    channel: String(p.channel || '').trim(), note: String(p.note || '').trim(),
    actor: ACTOR, at: nowIso()
  }])
  return { ok: true, id }
}

/** 台账页列表：可选筛选 tier / status / customer / 码前缀 q */
export function apiListLicenses(ctx, p = {}) {
  const { records } = readLedger(ctx.ledgerDir, FILES.licenses)
  let rows = foldLicenseRows(records)
  if (p.tier) rows = rows.filter(r => r.tier === p.tier)
  if (p.product) rows = rows.filter(r => r.product === p.product)
  if (p.status) rows = rows.filter(r => r.status === p.status)
  if (p.customer) rows = rows.filter(r => r.customerId === p.customer)
  if (p.q) {
    const q = String(p.q).trim().toLowerCase()
    rows = rows.filter(r =>
      String(r.lic || '').toLowerCase().includes(q) ||
      String(r.customerId || '').toLowerCase().includes(q) ||
      String(r.note || '').toLowerCase().includes(q))
  }
  return { ok: true, list: rows }
}

/** 核心：签发并入库。流程 = CLI 的 issue，但验签前置（验不过整批不落库） */
export function apiIssue(ctx, p = {}) {
  const k = keyInfo()
  if (k.pairing === 'no-private') notPaired('本地没有私钥，无法签发（私钥在 .gitignore 里，放回来再签）')
  if (k.pairing === 'mismatch') notPaired(`私钥与随包公钥不配对（私钥 ${k.privateFingerprint} / 公钥 ${k.publicFingerprint}）——签出来的码一律激活失败`)
  if (k.pairing !== 'ok') notPaired(`密钥状态异常：${k.pairing}`)

  const tier = p.tier
  const exp = p.exp
  const seat = Number(p.seat ?? 1)
  const count = Number(p.count ?? 1)
  const product = p.product || 'counselor'
  const v = validateIssue({ tier, exp, seat, count, product })
  if (!v.ok) bad('参数有问题：' + v.errors.join('；'))

  // 选了订单 → 订单必须存在，且档位与本次签发一致（防签错档）
  if (p.orderId) {
    const { records } = readLedger(ctx.ledgerDir, FILES.orders)
    const order = records.find(r => r.t === 'order' && r.id === p.orderId)
    if (!order) bad(`订单 ${p.orderId} 不存在`)
    if (order.tier && order.tier !== tier) bad(`订单 ${p.orderId} 的档位是 ${order.tier}，与本次签发 ${tier} 不一致`)
  }

  // 基础版永久免费（不激活就是基础版），网页端不签；降级/自测请走 CLI
  if (!SIGNABLE_TIERS.includes(tier)) {
    bad('基础版永久免费，无需激活码 —— 网页签发只签标准版；确需降级/自测请用 CLI --tier basic')
  }

  guardChain(ctx.ledgerDir)
  const batch = batchId(NOW(), nextBatchSeq(ctx.ledgerDir))
  const at = nowIso()
  const made = []
  for (let i = 0; i < count; i++) {
    const m = issueOne({ tier, exp, seat, product })
    const check = verifyCode(m.code)
    if (!check.ok) {
      throw Object.assign(new Error(`第 ${i + 1} 枚验签失败：${check.reason} —— 整批不落库`), { code: 'INTERNAL' })
    }
    made.push({ ...m, at })
  }

  // 购买人（web 简化表单）→ 写入 customerId 字段；兼容 CLI 的客户编号
  const customerId = String(p.customerId || p.buyer || '').trim()
  const orderId = String(p.orderId || '').trim()

  const entries = made.map(m => ({
    t: 'issue', batch, lic: m.payload.lic, kid: 'k1',
    tier: m.payload.tier, product: m.payload.product,
    exp: m.payload.exp, seat: m.payload.seat,
    iss: m.payload.iss, iat: m.payload.iat, ver: m.payload.ver,
    customerId, orderId,
    note: String(p.note || '').trim(), code: m.code, actor: ACTOR, at
  }))
  const written = appendLedger(ctx.ledgerDir, FILES.licenses, entries)
  return {
    ok: true, batch, tier, product, exp, seat, count, verified: true,
    codes: written.map(r => r.code), firstPayload: made[0].payload
  }
}

export function apiRenew(ctx, p = {}) {
  const k = keyInfo()
  if (k.pairing !== 'ok') notPaired('密钥未配对，无法续期')
  const lic = String(p.lic || '').trim()
  const exp = p.exp
  if (!lic) bad('缺少授权编号')

  const { records } = readLedger(ctx.ledgerDir, FILES.licenses)
  const { state } = foldLicenses(records)
  const s = state.get(lic)
  if (!s) notFound(`授权编号 ${lic} 不存在`)
  if (s.revokedAt) revoked(`${lic} 已作废（${s.revokedAt}），不能续期`)

  // 续期必须沿用原码的档位与产品：漏传 product 会签成辅导员端码，班委续期后当场失效
  const product = s.product || 'counselor'
  const v = validateIssue({ tier: s.tier, exp, seat: s.seat, count: 1, product })
  if (!v.ok) bad('参数有问题：' + v.errors.join('；'))

  guardChain(ctx.ledgerDir)
  const m = issueOne({ tier: s.tier, exp, seat: s.seat, product })
  const check = verifyCode(m.code)
  if (!check.ok) throw Object.assign(new Error(`续期码验签失败：${check.reason}`), { code: 'INTERNAL' })
  appendLedger(ctx.ledgerDir, FILES.licenses, [{
    t: 'renew', lic, newExp: exp, product, code: m.code, kid: 'k1', actor: ACTOR, at: nowIso()
  }])
  return { ok: true, lic, newExp: exp, product, code: m.code }
}

export function apiRevoke(ctx, p = {}) {
  const lic = String(p.lic || '').trim()
  if (!lic) bad('缺少授权编号')
  if (!String(p.reason || '').trim()) bad('作废必须填写原因（审计要求）')

  const { records } = readLedger(ctx.ledgerDir, FILES.licenses)
  const { state } = foldLicenses(records)
  const s = state.get(lic)
  if (!s) notFound(`授权编号 ${lic} 不存在`)
  if (s.revokedAt) revoked(`${lic} 已经作废过了（${s.revokedAt}）`)

  guardChain(ctx.ledgerDir)
  appendLedger(ctx.ledgerDir, FILES.licenses, [{
    t: 'revoke', lic, reason: String(p.reason).trim(), actor: ACTOR, at: nowIso()
  }])
  return { ok: true, lic, revoked: true, note: '仅台账标记，无法远程吊销；真正失效靠到期' }
}

/** 更新某枚码的备注（追加 note 事件，不改写旧记录，哈希链保持完整） */
export function apiNote(ctx, p = {}) {
  const lic = String(p.lic || '').trim()
  if (!lic) bad('缺少授权编号')
  const note = String(p.note || '').trim()
  if (!note) bad('备注不能为空（清空请填 —）')

  const { records } = readLedger(ctx.ledgerDir, FILES.licenses)
  const { state } = foldLicenses(records)
  if (!state.has(lic)) notFound(`授权编号 ${lic} 不存在`)

  guardChain(ctx.ledgerDir)
  appendLedger(ctx.ledgerDir, FILES.licenses, [{
    t: 'note', lic, note, actor: ACTOR, at: nowIso()
  }])
  return { ok: true, lic, note }
}

/** 操作日志：四类事件合并，按 at 倒序 */
export function apiActivity(ctx, p = {}) {
  const limit = Math.min(Number(p.limit ?? 200) || 200, 1000)
  const all = []
  for (const name of Object.values(FILES)) {
    for (const r of readLedger(ctx.ledgerDir, name).records) {
      all.push({ t: r.t, at: r.at, actor: r.actor, lic: r.lic, tier: r.tier, customerId: r.customerId, reason: r.reason })
    }
  }
  all.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
  return { ok: true, list: all.slice(0, limit) }
}

/** 台账快照：四份台账 + 链状态（异地备份用） */
export function apiBackup(ctx) {
  const files = {}
  const chain = {}
  for (const name of Object.values(FILES)) {
    files[name] = readLedger(ctx.ledgerDir, name).records
    chain[name] = chainCheck(ctx.ledgerDir, name)
  }
  return { ok: true, exportedAt: nowIso(), ledgerDir: ctx.ledgerDir, files, chain }
}

/** 导出：当前筛选 → CSV（带 BOM，防公式注入）或 JSON */
export function apiExport(ctx, p = {}) {
  const list = apiListLicenses(ctx, p).list
  if (p.format === 'json') return { ok: true, format: 'json', list }
  const headers = ['lic', 'tier', 'product', 'exp', 'daysLeft', 'status', 'customerId', 'orderId', 'note', 'code', 'issuedAt', 'renewedAt', 'revokedAt', 'revokedReason']
  const csv = '\uFEFF' + toCsv(headers, list.map(r => ({
    lic: r.lic, tier: r.tier, product: r.product, exp: r.exp, daysLeft: r.daysLeft, status: r.status,
    customerId: r.customerId, orderId: r.orderId, note: r.note || '',
    code: r.code,
    issuedAt: r.issuedAt, renewedAt: r.renewedAt, revokedAt: r.revokedAt, revokedReason: r.revokedReason
  })))
  return { ok: true, format: 'csv', csv }
}

/* ────────────────────────── 路由表（供 server.mjs 使用） ────────────────────────── */

export const ROUTES = {
  'GET /api/health': apiHealth,
  'GET /api/meta': apiMeta,
  'GET /api/keys': apiKeys,
  'GET /api/summary': apiSummary,
  'GET /api/customers': apiListCustomers,
  'POST /api/customers': apiAddCustomer,
  'GET /api/orders': apiListOrders,
  'POST /api/orders': apiAddOrder,
  'GET /api/licenses': apiListLicenses,
  'POST /api/issue': apiIssue,
  'POST /api/renew': apiRenew,
  'POST /api/revoke': apiRevoke,
  'POST /api/note': apiNote,
  'GET /api/activity': apiActivity,
  'GET /api/backup': apiBackup,
  'GET /api/export': apiExport
}

export { defaultLedgerDir }
