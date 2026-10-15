import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerLockIpc, PIN_RE, RESET_CONFIRM, normalizeRecovery } from '../src/main/startup/lockStore.js'

/**
 * 界面锁 IPC（2.3.4 · E6 加固后）。
 *
 * 加固前这一组 handler 是全项目唯一没过 assertTrusted 的模块：clearPin 不验当前
 * PIN 就能摘锁、verify 可以无限次暴力猜 4 位数字。这组用例钉住四件事：
 * 来源校验对每个 handler 都生效；摘锁/换锁必须先验旧 PIN；失败攒满 5 次进入退避
 * （正确 PIN 在退避期内也进不来）；落盘内容只有盐和哈希，没有明文。
 */

function fakeIpc() {
  const handlers = new Map()
  return {
    handle: (channel, fn) => handlers.set(channel, fn),
    // async：同步 handler 的 throw 也要变成 rejection（真实 ipcMain.handle 的语义）
    call: async (channel, payload, trusted = true) => handlers.get(channel)({ sender: {}, trusted }, payload)
  }
}

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'lock-store-'))
  const ipc = fakeIpc()
  let untrusted = 0
  registerLockIpc({
    ipcMain: ipc,
    userDataDir: () => dir,
    assertTrusted: (event) => {
      if (!event || event.trusted !== true) { untrusted += 1; throw new Error('untrusted') }
    }
  })
  return { dir, ipc, untrustedCount: () => untrusted }
}

const OLD = '1357'
const NEW = '2468'

async function setFirstPin(ipc, pin) {
  const r = await ipc.call('lock:setPin', { pin })
  expect(r.ok).toBe(true)
  return r
}

describe('lock: 来源校验（E6 ①）', () => {
  it('八个 handler 对未信任来源一律抛错', async () => {
    const { ipc, untrustedCount } = setup()
    for (const [ch, payload] of [
      ['lock:get', undefined],
      ['lock:setPin', { pin: '1234' }],
      ['lock:clearPin', { currentPin: '1234' }],
      ['lock:verify', { pin: '1234' }],
      ['lock:verifyRecovery', { code: 'ABCD2345' }],
      ['lock:resetLock', { confirm: 'RESET-LOCK' }],
      ['lock:setOnboarded', undefined],
      ['lock:setPolicy', { idleMinutes: 10 }]
    ]) {
      await expect(ipc.call(ch, payload, false)).rejects.toThrow('untrusted')
    }
    expect(untrustedCount()).toBe(8)
  })
})

describe('lock: 自动上锁策略（J2）', () => {
  it('默认策略：启动要求解锁、唤醒后锁定、离开 10 分钟', async () => {
    const { ipc } = setup()
    const st = await ipc.call('lock:get')
    expect(st.policy).toEqual({ startupLock: true, lockOnResume: true, idleMinutes: 10 })
  })

  it('setPolicy 保存并归一化：非法 idleMinutes 回落 10，布尔缺省为 true', async () => {
    const { ipc } = setup()
    let r = await ipc.call('lock:setPolicy', { startupLock: false, lockOnResume: false, idleMinutes: 5 })
    expect(r.ok).toBe(true)
    expect(r.policy).toEqual({ startupLock: false, lockOnResume: false, idleMinutes: 5 })
    r = await ipc.call('lock:setPolicy', { idleMinutes: 7 })
    expect(r.policy).toEqual({ startupLock: true, lockOnResume: true, idleMinutes: 10 })
    expect((await ipc.call('lock:get')).policy.idleMinutes).toBe(10)
  })

  it('策略与 PIN 互不干扰：设 PIN、关锁都保留已保存的策略', async () => {
    const { ipc } = setup()
    await ipc.call('lock:setPolicy', { startupLock: true, lockOnResume: true, idleMinutes: 30 })
    await setFirstPin(ipc, OLD)
    expect((await ipc.call('lock:get')).policy.idleMinutes).toBe(30)
    await ipc.call('lock:clearPin', { currentPin: OLD })
    expect((await ipc.call('lock:get')).policy.idleMinutes).toBe(30)
  })
})

describe('lock: 摘锁 / 换锁必须验旧 PIN（E6 ②）', () => {
  it('首次设 PIN 不需要旧 PIN（引导路径）', async () => {
    const { ipc } = setup()
    const r = await setFirstPin(ipc, OLD)
    expect(r.pinSet).toBe(true)
  })

  it('已设 PIN：clearPin 不带旧 PIN → 拒，锁还在', async () => {
    const { ipc } = setup()
    await setFirstPin(ipc, OLD)
    const r = await ipc.call('lock:clearPin', {})
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('current-pin')
    expect((await readLockFrom(ipc)).pinSet).toBe(true)
  })

  it('已设 PIN：clearPin 旧 PIN 正确 → 摘掉', async () => {
    const { ipc } = setup()
    await setFirstPin(ipc, OLD)
    const r = await ipc.call('lock:clearPin', { currentPin: OLD })
    expect(r.ok).toBe(true)
    expect(r.pinSet).toBe(false)
  })

  it('已设 PIN：setPin 不带旧 PIN → 拒（换 PIN 不能顶掉旧密码）', async () => {
    const { ipc } = setup()
    await setFirstPin(ipc, OLD)
    const r = await ipc.call('lock:setPin', { pin: NEW })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('current-pin')
  })

  it('已设 PIN：旧 PIN 对 → 换成新 PIN，旧 PIN 从此失效', async () => {
    const { ipc } = setup()
    await setFirstPin(ipc, OLD)
    const r = await ipc.call('lock:setPin', { pin: NEW, currentPin: OLD })
    expect(r.ok).toBe(true)
    expect((await ipc.call('lock:verify', { pin: OLD })).ok).toBe(false)
    expect((await ipc.call('lock:verify', { pin: NEW })).ok).toBe(true)
  })
})

describe('lock: 失败退避（E6 ③）', () => {
  it('连错 5 次后退避：正确 PIN 在退避期内也进不来', async () => {
    const { ipc } = setup()
    await setFirstPin(ipc, OLD)
    for (let i = 0; i < 5; i++) {
      const r = await ipc.call('lock:verify', { pin: '0000' })
      expect(r.ok).toBe(false)
    }
    const blocked = await ipc.call('lock:verify', { pin: OLD })
    expect(blocked.ok).toBe(false)
    expect(blocked.lockedFor).toBeGreaterThan(0)
  })

  it('校验成功清零失败计数', async () => {
    const { ipc } = setup()
    await setFirstPin(ipc, OLD)
    await ipc.call('lock:verify', { pin: '0000' })
    await ipc.call('lock:verify', { pin: '0000' })
    const ok = await ipc.call('lock:verify', { pin: OLD })
    expect(ok.ok).toBe(true)
    // 再错 4 次（不是 5 次）不该触发退避 —— 说明计数确实被清过零
    for (let i = 0; i < 4; i++) await ipc.call('lock:verify', { pin: '0000' })
    const r = await ipc.call('lock:verify', { pin: OLD })
    expect(r.ok).toBe(true)
  })

  it('未设 PIN 时 verify 一律放行（与原行为一致）', async () => {
    const { ipc } = setup()
    const r = await ipc.call('lock:verify', { pin: '9999' })
    expect(r.ok).toBe(true)
  })
})

describe('lock: 落盘只有盐和哈希（E6 补充）', () => {
  it('lock.json 里没有明文 PIN', async () => {
    const { dir, ipc } = setup()
    await setFirstPin(ipc, OLD)
    const raw = readFileSync(join(dir, 'lock.json'), 'utf8')
    // ⚠️ 不能对 raw 做裸子串匹配：hash / recoveryHash 是随机 hex，偶尔会
    // "碰巧包含" 4 位数字（2026-10-15 实测撞过一次：…af1357… 把**正确**的
    // 实现判成失败）。明文若落盘会以带引号的字符串出现，按 JSON 值的形态查。
    expect(raw).not.toContain(`"${OLD}"`)
    expect(JSON.parse(raw).hash).toBeDefined()
    expect(JSON.parse(raw).salt).toBeDefined()
  })
})

describe('lock: PIN 规则不变', () => {
  it('4–6 位数字合法，其余拒绝', () => {
    expect('1234').toMatch(PIN_RE)
    expect('123456').toMatch(PIN_RE)
    expect('123').not.toMatch(PIN_RE)
    expect('1234567').not.toMatch(PIN_RE)
    expect('12a4').not.toMatch(PIN_RE)
  })
})

/** 从 handler 侧读当前锁状态（readLock 需要目录；借 setup 闭包里的 dir 不方便，直接重建） */
function readLockFrom(ipc) {
  // lock:get 只回两个布尔，这里用同一个 handler 读即可
  return ipc.call('lock:get')
}

/**
 * 忘记 PIN 的两条出路（2.4 新增）。
 *
 * 在这之前，"忘记 PIN"没有任何解法：界面上只有「解锁」一个按钮，
 * 唯一的办法是手工删 `%APPDATA%\edu-workbench\lock.json` —— 而这句话
 * 在界面和文档里一个字都没有。这一组把两条出路钉住：
 *   ① 找回码（设置时签发一次、只存哈希、换 PIN 即轮换）；
 *   ② 重置界面锁（连找回码也没留下时的最后一条，带确认口令）。
 * 同时钉住它们**不削弱既有防线**：找回码与 PIN 共用同一套失败退避。
 */
describe('lock: 忘记 PIN —— 找回码', () => {
  it('设 PIN 时签发找回码：明文只回一次，文件里只有哈希', async () => {
    const { dir, ipc } = setup()
    const r = await ipc.call('lock:setPin', { pin: OLD })
    expect(r.ok).toBe(true)
    expect(typeof r.recoveryCode).toBe('string')
    expect(r.recoveryCode.length).toBeGreaterThanOrEqual(6)

    const raw = readFileSync(join(dir, 'lock.json'), 'utf8')
    // 明文 PIN 与明文找回码都不许落盘（按 JSON 值形态查，理由同上一条用例）
    expect(raw).not.toContain(`"${OLD}"`)
    expect(raw).not.toContain(`"${r.recoveryCode}"`)
    expect(JSON.parse(raw).recoveryHash).toBeTruthy()
    expect(JSON.parse(raw).recoverySalt).toBeTruthy()
    // lock:get 要告诉界面"这台机器有找回码"
    expect((await readLockFrom(ipc)).hasRecovery).toBe(true)
  })

  it('正确的找回码 → 清掉 PIN（数据不涉及，onboarded 保留）', async () => {
    const { ipc } = setup()
    await ipc.call('lock:setOnboarded')
    const r0 = await ipc.call('lock:setPin', { pin: OLD })
    const r = await ipc.call('lock:verifyRecovery', { code: r0.recoveryCode })
    expect(r.ok).toBe(true)
    expect(r.pinSet).toBe(false)
    const st = await readLockFrom(ipc)
    expect(st.pinSet).toBe(false)
    // 引导标记不能被"清锁"带走 —— 那会让用户重看一遍引导
    expect(st.onboarded).toBe(true)
    // 锁没了之后 verify 一律放行（与"从没设过 PIN"同一语义）
    expect((await ipc.call('lock:verify', { pin: '9999' })).ok).toBe(true)
  })

  it('大小写/空格/连字符都容错（抄回来的码不该因为这些进不去）', async () => {
    const { ipc } = setup()
    const r0 = await ipc.call('lock:setPin', { pin: OLD })
    const code = r0.recoveryCode
    const messy = ` ${code.toLowerCase().slice(0, 4)}-${code.slice(4)} `
    expect(normalizeRecovery(messy)).toBe(code)
    const r = await ipc.call('lock:verifyRecovery', { code: messy })
    expect(r.ok).toBe(true)
  })

  it('换 PIN 会**轮换**找回码：旧码从此失效', async () => {
    const { ipc } = setup()
    const first = await ipc.call('lock:setPin', { pin: OLD })
    const second = await ipc.call('lock:setPin', { pin: NEW, currentPin: OLD })
    expect(second.recoveryCode).not.toBe(first.recoveryCode)
    // 旧码不再开门
    const r = await ipc.call('lock:verifyRecovery', { code: first.recoveryCode })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('wrong')
    // 新码可以
    expect((await ipc.call('lock:verifyRecovery', { code: second.recoveryCode })).ok).toBe(true)
  })

  it('错的找回码 → 拒；且与 PIN **共用**同一套失败退避（不能绕过限次）', async () => {
    const { ipc } = setup()
    const r0 = await ipc.call('lock:setPin', { pin: OLD })
    for (let i = 0; i < 5; i++) {
      const r = await ipc.call('lock:verifyRecovery', { code: 'WRONGWRONG' })
      expect(r.ok).toBe(false)
      expect(r.reason).toBe('wrong')
    }
    // 退避期里连**正确**的找回码也进不来
    const blocked = await ipc.call('lock:verifyRecovery', { code: r0.recoveryCode })
    expect(blocked.ok).toBe(false)
    expect(blocked.reason).toBe('locked')
    expect(blocked.lockedFor).toBeGreaterThan(0)
  })

  it('旧版本设的锁没有找回码 → 明说 no-recovery（不许含糊过去）', async () => {
    const { dir, ipc } = setup()
    await ipc.call('lock:setPin', { pin: OLD })
    // 模拟旧格式：把两个字段抹掉
    const p = join(dir, 'lock.json')
    const obj = JSON.parse(readFileSync(p, 'utf8'))
    delete obj.recoveryHash
    delete obj.recoverySalt
    writeFileSync(p, JSON.stringify(obj), 'utf8')

    const st = await readLockFrom(ipc)
    expect(st.hasRecovery).toBe(false)
    const r = await ipc.call('lock:verifyRecovery', { code: 'ANYCODE1' })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('no-recovery')
  })

  it('关掉界面锁同时作废找回码（没有 PIN 了，不该还留一张能开锁的码）', async () => {
    const { ipc } = setup()
    const r0 = await ipc.call('lock:setPin', { pin: OLD })
    await ipc.call('lock:clearPin', { currentPin: OLD })
    expect((await readLockFrom(ipc)).hasRecovery).toBe(false)
    const r = await ipc.call('lock:verifyRecovery', { code: r0.recoveryCode })
    // 锁已经没了 → 视为成功（与 verify「没设 PIN 就放行」同一语义）
    expect(r.ok).toBe(true)
    expect(r.reason).toBe('no-pin')
  })
})

describe('lock: 忘记 PIN —— 重置界面锁（最后一条出路）', () => {
  it('不带确认口令 → 拒（这一下会把门整个摘掉，必须是显式动作）', async () => {
    const { ipc } = setup()
    await ipc.call('lock:setPin', { pin: OLD })
    for (const payload of [{}, { confirm: '' }, { confirm: 'yes' }, undefined]) {
      const r = await ipc.call('lock:resetLock', payload)
      expect(r.ok, JSON.stringify(payload)).toBe(false)
      expect(r.reason).toBe('need-confirm')
    }
    expect((await readLockFrom(ipc)).pinSet).toBe(true)
  })

  it('带确认口令 → 清掉 PIN（保留 onboarded），不需要任何旧凭据', async () => {
    const { ipc } = setup()
    await ipc.call('lock:setOnboarded')
    await ipc.call('lock:setPin', { pin: OLD })
    const r = await ipc.call('lock:resetLock', { confirm: RESET_CONFIRM })
    expect(r.ok).toBe(true)
    const st = await readLockFrom(ipc)
    expect(st.pinSet).toBe(false)
    expect(st.onboarded).toBe(true)
    expect(st.hasRecovery).toBe(false)
  })

  it('重置也清掉退避计数（否则"重置成功却还要等 15 分钟"）', async () => {
    const { ipc } = setup()
    await ipc.call('lock:setPin', { pin: OLD })
    for (let i = 0; i < 5; i++) await ipc.call('lock:verify', { pin: '0000' })
    expect((await ipc.call('lock:verify', { pin: OLD })).lockedFor).toBeGreaterThan(0)

    await ipc.call('lock:resetLock', { confirm: RESET_CONFIRM })
    // 锁已清 → 再设一个 PIN 应当立刻可用（没有残留退避）
    const again = await ipc.call('lock:setPin', { pin: NEW })
    expect(again.ok).toBe(true)
    expect((await ipc.call('lock:verify', { pin: NEW })).ok).toBe(true)
  })

  it('重置是一等 IPC：和其它 lock handler 一样过来源校验', async () => {
    const { ipc, untrustedCount } = setup()
    await expect(ipc.call('lock:resetLock', { confirm: RESET_CONFIRM }, false)).rejects.toThrow('untrusted')
    expect(untrustedCount()).toBe(1)
  })
})
