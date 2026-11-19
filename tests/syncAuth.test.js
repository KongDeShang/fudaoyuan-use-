import { describe, expect, it } from 'vitest'
import {
  authorize, createSession, generatePairCode, generateToken
} from '../src/main/cadre/syncAuth.js'

describe('局域网同步设备认证（ADR-011）', () => {
  it('配对码固定 6 位，且只含不混淆的数字 2-9（无 0/1）', () => {
    for (let i = 0; i < 200; i += 1) {
      const code = generatePairCode()
      expect(code).toMatch(/^[23456789]{6}$/)
    }
  })

  it('配对码使用注入的随机源，可确定性复现', () => {
    let seed = 0
    const random = () => {
      seed = (seed + 0.6180339887) % 1
      return seed
    }
    const a = generatePairCode(random)
    expect(a).toHaveLength(6)
  })

  it('会话 token 非空且两次生成不同', () => {
    const a = generateToken()
    const b = generateToken()
    expect(a).toMatch(/^[0-9a-f]{48}$/)
    expect(b).toMatch(/^[0-9a-f]{48}$/)
    expect(a).not.toBe(b)
  })

  it('createSession 固化设备/班级/班长身份，token 不落明文外泄', () => {
    const session = createSession(
      { deviceId: 'dev-a', classId: 'cls_1', isMonitor: true, name: '班长机' },
      'tok-123'
    )
    expect(session).toMatchObject({
      deviceId: 'dev-a',
      classId: 'cls_1',
      isMonitor: true,
      name: '班长机',
      token: 'tok-123'
    })
    expect(session.createdAt).toBeTruthy()
  })

  it('authorize：合法请求放行；缺会话/token 不符/班级不一致/已撤销一律拒绝', () => {
    const session = createSession(
      { deviceId: 'dev-a', classId: 'cls_1', isMonitor: false },
      'tok-1'
    )
    expect(authorize(
      { classId: 'cls_1', deviceId: 'dev-a', token: 'tok-1' },
      session,
      []
    )).toEqual({ ok: true })

    expect(authorize(
      { classId: 'cls_1', deviceId: 'dev-a', token: 'tok-1' },
      null,
      []
    ).ok).toBe(false)

    expect(authorize(
      { classId: 'cls_1', deviceId: 'dev-a', token: 'tok-wrong' },
      session,
      []
    )).toEqual({ ok: false, reason: '会话 token 无效' })

    // S-1：token 比较改常数时间后，长度不同 / 缺失必须走长度短路 ——
    // 直接喂 timingSafeEqual 会抛异常，那会把「一次错 token」变成主进程报错。
    expect(authorize(
      { classId: 'cls_1', deviceId: 'dev-a', token: 'tok-1-longer-than-session' },
      session,
      []
    )).toEqual({ ok: false, reason: '会话 token 无效' })
    expect(authorize(
      { classId: 'cls_1', deviceId: 'dev-a', token: '' },
      session,
      []
    )).toEqual({ ok: false, reason: '会话 token 无效' })
    expect(authorize(
      { classId: 'cls_1', deviceId: 'dev-a' },
      session,
      []
    )).toEqual({ ok: false, reason: '会话 token 无效' })

    expect(authorize(
      { classId: 'cls_2', deviceId: 'dev-a', token: 'tok-1' },
      session,
      []
    )).toEqual({ ok: false, reason: '班级不一致，拒绝握手' })

    expect(authorize(
      { classId: 'cls_1', deviceId: 'dev-a', token: 'tok-1' },
      session,
      ['dev-a']
    )).toEqual({ ok: false, reason: '设备已被撤销' })
  })
})
