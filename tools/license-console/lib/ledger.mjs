/**
 * 授权台账：追加式 JSONL + 哈希链 + 折叠成当前状态。
 *
 * ── 为什么不用数据库文件 ────────────────────────────────────────
 * 台账要进 Git（审计靠 Git 历史）。而 SQLite 那种二进制文件在 Git 里是**不可读的 diff**，
 * 冲突也没法手工合。JSONL 一行一条事件、天然只追加、diff 可读 —— 这是它被选中的唯一理由。
 *
 * ── 哈希链防的是什么 ────────────────────────────────────────────
 * "相信 Git"只挡得住手滑，挡不住有人拿到台账仓的写权限后**改写历史**
 * （把某条 `revoke` 删掉、把 `exp` 往后改）。每条记录都带前一条的 sha256，
 * 改写任何一条都会让它之后的链条全部对不上 —— 打开台账时校验一遍就知道。
 *
 * 局限（必须知道）：**它挡不住"截断链尾"**，也就是删掉最后几条。缓解办法是
 * 每次签完立即提交并推送，以及定期把链尾哈希记进另一份文件（跨文件锚定）。
 *
 * ── 稳定序列化 ─────────────────────────────────────────────────
 * 哈希必须建立在**确定的字节**上。`JSON.stringify` 的键序取决于对象插入顺序，
 * 同一份数据换个构造路径就会算出不同的哈希（于是"校验失败"而实际没被改）。
 * 所以这里自己写了一份按键名排序的稳定序列化。
 */

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

/** 台账文件名（一个文件一类事件） */
export const FILES = {
  licenses: 'licenses.jsonl',
  customers: 'customers.jsonl',
  orders: 'orders.jsonl',
  keys: 'keys.jsonl'
}

/**
 * 稳定序列化：对象按键名排序、数组保持顺序，其它值走 JSON.stringify。
 * 只用于算哈希，不用来持久化（持久化那份保持人读友好的键序）。
 */
export function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']'
  const keys = Object.keys(v).sort()
  return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}'
}

/** 一条记录的哈希：**不含 `hash` 字段本身**，但含 `prev` */
export function hashOf(record) {
  const { hash: _drop, ...rest } = record
  return crypto.createHash('sha256').update(stableStringify(rest), 'utf8').digest('hex')
}

/** 台账目录（默认 tools/license-console/ledger；可用 --ledger 或环境变量覆盖） */
export function defaultLedgerDir() {
  return process.env.EDU_LEDGER_DIR || path.resolve(HERE, '..', 'ledger')
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

/**
 * 读一份台账。
 * @returns {{records: Array, corrupt: Array<{line:number, reason:string}>}}
 *   `corrupt` 不为空意味着**文件被手工编辑过或写到一半断电** —— 调用方必须报出来，
 *   不能当空数组用（那会把"台账坏了"伪装成"还没有记录"）。
 */
export function readLedger(dir, name) {
  const file = path.join(dir, name)
  if (!fs.existsSync(file)) return { records: [], corrupt: [] }
  const lines = fs.readFileSync(file, 'utf8').split('\n')
  const records = []
  const corrupt = []
  lines.forEach((line, i) => {
    const s = line.trim()
    if (!s) return
    try {
      const r = JSON.parse(s)
      if (!r || typeof r !== 'object' || !r.t) throw new Error('不是一条事件记录')
      records.push(r)
    } catch (e) {
      corrupt.push({ line: i + 1, reason: (e && e.message) || String(e) })
    }
  })
  return { records, corrupt }
}

/**
 * 追加若干条事件：自动补 `prev`（上一条的 hash）与 `hash`。
 *
 * 每次追加都**重新读一遍文件**再算链尾，而不是靠内存里的状态 ——
 * 控制台可能是"签几笔、关掉、过几天再签"，内存状态活不过一次进程退出。
 *
 * @returns {Array} 实际写入的完整记录（已带 prev/hash）
 */
export function appendLedger(dir, name, entries) {
  ensureDir(dir)
  const file = path.join(dir, name)
  const { records, corrupt } = readLedger(dir, name)
  if (corrupt.length) {
    // 不往一个已经坏了的台账后面追加：链已经断了，再追加只会把断点埋进历史中间
    throw new Error(
      `${name} 里有 ${corrupt.length} 行读不出来（第 ${corrupt.map(c => c.line).join('、')} 行）——` +
      '台账已损坏，先修好再加新记录'
    )
  }
  let prev = records.length ? records[records.length - 1].hash : ''
  const out = []
  for (const e of entries) {
    const rec = { ...e, prev }
    rec.hash = hashOf(rec)
    prev = rec.hash
    out.push(rec)
  }
  // 以追加方式写；每条一行、行尾换行，保证"一行一事件"这个前提成立
  fs.appendFileSync(file, out.map(r => JSON.stringify(r)).join('\n') + '\n', 'utf8')
  return out
}

/**
 * 校验哈希链。
 * @returns {{ok:boolean, brokenAt:number|null, reason:string}}
 */
export function chainCheck(dir, name) {
  const { records, corrupt } = readLedger(dir, name)
  if (corrupt.length) {
    return { ok: false, brokenAt: corrupt[0].line, reason: `第 ${corrupt[0].line} 行读不出来：${corrupt[0].reason}` }
  }
  let prev = ''
  for (let i = 0; i < records.length; i++) {
    const r = records[i]
    if (r.prev !== prev) {
      return { ok: false, brokenAt: i + 1, reason: `第 ${i + 1} 条的 prev 与上一条的 hash 对不上（链在这里断了）` }
    }
    if (hashOf(r) !== r.hash) {
      return { ok: false, brokenAt: i + 1, reason: `第 ${i + 1} 条的内容与它自己的 hash 对不上（这条被改过）` }
    }
    prev = r.hash
  }
  return { ok: true, brokenAt: null, reason: `链完整（${records.length} 条）` }
}

/**
 * 折叠 licenses 事件流 → 当前状态（每个 lic 一行）。
 *
 * 只认三种事件：issue（签发）/ renew（续期，换 exp 与新码）/ revoke（作废标记）。
 * 认不出的类型**跳过但计入 unknown**：将来加了新事件类型时，旧代码不会把它当数据用错。
 */
export function foldLicenses(records) {
  const state = new Map()
  const unknown = []
  for (const r of records) {
    if (r.t === 'issue') {
      state.set(r.lic, {
        lic: r.lic,
        kid: r.kid || '',
        tier: r.tier,
        // 产品（counselor/cadre）：2026-10-26 起签发才有；旧记录为空串，界面按「旧码」显示
        product: r.product || '',
        exp: r.exp,
        seat: r.seat,
        customerId: r.customerId || '',
        orderId: r.orderId || '',
        batch: r.batch || '',
        code: r.code,
        note: r.note || '',
        issuedAt: r.at,
        renewedAt: '',
        revokedAt: '',
        revokedReason: ''
      })
    } else if (r.t === 'renew') {
      const s = state.get(r.lic)
      if (s) {
        s.exp = r.newExp; s.code = r.code; s.kid = r.kid || s.kid; s.renewedAt = r.at
        // 续期事件的 product 以新码为准（老台账里的续期事件没有这个字段，保持原值）
        if (r.product) s.product = r.product
      }
    } else if (r.t === 'revoke') {
      const s = state.get(r.lic)
      if (s) { s.revokedAt = r.at; s.revokedReason = r.reason || '' }
    } else if (r.t === 'note') {
      // 备注更新：追加事件，不改写旧记录（保持哈希链完整）
      const s = state.get(r.lic)
      if (s) { s.note = r.note || '' }
    } else {
      unknown.push(r.t)
    }
  }
  return { state, unknown }
}

/** 按自然日比较：`exp` 早于 today 即已过期（与 license.js 的判据同一口径） */
export function isExpired(exp, today = new Date().toISOString().slice(0, 10)) {
  return String(exp) < today
}

/** 距到期还有几天（负数 = 已过期）。用于"该续费了"的看板。 */
export function daysLeft(exp, today = new Date().toISOString().slice(0, 10)) {
  const a = Date.parse(String(exp) + 'T00:00:00Z')
  const b = Date.parse(today + 'T00:00:00Z')
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  return Math.round((a - b) / 86400000)
}
