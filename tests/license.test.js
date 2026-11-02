import { describe, it, expect, afterAll } from 'vitest'
import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { verifyLicense, activateLicense, licenseStatus, normalizeCode } from '../src/main/license.js'
import { registerLicenseIpc } from '../src/main/licenseIpc.js'
import { deviceFingerprint, collectDeviceSignals, deviceParts, deviceIdentity, sameDevice } from '../src/main/deviceId.js'
import { readIds, loadRevokedIds, normalizeLicId } from '../src/main/startup/revoked.js'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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
const goodPayload = { lic: 'EW-ABC123', tier: 'standard', exp: '2027-10-05', seat: 1, iss: 'edu-workbench', iat: '2026-10-06', ver: 1, product: 'counselor' }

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

  it('旧 team 授权码可继续验签，并归一化为 standard', () => {
    const r = verifyLicense(makeCode({ ...goodPayload, tier: 'team' }), { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(true)
    expect(r.tier).toBe('standard')
  })

  it('无 product 的旧版激活码 → 作废', () => {
    const { product: _product, ...legacy } = goodPayload
    const r = verifyLicense(makeCode(legacy), { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/作废|产品标识/)
  })

  it('跨产品激活码 → 拒绝（counselor 安装不认 cadre 码）', () => {
    const r = verifyLicense(makeCode({ ...goodPayload, product: 'cadre' }), { pubPem: publicKey, nowIso: () => NOW })
    expect(r.ok).toBe(true)
    expect(r.product).toBe('cadre')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-product-'))
    const st = activateLicense(dir, makeCode({ ...goodPayload, product: 'cadre' }), { pubPem: publicKey, nowIso: () => NOW, product: 'counselor' })
    expect(st.ok).toBe(false)
    expect(st.reason).toMatch(/产品/)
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

  /** status 现在每次都复验签名，所以要带上测试密钥 + 固定的"今天" */
  const deps = { pubPem: publicKey, nowIso: () => NOW }

  it('激活成功 → license.json 落盘 → status 读回档位', () => {
    const r = activateLicense(tmp, makeCode(goodPayload), deps)
    expect(r.ok).toBe(true)
    expect(r.tier).toBe('standard')
    const st = licenseStatus(tmp, deps)
    expect(st.activated).toBe(true)
    expect(st.tier).toBe('standard')
    expect(st.licenseInfo.exp).toBe('2027-10-05')
    expect(st.filePath).toContain('license.json')
  })

  it('落盘的那份文件里存着原始激活码（否则下次开机无从复验）', () => {
    const raw = JSON.parse(fs.readFileSync(path.join(tmp, 'license.json'), 'utf8'))
    expect(typeof raw.code).toBe('string')
    expect(raw.code.length).toBeGreaterThan(10)
  })

  it('回归：手改 license.json 把 tier 改成 pro → 不生效', () => {
    // 原先 loadLicense 只看到 activated === true 就把 data.tier 原样交出去，
    // 而这个文件在用户的 userData 目录里、记事本就能改 —— 等于最高档白送。
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-tamper-'))
    activateLicense(dir, makeCode(goodPayload), deps)
    const p = path.join(dir, 'license.json')
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'))
    raw.tier = 'pro'
    raw.licenseInfo = { ...raw.licenseInfo, exp: '2099-01-01' }
    fs.writeFileSync(p, JSON.stringify(raw), 'utf8')

    const st = licenseStatus(dir, deps)
    expect(st.activated).toBe(true)
    expect(st.tier).toBe('standard')          // 仍是签名里的档位
    expect(st.licenseInfo.exp).toBe('2027-10-05')
  })

  it('回归：过期后自动降级（exp 只在激活那一刻看过一次，之后永不失效）', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-exp-'))
    activateLicense(dir, makeCode({ ...goodPayload, exp: '2026-10-01' }), { pubPem: publicKey, nowIso: () => '2026-09-30' })
    // 到期日当天仍然有效（exp 是"有效期至"含当天，见 verifyLicense 的 exp < today 判定）
    expect(licenseStatus(dir, { pubPem: publicKey, nowIso: () => '2026-10-01' }).activated).toBe(true)
    // 第二天起失效 → 降级到 basic，并说明原因
    const st = licenseStatus(dir, { pubPem: publicKey, nowIso: () => '2026-10-02' })
    expect(st.activated).toBe(false)
    expect(st.tier).toBe('basic')
    expect(st.reason).toMatch(/过期/)
  })

  it('回归：删掉 code 字段不能变成"跳过验签"的开关', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-nocode-'))
    activateLicense(dir, makeCode(goodPayload), deps)
    const p = path.join(dir, 'license.json')
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'))
    delete raw.code
    fs.writeFileSync(p, JSON.stringify(raw), 'utf8')

    const st = licenseStatus(dir, deps)
    expect(st.activated).toBe(false)
    expect(st.needsReactivation).toBe(true)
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

describe('license · 设备绑定（加固）', () => {
  const deps = { pubPem: publicKey, nowIso: () => NOW }
  // 两台不同的"机器"（测试注入，绕过真实硬件采集）
  const devA = { fingerprint: 'f'.repeat(64), parts: { mac: 'mac-A', cpu: 'cpu-A', host: 'host-A' } }
  const devB = { fingerprint: 'e'.repeat(64), parts: { mac: 'mac-B', cpu: 'cpu-B', host: 'host-B' } }

  it('激活记录设备指纹 → 同一台设备读回状态正常', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-bind-'))
    const r = activateLicense(dir, makeCode(goodPayload), { ...deps, device: devA })
    expect(r.ok).toBe(true)
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'license.json'), 'utf8'))
    expect(raw.deviceId).toBe(devA.fingerprint)
    expect(raw.deviceParts).toEqual(devA.parts)
    expect(licenseStatus(dir, { ...deps, device: devA }).activated).toBe(true)
  })

  it('拷目录换机：授权绑定 A，在 B 上 → 判未激活、需重新激活', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-bind-copy-'))
    activateLicense(dir, makeCode(goodPayload), { ...deps, device: devA })
    const st = licenseStatus(dir, { ...deps, device: devB })
    expect(st.activated).toBe(false)
    expect(st.tier).toBe('basic')
    expect(st.needsReactivation).toBe(true)
    expect(st.reason).toMatch(/设备/)
  })

  it('回归：老授权（无 deviceId）不因新校验失效，仍可激活', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-bind-legacy-'))
    activateLicense(dir, makeCode(goodPayload), { ...deps, device: devA })
    const p = path.join(dir, 'license.json')
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'))
    delete raw.deviceId
    delete raw.deviceParts
    fs.writeFileSync(p, JSON.stringify(raw), 'utf8')
    // 即使在"另一台"机器上，老授权没有绑定信息 → 依然有效（向后兼容）
    expect(licenseStatus(dir, { ...deps, device: devB }).activated).toBe(true)
  })

  it('P0-7：2026-11-02 起签发的新码删掉 deviceId 即失效（不再"删字段绕过"）', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-bind-new-'))
    const newPayload = { ...goodPayload, iat: '2026-11-05', lic: 'EW-NEW001' }
    activateLicense(dir, makeCode(newPayload), { ...deps, device: devA })
    const p = path.join(dir, 'license.json')
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'))
    delete raw.deviceId
    delete raw.deviceParts
    fs.writeFileSync(p, JSON.stringify(raw), 'utf8')
    const st = licenseStatus(dir, { ...deps, device: devB })
    expect(st.activated).toBe(false)
    expect(st.needsReactivation).toBe(true)
    expect(st.reason).toMatch(/设备绑定/)
  })

  it('回归：设备分量轻微变化（改主机名）不误杀', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lic-bind-renamed-'))
    activateLicense(dir, makeCode(goodPayload), { ...deps, device: devA })
    const renamed = { fingerprint: 'x'.repeat(64), parts: { ...devA.parts, host: 'renamed-host' } }
    expect(licenseStatus(dir, { ...deps, device: renamed }).activated).toBe(true)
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

describe('deviceId · 换机判定的容错', () => {
  const base = { macs: ['aa:bb:cc:dd:ee:ff'], cpuModel: 'Test CPU', hostname: 'host-a' }

  it('整串指纹对不上 ≠ 换了机器：插拔网卡仍判同一台', () => {
    // 这就是原缺陷：整串指纹是三者合一，换个网卡整串全变，
    // 旧实现直接判换机 → 静默掐掉剩余试用天数
    const plugged = { macs: ['aa:bb:cc:dd:ee:ff', '11:22:33:44:55:66'], cpuModel: 'Test CPU', hostname: 'host-a' }
    expect(deviceFingerprint(plugged)).not.toBe(deviceFingerprint(base))
    const r = sameDevice(deviceParts(base), deviceParts(plugged))
    expect(r.same).toBe(true)
    expect(r.changed).toEqual(['mac'])
    expect(r.text).toContain('网卡')
  })

  it('改机器名仍判同一台（网卡 + CPU 对得上）', () => {
    const r = sameDevice(deviceParts(base), deviceParts({ ...base, hostname: 'host-renamed' }))
    expect(r.same).toBe(true)
    expect(r.changed).toEqual(['host'])
  })

  it('CPU 与主机名同时变了 → 判换机，并说清是哪几项对不上', () => {
    const r = sameDevice(deviceParts(base), deviceParts({ ...base, cpuModel: 'Other CPU', hostname: 'other-host' }))
    expect(r.same).toBe(false)
    expect(r.changed.sort()).toEqual(['cpu', 'host'])
    expect(r.text).toContain('CPU')
    expect(r.text).toContain('主机名')
    // 文案不是"已过期"这种什么都没说的句子
    expect(r.text).not.toMatch(/^过期$/)
  })

  it('只有网卡一项可比且对不上 → 判换机（够不着容错门槛）', () => {
    const r = sameDevice(
      { mac: 'aaa' },
      { mac: 'bbb' }
    )
    expect(r.same).toBe(false)
  })

  it('没有网卡的机器（全是虚拟网卡）：只剩 CPU + 主机名，两者都得对上才算同一台', () => {
    const noMac = { macs: [], cpuModel: 'Test CPU', hostname: 'host-a' }
    const parts = deviceParts(noMac)
    // 网卡集合为空时不产生 mac 分量 —— 否则"两台都没网卡"会凭空多出一个命中项，
    // 让"网卡对上了"变成恒真，1-of-3 的容错门槛就缩成了"主机名对上就行"
    expect(parts.mac).toBeUndefined()
    // 关键：这里**不能**因为"少了网卡"就放宽。校园里同一型号 CPU、机器名各异
    // 的机器一抓一把，只剩一个分量对上不足以说明是同一台。
    expect(sameDevice(parts, deviceParts({ macs: [], cpuModel: 'Test CPU', hostname: 'host-b' })).same).toBe(false)
    expect(sameDevice(parts, deviceParts({ macs: [], cpuModel: 'Test CPU', hostname: 'host-a' })).same).toBe(true)
  })

  it('任一侧没有分量摘要（老记录/采集失败）→ 无从判定，按同一台处理', () => {
    expect(sameDevice(null, deviceParts(base)).same).toBe(true)
    expect(sameDevice(deviceParts(base), null).same).toBe(true)
    expect(sameDevice({}, {}).same).toBe(true)
    expect(sameDevice(deviceParts(base), deviceParts(base)).text).toBe('')
  })

  it('分量摘要是摘要，不是原值', () => {
    const parts = deviceParts(base)
    expect(parts.host).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(parts)).not.toContain('host-a')
  })

  it('deviceIdentity 一次给整串 + 分量', () => {
    const id = deviceIdentity(base)
    expect(id.fingerprint).toBe(deviceFingerprint(base))
    expect(id.parts).toEqual(deviceParts(base))
  })

  /**
   * 审计 L4：**只有网卡一项可比**时，网卡对上就算同一台。
   *
   * 原判据两个子句都要求 cpu/host 可比，于是在"老记录只存了网卡摘要"或
   * "那两项采集失败"时恒判换机 —— 静默掐掉剩余试用天数。而一项都比不了时
   * 反而是按同一台处理的，逻辑上自相矛盾：能比的只有一项且它命中了，
   * 结果还不如一项都比不了。
   */
  it('只有网卡一项可比且**对上了** → 同一台（不能因为凑不齐两项就判换机）', () => {
    const r = sameDevice({ mac: 'aaa' }, { mac: 'aaa' })
    expect(r.same).toBe(true)
    expect(r.matched).toEqual(['mac'])
    expect(r.changed).toEqual([])
  })

  it('对照：只有网卡一项可比但**对不上** → 仍然判换机（容错不能变成无条件放行）', () => {
    expect(sameDevice({ mac: 'aaa' }, { mac: 'bbb' }).same).toBe(false)
  })
})

/**
 * 审计 L3：吊销名单的归一化。
 *
 * 名单是**人写的**（手工编辑、从聊天记录粘贴），可能出现小写写法或前后空格；
 * 而比对侧一直是精确匹配 —— 名单里写偏一个字符，本该吊销的激活码照常可用，
 * **无日志、无提示**。吊销是安全控制，静默不命中是它最坏的失败形态。
 */
describe('吊销名单归一化（审计 L3）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'edu-revoked-'))
  afterAll(() => { try { rmSync(dir, { recursive: true, force: true }) } catch (_) {} })

  it('readIds 把小写 / 带空格的写法归一到同一个键，非字符串条目丢掉', () => {
    const file = join(dir, 'revoked.json')
    writeFileSync(file, JSON.stringify({ lic: ['  EW-AB12CD  ', 'ew-cd34ef', '', 123] }))
    expect(readIds(file).sort()).toEqual(['ew-ab12cd', 'ew-cd34ef'])
  })

  it('loadRevokedIds 里查得到归一化后的编号（两侧同一把尺子）', () => {
    const file = join(dir, 'revoked.json')
    writeFileSync(file, JSON.stringify({ lic: [' EW-AB12CD '] }))
    const set = loadRevokedIds(dir)
    // 名单里写的是大写带空格，比对侧拿小写来查 —— 归一之前这里是 miss
    expect(set.has(normalizeLicId('ew-ab12cd'))).toBe(true)
    expect(set.has('ew-ab12cd')).toBe(true)
  })

  it('名单文件坏掉时按空名单处理（不能因此拦掉正常授权）', () => {
    const file = join(dir, 'broken.json')
    writeFileSync(file, '{ 这不是 JSON')
    expect(readIds(file)).toEqual([])
  })
})

describe('license:device IPC · 回给渲染层的形状', () => {
  function collector() {
    const handlers = new Map()
    return {
      ipcMain: { handle: (c, fn) => handlers.set(c, fn) },
      call: (c, ...a) => handlers.get(c)({ senderFrame: { url: 'http://localhost:5173/#/' } }, ...a)
    }
  }
  function setup() {
    const c = collector()
    registerLicenseIpc({
      ipcMain: c.ipcMain,
      assertTrusted: () => {},
      userDataDir: () => fs.mkdtempSync(path.join(os.tmpdir(), 'ew-licipc-')),
      nowIso: () => NOW
    })
    return c
  }

  it('回归：回的是 { ok, fingerprint, parts }，不是裸字符串', () => {
    // 渲染层读的是 d.fingerprint + d.ok。之前回裸字符串 → d.ok 恒为 undefined，
    // 真指纹一次都没进过试用记录（永远是 'local-browser'），防换机继承形同虚设。
    const r = setup().call('license:device')
    expect(r.ok).toBe(true)
    expect(typeof r.fingerprint).toBe('string')
    expect(r.fingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(r.parts).toBeTruthy()
  })

  it('带上锚点摘要 → 顺手回一个 match 结论', () => {
    const r = setup().call('license:device', { mac: 'deadbeef', cpu: 'c0ffee', host: 'f00d' })
    expect(r.match).toBeTruthy()
    expect(r.match.same).toBe(false)
    expect(r.match.changed.sort()).toEqual(['cpu', 'host', 'mac'])
  })

  it('不给锚点（首启）→ match 判为同一台，不是换机', () => {
    const r = setup().call('license:device')
    expect(r.match.same).toBe(true)
  })
})
