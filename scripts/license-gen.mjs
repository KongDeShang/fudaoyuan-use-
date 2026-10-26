#!/usr/bin/env node
/**
 * 辅导员工作平台 - 离线激活码生成器（1.1）
 *
 * 用法：
 *   node scripts/license-gen.mjs genkeys              # 生成密钥对
 *   node scripts/license-gen.mjs gen --tier standard --exp 2027-10-05 --seat 1 --count 5
 *
 * 密钥：
 *   · 私钥 → scripts/license-keys/private.pem（卖家留存，绝不随包发布）
 *   · 公钥 → src/main/license-public.pem（随包内置，主进程用它验签）
 *
 * 激活码格式：
 *   base64url(JSON payload) "." base64url(RSA-SHA256 签名)
 *   payload = { lic, tier, exp, seat, iss, iat, ver }
 * 输出时按 12 字符一组用**空格**分段展示，粘贴时自动去空白。
 * （不能用 "-" 分段 —— 激活码本体是 base64url，"-" 是载荷合法字符，
 *   用连字符分段会在粘贴净化时被误删，导致验签失败。）
 *
 * 安全边界：这是**离线验签**方案 —— 应用内置公钥，卖家私钥生成码；
 * 应用不联网、不回调，激活码=离线凭证。防君子不防拆包：
 * 逆向替换公钥属于自欺，因为换公钥后旧激活码全失效，等于给自己锁门。
 */
import { generateKeyPairSync, createSign, randomBytes } from 'node:crypto'
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const KEYS_DIR = join(ROOT, 'scripts', 'license-keys')
const PRIVATE_KEY = join(KEYS_DIR, 'private.pem')
const PUBLIC_KEY = join(ROOT, 'src', 'main', 'license-public.pem')

/**
 * 合法档位。与 `src/main/license.js` 的 `VALID_TIERS`、渲染层
 * `features/featureFlags.js` 的 `TIER_IDS` **必须是同一份**：
 * 生成端少一档 → 那一档的激活码根本造不出来；验签端少一档 → 造出来了也激活不了。
 * 三处口径由 `tests/tierDoc.test.js` 按源码文本比对钉住。
 */
const VALID_TIERS = ['basic', 'standard']
const VALID_PRODUCTS = ['counselor', 'cadre']

export { VALID_TIERS, VALID_PRODUCTS }

function base64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function nowIso() {
  return new Date().toISOString().slice(0, 10)
}

function segment(s) {
  // 用空格分段（不是连字符）—— 激活码本体是 base64url，'-' 是载荷字符，
  // 用连字符分段会在粘贴净化时被误删。粘贴时只去空白即可还原整串。
  return s.match(/.{1,12}/g).join(' ')
}

function generateKeys() {
  if (existsSync(PRIVATE_KEY) || existsSync(PUBLIC_KEY)) {
    console.error('密钥已存在，拒绝覆盖：先手动删除现有密钥再重跑（避免误毁已发出的激活码）。')
    process.exit(1)
  }
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  })
  mkdirSync(KEYS_DIR, { recursive: true })
  writeFileSync(PRIVATE_KEY, privateKey, 'utf8')
  writeFileSync(PUBLIC_KEY, publicKey, 'utf8')
  console.log(`私钥已生成（勿随包发布）：${PRIVATE_KEY}`)
  console.log(`公钥已生成（随包内置验签）：${PUBLIC_KEY}`)
}

function makeCode({ tier, exp, seat, iss, product }) {
  if (!VALID_TIERS.includes(tier)) throw new Error(`档位非法：${tier}（合法：${VALID_TIERS.join('/')}）`)
  if (!VALID_PRODUCTS.includes(product)) throw new Error(`产品非法：${product}（合法：${VALID_PRODUCTS.join('/')}）`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) throw new Error(`exp 格式应为 YYYY-MM-DD：${exp}`)
  if (!Number.isInteger(seat) || seat < 1) throw new Error(`seat 应为 ≥1 的整数：${seat}`)
  if (!existsSync(PRIVATE_KEY)) {
    console.error('私钥不存在，先运行 genkeys。')
    process.exit(1)
  }
  const privateKey = readFileSync(PRIVATE_KEY, 'utf8')
  const payload = { lic: `EW-${randomBytes(3).toString('hex').toUpperCase()}`, tier, exp, seat, iss: iss || 'edu-workbench', product, iat: nowIso(), ver: 1 }
  const pbuf = Buffer.from(JSON.stringify(payload), 'utf8')
  const sig = createSign('RSA-SHA256').update(pbuf).sign(privateKey)
  return `${base64url(pbuf)}.${base64url(sig)}`
}

function gen(argv) {
  const opt = {}
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i].replace(/^--/, '')
    opt[k] = argv[i + 1]
  }
  const tier = opt.tier || 'standard'
  const exp = opt.exp || '2027-10-05'
  const seat = Number(opt.seat) || 1
  const count = Math.min(Number(opt.count) || 1, 200)
  const iss = opt.iss
  const product = opt.product || 'counselor'
  const codes = []
  for (let i = 0; i < count; i++) codes.push(segment(makeCode({ tier, exp, seat, iss, product })))
  const body = codes.join('\n')
  // 同时给一个可复制的校验（payload 本身 base64url 解码成 JSON 供核对）
  const first = codes[0].replace(/-/g, '')
  const [p] = first.split('.')
  const json = Buffer.from(p, 'base64').toString('utf8')
  console.log(`已生成 ${count} 个激活码（product=${product}, tier=${tier}, exp=${exp}, seat=${seat}）\n`)
  console.log(body)
  console.log(`\n首码载荷核对：${json}`)
}

const [cmd, ...rest] = process.argv.slice(2)

/**
 * **只有被直接执行时才跑 CLI。**
 *
 * `tools/license-console` 会 import 这个文件来复用 makeCode —— 没有这道闸门，
 * 一次 import 就会连带执行下面的命令行逻辑：打印用法、甚至在参数巧合时**生成密钥**。
 * 判据用 `import.meta.url === pathToFileURL(argv[1])`，是 ESM 里判断"是否为主模块"
 * 的标准写法（CJS 的 `require.main === module` 在 ESM 下没有对应物）。
 */
const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href

if (isDirectRun) {
  if (cmd === 'genkeys') generateKeys()
  else if (cmd === 'gen') gen(rest)
  else {
    console.log('用法：\n  node scripts/license-gen.mjs genkeys\n  node scripts/license-gen.mjs gen --tier standard --exp 2027-10-05 --seat 1 --count 5')
  }
}

// 供 tools/license-console 复用：签发逻辑**只此一份**，控制台不再抄第二份
// （抄一份的那天起，档位清单就从三处变四处，tests/tierDoc.test.js 也钉不住它）。
export { makeCode, generateKeys, segment, base64url, gen }
