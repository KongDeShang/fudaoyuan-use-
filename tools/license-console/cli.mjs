#!/usr/bin/env node
/**
 * 授权控制台（命令行）—— 阶段 1：签发内核 + 台账 + CLI。
 *
 * 用法：
 *   node tools/license-console/cli.mjs keys
 *   node tools/license-console/cli.mjs selfcheck
 *   node tools/license-console/cli.mjs issue --tier standard --exp 2027-02-14 --seat 1 --count 30 --customer C-001
 *   node tools/license-console/cli.mjs list --expiring 60
 *   node tools/license-console/cli.mjs renew --lic EW-9F3A2C --exp 2028-02-14
 *   node tools/license-console/cli.mjs revoke --lic EW-9F3A2C --reason 退款
 *   node tools/license-console/cli.mjs verify "<激活码>"
 *   node tools/license-console/cli.mjs chain
 *   node tools/license-console/cli.mjs customer add --name "石家庄铁道大学 土木学院" --contact "张老师"
 *   node tools/license-console/cli.mjs order add --customer C-001 --tier standard --seats 30 --amount 3000
 *
 * 全局参数：
 *   --ledger <目录>   台账目录（默认 tools/license-console/ledger）
 *   --json            以 JSON 输出（给脚本用）
 *
 * ── 三条铁律（写在代码里，也写在输出里）────────────────────────
 *   ① **密钥不配对时拒绝签发** —— 那样签出来的码在用户那里一律验签失败，
 *      而我们要等到用户输了码才知道。宁可在这里报错。
 *   ② **只有一个用户**（你自己）。所以没有权限体系，但有 `actor` 与哈希链：
 *      台账要能回答"这条是谁什么时候加的"。
 *   ③ **离线验签没有远程吊销**。`revoke` 只是台账标记，真正让码失效的是 `exp`
 *      与（将来的）在线校验。所以 revoke 的输出必须把这句话说出来。
 */

import path from 'node:path'
import fs from 'node:fs'
import {
  FILES, appendLedger, readLedger, chainCheck, foldLicenses,
  defaultLedgerDir, isExpired, daysLeft
} from './lib/ledger.mjs'
import {
  TIERS, MAX_BATCH, validateIssue, issueOne, batchId, verifyCode, normalizeCode,
  keyInfo, decodePayload, TIER_LABELS, PRODUCT_LABELS
} from './lib/signCore.mjs'

/* ────────────────────────── 输出 ────────────────────────── */

const C = {
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`
}

function die(msg) {
  console.error(C.red('✗ ') + msg)
  process.exit(1)
}

/** 逐列等宽表格：中文按两个宽度算（只影响对齐，不影响内容） */
function table(rows, headers) {
  const width = (s) => [...String(s)].reduce((n, ch) => n + (/[\u4e00-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1), 0)
  const pad = (s, w) => String(s) + ' '.repeat(Math.max(0, w - width(s)))
  const all = [headers, ...rows]
  const w = headers.map((_, i) => Math.max(...all.map(r => width(r[i] ?? ''))))
  return all.map((r, i) => r.map((c, j) => pad(c ?? '', w[j])).join('  ').trimEnd()
    + (i === 0 ? '\n' + w.map(x => '-'.repeat(x)).join('  ') : '')).join('\n')
}

/* ────────────────────────── 参数 ────────────────────────── */

const argv = process.argv.slice(2)
const flags = {}
const positional = []
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) {
    const k = argv[i].slice(2)
    // `--json` 这类开关型参数没有值
    if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) { flags[k] = argv[++i] } else { flags[k] = true }
  } else positional.push(argv[i])
}

const LEDGER_DIR = path.resolve(flags.ledger || defaultLedgerDir())
const AS_JSON = flags.json === true
const nowIso = () => new Date().toISOString()
const today = () => new Date().toISOString().slice(0, 10)
const ACTOR = process.env.EDU_ACTOR || 'owner'

/** 每次写台账都校验链：断了的台账不能再往上加（见 ledger.appendLedger） */
function guardChain() {
  for (const name of Object.values(FILES)) {
    const r = chainCheck(LEDGER_DIR, name)
    if (!r.ok) die(`${name} 的哈希链断了：${r.reason}\n  台账可能被改过。先查清再继续，不要往上加新记录。`)
  }
}

/** 签发前必须过的那道闸门（铁律 ①） */
function requirePairedKeys() {
  const k = keyInfo()
  if (k.pairing === 'ok') return k
  if (k.pairing === 'no-private') {
    die(`本地没有私钥（${path.relative(process.cwd(), k.privPath)}）—— 无法签发。\n` +
      '  私钥在 .gitignore 里，干净 clone 上本来就没有；把它放回来再跑。')
  }
  if (k.pairing === 'mismatch') {
    die('私钥与随包公钥**不配对** —— 现在签发出来的码，在装了这个包的应用上一律验签失败。\n' +
      `  私钥指纹 ${k.privateFingerprint}\n  随包公钥指纹 ${k.publicFingerprint}\n` +
      '  先跑 node scripts/check-license-keys.js 看结论，再决定是换密钥还是重新构建。')
  }
  die(`密钥状态异常：${k.pairing}`)
}

/** 台账里今天已经开过几个批次（用于批号去重） */
function nextBatchSeq() {
  const { records } = readLedger(LEDGER_DIR, FILES.licenses)
  const d = today().replace(/-/g, '')
  const seen = new Set(records.filter(r => r.t === 'issue' && String(r.batch || '').startsWith(`B${d}-`)).map(r => r.batch))
  return seen.size + 1
}

function nextCustomerId() {
  const { records } = readLedger(LEDGER_DIR, FILES.customers)
  return `C-${String(records.length + 1).padStart(3, '0')}`
}

function nextOrderId() {
  const { records } = readLedger(LEDGER_DIR, FILES.orders)
  return `O-${String(records.length + 1).padStart(3, '0')}`
}

/* ────────────────────────── 命令 ────────────────────────── */

function cmdKeys() {
  const k = keyInfo()
  if (AS_JSON) return console.log(JSON.stringify(k, null, 2))
  console.log(C.bold('授权密钥'))
  console.log(`  随包公钥  ${k.publicFingerprint || C.red('（缺失）')}  ${C.dim(path.relative(process.cwd(), k.pubPath))}`)
  console.log(`  本地私钥  ${k.privateFingerprint || C.dim('（没有）')}  ${C.dim(path.relative(process.cwd(), k.privPath))}`)
  const label = {
    ok: C.green('✓ 配对（可以签发）'),
    'no-private': C.yellow('· 没有私钥：可以构建，但签不了码'),
    mismatch: C.red('✗ 不配对：签出来的码一律激活失败'),
    'no-public': C.red('✗ 缺随包公钥：应用无法验签'),
    'bad-private': C.red('✗ 私钥读不出来')
  }[k.pairing] || k.pairing
  console.log(`  结论      ${label}`)
  console.log(C.dim(`  台账目录  ${LEDGER_DIR}`))
}

function cmdSelfcheck() {
  const k = requirePairedKeys()
  const n = Math.min(Number(flags.count) || 3, 20)
  const exp = flags.exp || `${new Date().getFullYear() + 1}-12-31`
  const rows = []
  let bad = 0
  for (let i = 0; i < n; i++) {
    const { code, payload } = issueOne({ tier: flags.tier || 'standard', exp, seat: 1, product: flags.product })
    const v = verifyCode(code)
    if (!v.ok) bad++
    rows.push([payload.lic, payload.tier, payload.exp, v.ok ? C.green('验签通过') : C.red(v.reason)])
  }
  if (AS_JSON) return console.log(JSON.stringify({ ok: bad === 0, checked: n, failed: bad }, null, 2))
  console.log(C.bold('自检：签一批、用随包公钥逐枚验签'))
  console.log(table(rows, ['授权编号', '档位', '有效期', '结果']))
  console.log(C.dim(`  公钥指纹 ${k.publicFingerprint}；走的是与客户端完全相同的那条路径`))
  if (bad) die(`${bad}/${n} 枚验签失败 —— 现在不要签发任何码`)
  console.log(C.green(`✓ ${n}/${n} 枚通过（这些码在装了这个包的应用上能激活）`))
}

function cmdIssue() {
  const k = requirePairedKeys()
  const tier = flags.tier
  const exp = flags.exp
  const seat = Number(flags.seat || 1)
  const count = Number(flags.count || 1)
  const product = flags.product || 'counselor'
  const v = validateIssue({ tier, exp, seat, count, product })
  if (!v.ok) die('参数有问题：\n  ' + v.errors.join('\n  '))

  const batch = batchId(today(), nextBatchSeq())
  const at = nowIso()
  const made = []
  for (let i = 0; i < count; i++) made.push({ ...issueOne({ tier, exp, seat, product }), at })

  const entries = made.map(m => ({
    t: 'issue',
    batch,
    lic: m.payload.lic,
    kid: 'k1',
    tier: m.payload.tier,
    product: m.payload.product,
    exp: m.payload.exp,
    seat: m.payload.seat,
    iss: m.payload.iss,
    iat: m.payload.iat,
    ver: m.payload.ver,
    customerId: flags.customer || '',
    orderId: flags.order || '',
    note: flags.note || '',
    code: m.code,
    actor: ACTOR,
    at
  }))
  guardChain()
  const written = appendLedger(LEDGER_DIR, FILES.licenses, entries)

  // 签完立刻逐枚验一遍：这是"这批码真能用"的唯一证据（也顺带证明控制台没签错）
  const failed = made.filter(m => !verifyCode(m.code).ok)
  if (failed.length) {
    die(`${failed.length}/${count} 枚刚签出的码验签失败 —— 台账已写入，请立即查密钥（这批码不要发出去）`)
  }

  if (AS_JSON) {
    return console.log(JSON.stringify({
      ok: true, batch, tier, exp, seat, count,
      codes: written.map(r => r.code),
      ledger: LEDGER_DIR
    }, null, 2))
  }

  console.log(C.bold(`已签发 ${count} 枚`) + C.dim(`（批号 ${batch} · ${product} · ${tier} · 有效期至 ${exp} · 席位 ${seat}）`))
  console.log(C.dim(`  台账：${path.relative(process.cwd(), path.join(LEDGER_DIR, FILES.licenses))}（已追加 ${count} 条）`))
  console.log(C.dim(`  密钥：${k.publicFingerprint}`))
  console.log('')
  console.log(written.map(r => r.code).join('\n'))
  console.log('')
  console.log(C.dim('首枚载荷核对：' + JSON.stringify(made[0].payload)))

  if (flags.out) {
    const outPath = path.resolve(flags.out)
    fs.writeFileSync(outPath, written.map(r => r.code).join('\n') + '\n', 'utf8')
    console.log(C.green(`✓ 已写入 ${outPath}`))
  }
  console.log(C.yellow('⚠ 签发不可撤销地记进台账；把台账提交到**私有**台账仓（不要进源码仓）。'))
}

function cmdList() {
  const { records, corrupt } = readLedger(LEDGER_DIR, FILES.licenses)
  if (corrupt.length) die(`${FILES.licenses} 有 ${corrupt.length} 行读不出来（先修台账）`)
  const { state, unknown } = foldLicenses(records)
  let rows = [...state.values()]
  if (flags.tier) rows = rows.filter(r => r.tier === flags.tier)
  if (flags.customer) rows = rows.filter(r => r.customerId === flags.customer)
  if (!flags.all) {
    if (flags.expiring) {
      const n = Number(flags.expiring)
      rows = rows.filter(r => !r.revokedAt && daysLeft(r.exp) !== null && daysLeft(r.exp) <= n)
    } else {
      rows = rows.filter(r => !r.revokedAt)
    }
  }
  rows.sort((a, b) => String(a.exp).localeCompare(String(b.exp)))

  if (AS_JSON) return console.log(JSON.stringify(rows, null, 2))
  if (!rows.length) return console.log(C.dim('（没有符合条件的授权）'))
  console.log(table(rows.map(r => {
    const d = daysLeft(r.exp)
    const expCell = isExpired(r.exp) ? C.red(`${r.exp} 已过期`) : (d <= 60 ? C.yellow(`${r.exp} 剩${d}天`) : `${r.exp} 剩${d}天`)
    return [r.lic, PRODUCT_LABELS[r.product] || '旧码', TIER_LABELS[r.tier] || r.tier, expCell, r.customerId || '—', r.revokedAt ? C.red('已作废') : r.batch]
  }), ['授权编号', '产品', '档位', '有效期', '客户', '批次/状态']))
  console.log(C.dim(`  共 ${rows.length} 条${unknown.length ? `；另有 ${unknown.length} 条不认识的事件类型被跳过` : ''}`))
}

function findLic(lic) {
  const { records } = readLedger(LEDGER_DIR, FILES.licenses)
  const { state } = foldLicenses(records)
  const s = state.get(lic)
  if (!s) die(`台账里没有这个授权编号：${lic}`)
  return s
}

function cmdRenew() {
  requirePairedKeys()
  const s = findLic(flags.lic)
  const newExp = flags.exp
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(newExp || ''))) die(`--exp 格式应为 YYYY-MM-DD：${newExp}`)
  if (s.revokedAt) die(`${s.lic} 已作废（${s.revokedReason || '未写原因'}），先想清楚要不要复活它`)

  // 续期 = 同客户同档位同产品、新有效期，**重新签一枚码**（exp 在签名载荷里，改不了旧的）
  // product 必须继承：漏了会签成辅导员端码，班委续期后当场失效
  const product = s.product || 'counselor'
  const { code, payload } = issueOne({ tier: s.tier, exp: newExp, seat: s.seat, product })
  guardChain()
  appendLedger(LEDGER_DIR, FILES.licenses, [{
    t: 'renew',
    lic: s.lic,
    kid: 'k1',
    oldExp: s.exp,
    newExp,
    product,
    code,
    actor: ACTOR,
    at: nowIso()
  }])
  if (!verifyCode(code).ok) die('续期签出的码验签失败 —— 不要发出，先查密钥')
  if (AS_JSON) return console.log(JSON.stringify({ ok: true, lic: s.lic, oldExp: s.exp, newExp, code }, null, 2))
  console.log(C.green(`✓ ${s.lic} 续期：${s.exp} → ${newExp}`) + C.dim(`（产品 ${product}、档位 ${s.tier} 不变，席位 ${s.seat}）`))
  console.log(C.dim('把下面这枚新码发给客户（旧码在旧有效期到点后自然失效）：'))
  console.log('')
  console.log(code)
  console.log('')
  console.log(C.dim(`载荷核对：${JSON.stringify(payload)}`))
}

function cmdRevoke() {
  const s = findLic(flags.lic)
  if (s.revokedAt) die(`${s.lic} 已经作废过了（${s.revokedAt}）`)
  guardChain()
  appendLedger(LEDGER_DIR, FILES.licenses, [{
    t: 'revoke', lic: s.lic, reason: flags.reason || '', actor: ACTOR, at: nowIso()
  }])
  if (AS_JSON) return console.log(JSON.stringify({ ok: true, lic: s.lic, revoked: true }, null, 2))
  console.log(C.green(`✓ ${s.lic} 已在台账里标记作废`))
  // 铁律 ③：这句话必须出现在输出里，否则管理员会以为"点一下就能远程吊销"
  console.log(C.yellow('⚠ 离线验签**没有远程吊销**：这个标记只影响台账与将来的在线校验，'))
  console.log(C.yellow('  已经装在用户机器上的码在到期前仍然有效。真正的止损手段是短有效期。'))
}

function cmdVerify() {
  // ⚠️ 激活码在 positional[1]，不是 [0] —— [0] 是命令名 `verify` 本身。
  // 这里原来取的是 [0]，于是它一直拿字符串 "verify" 当激活码验：
  // 无论传什么码都报"格式不正确"。（`|| flags.code` 也救不了 —— [0] 恒为真。）
  const code = positional[1] || flags.code
  if (!code) die('用法：verify "<激活码>"（或 --code "<激活码>"）')
  const r = verifyCode(code)
  if (AS_JSON) return console.log(JSON.stringify(r, null, 2))
  if (r.ok) {
    console.log(C.green('✓ 验签通过') + C.dim('（用随包公钥，与客户端同一条路径）'))
    console.log(JSON.stringify(r.payload, null, 2))
  } else {
    console.log(C.red(`✗ ${r.reason}`))
    try { console.log(C.dim('载荷（未验签，仅供比对）：' + JSON.stringify(decodePayload(normalizeCode(code))))) } catch (_) {}
    process.exit(1)
  }
}

function cmdChain() {
  const results = Object.values(FILES).map(name => {
    const r = chainCheck(LEDGER_DIR, name)
    const { records } = readLedger(LEDGER_DIR, name)
    return { file: name, ok: r.ok, count: records.length, reason: r.reason }
  })
  if (AS_JSON) return console.log(JSON.stringify(results, null, 2))
  console.log(C.bold('台账哈希链'))
  for (const r of results) {
    console.log(`  ${r.ok ? C.green('✓') : C.red('✗')} ${r.file.padEnd(16)} ${String(r.count).padStart(4)} 条  ${C.dim(r.reason)}`)
  }
  if (results.some(r => !r.ok)) {
    console.log(C.red('\n链断了意味着台账被改过（或写到一半坏了）。别急着重写 —— 先弄清是哪一条、谁改的。'))
    process.exit(1)
  }
  console.log(C.dim(`  目录 ${LEDGER_DIR}`))
}

/**
 * R-5：license doctor —— 签发端与客户端对账：哈希链 + 最近签发的码逐枚用
 * 随包公钥复验（证明客户端会认），并可选把台账快照复制到仓库外留痕。
 *   node tools/license-console/cli.mjs doctor [--snapshot <目录>]
 */
function cmdDoctor() {
  const problems = []
  const chain = Object.values(FILES).map(name => {
    const r = chainCheck(LEDGER_DIR, name)
    const { records } = readLedger(LEDGER_DIR, name)
    if (!r.ok) problems.push(`${name} 哈希链异常：${r.reason}`)
    return { file: name, ok: r.ok, count: records.length }
  })
  const { records: licenses } = readLedger(LEDGER_DIR, FILES.licenses)
  const checkable = licenses.filter((/** @type {any} */ r) => r && r.code && r.revokedAt === undefined).slice(-50)
  let verified = 0
  for (const r of checkable) {
    const v = verifyCode(r.code)
    if (!v.ok) problems.push(`授权 ${r.id} 用随包公钥验签失败（客户端会拒收）`)
    else verified += 1
  }
  if (AS_JSON) {
    return console.log(JSON.stringify({
      ok: problems.length === 0,
      problems,
      chain,
      verified,
      checkable: checkable.length
    }, null, 2))
  }
  console.log(C.bold('授权对账（license doctor）'))
  for (const r of chain) {
    console.log(`  ${r.ok ? C.green('✓') : C.red('✗')} ${r.file.padEnd(16)} ${String(r.count).padStart(4)} 条`)
  }
  console.log(`  ${verified ? C.green('✓') : C.yellow('·')} 最近 ${checkable.length} 枚码已用随包公钥复验 ${verified} 枚`)
  if (problems.length) {
    for (const p of problems) console.log(C.red('  ✗ ' + p))
    console.log(C.red('\n存在不一致：签过的码客户端可能不认，或台账被改过。先解决再发货。'))
    process.exit(1)
  }
  console.log(C.green('对账通过：密钥配对、哈希链完整、客户端会认最近签发的码。'))

  const snapshotDir = typeof flags.snapshot === 'string' ? flags.snapshot : ''
  if (snapshotDir) {
    fs.mkdirSync(snapshotDir, { recursive: true })
    const stamped = path.join(snapshotDir, `license-ledger-${new Date().toISOString().slice(0, 10)}.json`)
    const payload = {}
    for (const name of Object.values(FILES)) {
      payload[name] = readLedger(LEDGER_DIR, name).records
    }
    fs.writeFileSync(stamped, JSON.stringify(payload, null, 2))
    console.log(C.green(`✓ 台账快照已留痕：${stamped}（仓库外副本）`))
  } else {
    console.log(C.yellow('提示：给 --snapshot <目录> 传一个仓库外位置，每次对账顺手留一份台账副本。'))
  }
}

function cmdCustomer() {
  const sub = positional[1]
  if (sub === 'add') {
    const id = flags.id || nextCustomerId()
    guardChain()
    appendLedger(LEDGER_DIR, FILES.customers, [{
      t: 'customer', id, name: flags.name || '', contact: flags.contact || '',
      channel: flags.channel || '', note: flags.note || '', actor: ACTOR, at: nowIso()
    }])
    console.log(C.green(`✓ 已登记客户 ${id} ${flags.name || ''}`))
    return
  }
  const { records } = readLedger(LEDGER_DIR, FILES.customers)
  if (AS_JSON) return console.log(JSON.stringify(records, null, 2))
  if (!records.length) return console.log(C.dim('（还没有客户）'))
  console.log(table(records.map(r => [r.id, r.name, r.contact, r.channel || '—']), ['编号', '名称', '联系人', '渠道']))
}

function cmdOrder() {
  const sub = positional[1]
  if (sub === 'add') {
    const id = flags.id || nextOrderId()
    guardChain()
    appendLedger(LEDGER_DIR, FILES.orders, [{
      t: 'order', id, customerId: flags.customer || '', tier: flags.tier || '',
      seats: Number(flags.seats || 1), amount: flags.amount === undefined ? null : Number(flags.amount),
      currency: flags.currency || 'CNY', paidAt: flags.paid || today(),
      channel: flags.channel || '', note: flags.note || '', actor: ACTOR, at: nowIso()
    }])
    console.log(C.green(`✓ 已登记订单 ${id}（客户 ${flags.customer || '—'}，金额 ${flags.amount ?? '—'}）`))
    return
  }
  const { records } = readLedger(LEDGER_DIR, FILES.orders)
  if (AS_JSON) return console.log(JSON.stringify(records, null, 2))
  if (!records.length) return console.log(C.dim('（还没有订单）'))
  console.log(table(records.map(r => [r.id, r.customerId, r.tier, String(r.seats), String(r.amount ?? '—'), r.paidAt]),
    ['订单号', '客户', '档位', '席位', '金额', '付款日']))
}

function cmdHelp() {
  console.log(`${C.bold('授权控制台')}  ${C.dim('（阶段 1：签发内核 + 台账 + CLI）')}

  keys                                     看密钥指纹与配对结论
  selfcheck [--count 3] [--tier standard]  签一批、用随包公钥逐枚验签（发包前先跑这个）
  issue --tier <档位> --exp <YYYY-MM-DD> [--product counselor|cadre] [--seat 1] [--count 1]
        [--customer C-001] [--order O-001] [--note "备注"] [--out 文件名]
  list [--all] [--product cadre] [--tier standard] [--customer C-001] [--expiring 60]
  renew --lic <授权编号> --exp <新有效期>
  revoke --lic <授权编号> [--reason "退款"]
  verify "<激活码>"                          用随包公钥验一枚码
  chain                                    校验台账哈希链（看它有没有被改过）
  customer add --name "..." [--contact "..."] [--id C-001]
  order add --customer C-001 [--tier standard] [--seats 30] [--amount 3000]

  全局：--ledger <目录>  --json

  档位：${TIERS.join(' / ')}     产品：counselor（辅导员）/ cadre（班委）     单批上限：${MAX_BATCH}
  基础版永久免费（不激活就是基础版），通常无需签发；网页端只签标准版，CLI 保留 basic 供降级/自测。

  ${C.yellow('台账里含客户名与金额 —— 它是**独立私有仓**，不要提交进源码仓。')}`)
}

/* ────────────────────────── 入口 ────────────────────────── */

const cmd = positional[0]
const COMMANDS = {
  keys: cmdKeys, selfcheck: cmdSelfcheck, issue: cmdIssue, list: cmdList,
  renew: cmdRenew, revoke: cmdRevoke, verify: cmdVerify, chain: cmdChain,
  doctor: cmdDoctor,
  customer: cmdCustomer, order: cmdOrder, help: cmdHelp
}

if (!cmd || flags.help || cmd === 'help') cmdHelp()
else if (COMMANDS[cmd]) COMMANDS[cmd]()
else die(`不认识的命令：${cmd}\n  跑 node tools/license-console/cli.mjs help 看用法`)
