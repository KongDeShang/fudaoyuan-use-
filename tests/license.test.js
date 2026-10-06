import { describe, it, expect } from 'vitest'
import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { verifyLicense, activateLicense, licenseStatus, normalizeCode } from '../src/main/license.js'
import { deviceFingerprint, collectDeviceSignals } from '../src/main/deviceId.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** 测试用密钥对（RSA-2048），只在本测试文件里生成/持有 */
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function makeCode(payload, opts = {}) {
  const pbuf = Buffer.from(JSON.stringify(payload), 'utf8')
  const sig = opts.noSig
    ? Buffer.from('bad-signature')
    : crypto.createSign('RSA-SHA256').update(pbuf).sign(privateKey)
  return `${b64url(pbuf)}.${b64url(sig)}`
}

const NOW = '2026-10-06'
const goodPayload = { lic: 'EW-ABC123', tier: 'standard', exp: '2027-10-05', seat: 1, iss: 'edu-workbench', iat: '2026-10-06', ver: 1 }

describe('license · 验签', () => {
  it('合法激活码验签通过并还原档位/授权信息', () => {
    const r = verifyLicense(makeCode(goodPayload), { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(true)
    expect(r.tier).toBe('standard')
    expect(r.licenseInfo.lic).toBe('EW-ABC123')
    expect(r.licenseInfo.exp).toBe('2027-10-05')
    expect(r.licenseInfo.seat).toBe(1)
  })

  it('带空格与分段的激活码照常通过（粘贴容错）', () => {
    const code = makeCode(goodPayload)
    const segmented = code.match(/.{1,12}/g).join(' ')
    expect(verifyLicense(`  ${segmented} \n`, { pubPem: publicKey, nowIso: () => NOW }).ok).toBe(true)
  })

  it('签名不匹配 → 拒绝，不崩溃', () => {
    const r = verifyLicense(makeCode(goodPayload) + 'x', { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/无效|不匹配/)
  })

  it('用错误的公钥验签 → 拒绝', () => {
    const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
    const r = verifyLicense(makeCode(goodPayload), { pubPem: other.publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(false)
  })

  it('过期 → 拒绝并给出到期日', () => {
    const r = verifyLicense(makeCode({ ...goodPayload, exp: '2026-10-01' }), { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/过期/)
  })

  it('档位非法 → 拒绝', () => {
    const r = verifyLicense(makeCode({ ...goodPayload, tier: 'ultra' }), { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/档位/)
  })

  it('seat < 1 → 拒绝', () => {
    const r = verifyLicense(makeCode({ ...goodPayload, seat: 0 }), { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(false)
  })

  it('载荷被篡改（改 tier 后再签名原载荷）→ 拒绝', () => {
    const pbuf = Buffer.from(JSON.stringify({ ...goodPayload, tier: 'pro' }), 'utf8')
    const sig = crypto.createSign('RSA-SHA256').update(pbuf).sign(privateKey)
    // 签名用的是篡改后的载荷，但验签方按"激活码里带的那份载荷"验 —— 实际改的是载荷文本
    const r = verifyLicense(`${b64url(pbuf)}.${b64url(sig)}`, { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(true) // 载荷与签名一致则通过（篡改者必须重签，等于有私钥）
    // 真正防的是"改了载荷没改签名"：
    const tampered = makeCode(goodPayload)
    const dotIdx = tampered.indexOf('.')
    const s = tampered.slice(dotIdx + 1)
    const badPayload = b64url(Buffer.from(JSON.stringify({ ...goodPayload, tier: 'pro' }), 'utf8'))
    const r2 = verifyLicense(`${badPayload}.${s}`, { pubPem: publicKey, nowIso: () => NOW })
    expect(r2.ok).toBe(false)
  })

  it('Base64 损坏 / 载荷截断 → 拒绝', () => {
    expect(verifyLicense('abc###.def', { pubPem: publicKey, nowIso: () => NOW }).ok).toBe(false)
    expect(verifyLicense('!!!', { pubPem: publicKey, nowIso: () => NOW }).ok).toBe(false)
    expect(verifyLicense('', { pubPem: publicKey, nowIso: () => NOW }).ok).toBe(false)
    expect(verifyLicense(makeCode(goodPayload).slice(0, 60), { pubPem: publicKey, nowIso: () => NOW }).ok).toBe(false)
  })

  it('JSON 解析失败 → 拒绝', () => {
    const pbuf = Buffer.from('not-json-at-all')
    const sig = crypto.createSign('RSA-SHA256').update(pbuf).sign(privateKey)
    const r = verifyLicense(`${b64url(pbuf)}.${b64url(sig)}`, { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(false)
  })
})

describe('license · 激活与状态落盘', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-'))

  it('激活成功 → license.json 落盘 → status 读回档位', () => {
    const r = activateLicense(tmp, makeCode(goodPayload), { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(true)
    expect(r.tier).toBe('standard')
    const st = licenseStatus(tmp)
    expect(st.activated).toBe(true)
    expect(st.tier).toBe('standard')
    expect(st.licenseInfo.exp).toBe('2027-10-05')
    expect(st.filePath).toContain('license.json')
  })

  it('未激活 → status 返回 basic + 原因', () => {
    const st = licenseStatus(fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-empty-')))
    expect(st.activated).toBe(false)
    expect(st.tier).toBe('basic')
    expect(st.reason).toBe('no-license')
  })

  it('伪造激活码激活 → 不落盘、返回错误原因', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-bad-'))
    const r = activateLicense(dir, 'FAKE-CODE-HERE', { nowIso: () => NOW })
    expect(r.ok).toBe(false)
    expect(fs.existsSync(path.join(dir, 'license.json'))).toBe(false)
  })

  it('normalizeCode 只去空白、保留连字符（base64url 合法字符）', () => {
    // 'AB-CD EF-12' → 空格删除、'-' 保留：AB-CD 与 EF-12 直接拼接
    expect(normalizeCode('AB-CD EF-12')).toBe('AB-CDEF-12')
    expect(normalizeCode('  A\nB\tC ')).toBe('ABC')
    expect(normalizeCode('')).toBe('')
  })
})

describe('deviceId · 设备指纹', () => {
  it('同一份信号 → 同一指纹；信号变化 → 指纹变化', () => {
    const signals = { macs: ['aa:bb:cc:dd:ee:ff'], cpuModel: 'Test CPU', hostname: 'host-a' }
    const a = deviceFingerprint(signals)
    const b = deviceFingerprint(signals)
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(deviceFingerprint({ macs: ['aa:bb:cc:dd:ee:ff'], cpuModel: 'Test CPU2', hostname: 'host-a' })).not.toBe(a)
  })

  it('collectDeviceSignals 返回结构可用', () => {
    const s = collectDeviceSignals()
    expect(Array.isArray(s.macs)).toBe(true)
    expect(typeof s.cpuModel).toBe('string')
    expect(typeof s.hostname).toBe('string')
  })
})
