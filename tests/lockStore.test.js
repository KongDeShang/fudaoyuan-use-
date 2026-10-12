import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerLockIpc, PIN_RE } from '../src/main/startup/lockStore.js'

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
  it('五个 handler 对未信任来源一律抛错', async () => {
    const { ipc, untrustedCount } = setup()
    for (const [ch, payload] of [
      ['lock:get', undefined],
      ['lock:setPin', { pin: '1234' }],
      ['lock:clearPin', { currentPin: '1234' }],
      ['lock:verify', { pin: '1234' }],
      ['lock:setOnboarded', undefined]
    ]) {
      await expect(ipc.call(ch, payload, false)).rejects.toThrow('untrusted')
    }
    expect(untrustedCount()).toBe(5)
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
    expect(raw).not.toContain(OLD)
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
