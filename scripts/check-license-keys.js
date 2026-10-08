#!/usr/bin/env node
/**
 * 授权密钥配对自检：手上的私钥能不能签出**随包公钥认的**激活码。
 *
 * ── 为什么需要它 ────────────────────────────────────────────────
 * 授权走的是**离线验签**（见 src/main/license.js）：公钥打进安装包，私钥只在卖方手上。
 * 两者一旦不配对，症状是「**每一枚激活码都提示无效**」—— 而构建、安装、启动、界面
 * 全都正常，没有任何一处会报错。只有用户输了码才发现，那时包已经发出去了。
 *
 * 最容易踩的正是**轮换密钥之后忘了重新构建**：
 *   · 构建发生在轮换之前 → 包里是**旧公钥**；
 *   · 轮换之后用**新私钥**签发 → 签出来的码在用户那里一律验签失败。
 *
 * 所以这道检查有两个落点，缺一不可：
 *   · 本脚本 —— 验**工作区里这一对**（私钥 ↔ src/main/license-public.pem），
 *     适合手动/上线前自查，也能在 release 的门禁里**快速失败**（省掉四分钟构建）；
 *   · scripts/verify-package.mjs 里的同名检查 —— 验**包里那份**公钥与本地私钥，
 *     它才盖得住"先构建、后轮换"这半件事（那时工作区里这一对是自洽的）。
 *
 * ── 退出码 ────────────────────────────────────────────────────
 *   0 = 配对；**或本地没有私钥**（构建不需要私钥 —— 它在 .gitignore 里，
 *       干净 clone 上本来就没有，"跳过"不是错误）
 *   1 = **不配对**：密钥被换过一半，这种包发出去就是废的
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const ROOT = path.resolve(__dirname, '..')
const PUB = path.join(ROOT, 'src', 'main', 'license-public.pem')
const PRIV = path.join(ROOT, 'scripts', 'license-keys', 'private.pem')

/** 密钥指纹：SPKI DER 的 sha256 前 16 位十六进制 —— 给人比对用，不是安全边界 */
function fingerprint(pem) {
  const der = crypto.createPublicKey(pem).export({ type: 'spki', format: 'der' })
  return 'SHA256:' + crypto.createHash('sha256').update(der).digest('hex').slice(0, 16)
}

function fail(msg) {
  console.error(`✗ ${msg}`)
  process.exit(1)
}

if (!fs.existsSync(PUB)) {
  fail(`找不到随包公钥：${path.relative(ROOT, PUB)}\n` +
    '  主进程靠它验签，缺了它任何激活码都激活不了。')
}

const pubPem = fs.readFileSync(PUB, 'utf8')

let privPem
try {
  privPem = fs.readFileSync(PRIV, 'utf8')
} catch (_) {
  console.log(`· 跳过：本地没有私钥（${path.relative(ROOT, PRIV)}）。`)
  console.log('  构建不需要私钥；要签发激活码时再把它放回来。')
  process.exit(0)
}

// 1) 先比结构：私钥推导出的公钥应当与随包公钥逐字节相同（消息能指到具体是哪两把）
let derived
try {
  derived = crypto.createPublicKey(crypto.createPrivateKey(privPem)).export({ type: 'spki', format: 'pem' })
} catch (e) {
  fail(`私钥读不出来（${path.relative(ROOT, PRIV)}）：${(e && e.message) || e}`)
}

if (derived.trim() !== pubPem.trim()) {
  fail(
    '私钥与随包公钥**不配对** —— 用这把私钥签出的激活码，在装了这个包的应用上一律验签失败。\n' +
    `  私钥推导出的公钥指纹：${fingerprint(derived)}\n` +
    `  随包公钥指纹：        ${fingerprint(pubPem)}\n` +
    '  多半是"密钥被换过一半"：换了私钥忘了换公钥，或反过来。\n' +
    '  修法：node scripts/license-gen.mjs genkeys 重新生成一对（需先删掉旧的 private.pem），\n' +
    '        然后**重新构建** —— 已经打出去的包里的旧公钥换不掉。'
  )
}

// 2) 再走一遍与客户端**完全相同**的签名/验签路径。
//    上面的结构比对已经够判定了，但这一步能连带证明算法、编码、padding 也对得上 ——
//    而客户端用的正是 crypto.verify('RSA-SHA256', ...)（见 license.js）。
const probe = Buffer.from(JSON.stringify({
  lic: 'SELF-CHECK', tier: 'standard', exp: '2099-01-01', seat: 1
}), 'utf8')
let verified = false
try {
  const sig = crypto.sign('RSA-SHA256', probe, crypto.createPrivateKey(privPem))
  verified = crypto.verify('RSA-SHA256', probe, pubPem, sig)
} catch (e) {
  fail(`签名/验签过程本身出错：${(e && e.message) || e}`)
}
if (!verified) {
  fail('私钥签出的码用随包公钥验不过 —— 与上面的比对结论不一致，先查清再发包。')
}

console.log(`✓ 授权密钥配对：私钥 ${fingerprint(privPem)} → 随包公钥 ${fingerprint(pubPem)}`)
console.log('  （已用与客户端同一条路径签验过一枚测试载荷）')
