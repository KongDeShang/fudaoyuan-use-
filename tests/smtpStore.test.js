import { describe, it, expect } from 'vitest'
import { mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSmtpStore, normalizeSmtp, FILE_NAME } from '../src/main/smtpStore.js'

/**
 * 用户自备 SMTP 配置仓（2.3.4 · E5）。
 *
 * 这份配置里躺着用户的邮箱授权码，存取的两端都要钉住：
 * 写入端——坏配置进不来（host/user/pass 缺一、端口越界都拒）；
 * 读取端——status() 是给渲染层的，**永不回授权码**；损坏文件按未配置处理，
 * 不许把半截 JSON 当配置抛异常。
 */
describe('normalizeSmtp 配置校验', () => {
  it('合法配置原样归一，缺省端口 465、secure=true', () => {
    const n = normalizeSmtp({ host: ' smtp.qq.com ', user: 'a@qq.com', pass: 'x' })
    expect(n.ok).toBe(true)
    expect(n.cfg).toEqual({ host: 'smtp.qq.com', port: 465, secure: true, user: 'a@qq.com', pass: 'x' })
  })

  it('缺 host / 坏邮箱 / 空授权码各自拒下', () => {
    expect(normalizeSmtp({ user: 'a@qq.com', pass: 'x' }).ok).toBe(false)
    expect(normalizeSmtp({ host: 'smtp.qq.com', user: '不是邮箱', pass: 'x' }).ok).toBe(false)
    expect(normalizeSmtp({ host: 'smtp.qq.com', user: 'a@qq.com', pass: '' }).ok).toBe(false)
  })

  it('端口越界回退 465，secure 可显式关闭', () => {
    const n = normalizeSmtp({ host: 's.com', user: 'a@b.com', pass: 'x', port: 99999, secure: false })
    expect(n.ok).toBe(true)
    expect(n.cfg.port).toBe(465)
    expect(n.cfg.secure).toBe(false)
  })
})

describe('createSmtpStore 读写', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'smtp-store-'))
  const CFG = { host: 'smtp.qq.com', port: 465, secure: true, user: 'a@qq.com', pass: 'secret-code' }

  it('存了能读回，文件落在 userData 下且名字固定', () => {
    const d = dir()
    const s = createSmtpStore({ userDataDir: () => d })
    const r = s.save(CFG)
    expect(r.ok).toBe(true)
    expect(existsSync(join(d, FILE_NAME))).toBe(true)
    expect(s.load()).toEqual(CFG)
  })

  it('status() 是掩码：绝不包含授权码', () => {
    const d = dir()
    const s = createSmtpStore({ userDataDir: () => d })
    s.save(CFG)
    const st = s.status()
    expect(st.configured).toBe(true)
    expect(st.user).toBe('a@qq.com')
    expect(JSON.stringify(st)).not.toContain('secret-code')
    expect(JSON.stringify(st)).not.toContain('pass')
  })

  it('空目录 / 半截 JSON / 非法内容 → 一律按未配置处理，不抛', () => {
    const d = dir()
    const s = createSmtpStore({ userDataDir: () => d })
    expect(s.load()).toBe(null)
    require('fs').writeFileSync(join(d, FILE_NAME), '{"host": "smtp.qq.com",')
    expect(s.load()).toBe(null)
    require('fs').writeFileSync(join(d, FILE_NAME), 'not json at all')
    expect(s.load()).toBe(null)
    expect(s.status()).toEqual({ configured: false })
  })

  it('坏配置保存被拒且不落盘', () => {
    const d = dir()
    const s = createSmtpStore({ userDataDir: () => d })
    const r = s.save({ host: '', user: 'a@qq.com', pass: 'x' })
    expect(r.ok).toBe(false)
    expect(existsSync(join(d, FILE_NAME))).toBe(false)
  })

  it('读回的文件内容是缩进 JSON（与备份同一条原子写链路）', () => {
    const d = dir()
    const s = createSmtpStore({ userDataDir: () => d })
    s.save(CFG)
    const raw = readFileSync(join(d, FILE_NAME), 'utf8')
    expect(raw.startsWith('{\n  "host"')).toBe(true)
  })
})
