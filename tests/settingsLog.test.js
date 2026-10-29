import { describe, it, expect } from 'vitest'
import {
  SETTINGS_LOG_FIELDS,
  pickSettingsForLog,
  shouldSkipDuplicateLog
} from '../src/renderer/src/utils/settingsLog'

describe('settingsLog 纯逻辑（批次 B 拆分）', () => {
  it('白名单里没有 PIN / 授权码 / SMTP 授权码等敏感字段', () => {
    expect(SETTINGS_LOG_FIELDS).not.toContain('pin')
    expect(SETTINGS_LOG_FIELDS).not.toContain('activationCode')
    expect(SETTINGS_LOG_FIELDS).not.toContain('smtpPass')
    expect(SETTINGS_LOG_FIELDS).not.toContain('licenseKey')
  })

  it('pickSettingsForLog 只留白名单字段，剥掉其余', () => {
    const out = pickSettingsForLog({ userName: '张老师', pin: '1234', school: '某大学' })
    expect(out).toEqual({ userName: '张老师', school: '某大学' })
    expect(out).not.toHaveProperty('pin')
  })

  it('shouldSkipDuplicateLog 只在 5 秒内同一 detail 才跳过', () => {
    const now = 1_000_000
    const latest = { module: '设置', detail: '改姓名', timestamp: new Date(now - 3000).toISOString() }
    expect(shouldSkipDuplicateLog(latest, '改姓名', now)).toBe(true)
    expect(shouldSkipDuplicateLog(latest, '别的操作', now)).toBe(false)
    expect(shouldSkipDuplicateLog({ ...latest, module: '学生' }, '改姓名', now)).toBe(false)
    expect(shouldSkipDuplicateLog({ ...latest, timestamp: new Date(now - 6000).toISOString() }, '改姓名', now)).toBe(false)
  })
})
