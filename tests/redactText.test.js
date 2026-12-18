import { describe, it, expect } from 'vitest'
import { redactText } from '../src/main/diag/redact.js'

/**
 * 诊断脱敏的凭据覆盖回归（修复记录 2026-12-17）。
 *
 * 此前 TEXT_RULES 覆盖 token/password/secret/激活码/密码/令牌，
 * 但漏掉本机那批短密钥：PIN、找回码、授权码、配对码/配码、邀请码
 * 以及 pairCode/recoveryCode/authorizationCode/resetCode 等英文键。
 * 一条错误信息里若带着这些值，会原样出现在诊断包/日志里。
 * 这里逐条钉住"必须脱敏"。
 */

describe('redactText：本机短密钥脱敏', () => {
  it('PIN（英文冒号/等号）被打码', () => {
    expect(redactText('界面锁校验失败 PIN: 8899')).not.toMatch(/8899/)
    expect(redactText('PIN=123456 不匹配')).not.toMatch(/123456/)
  })

  it('PIN（中文全角冒号）被打码', () => {
    expect(redactText('解锁失败 PIN：7788 请重试')).not.toMatch(/7788/)
  })

  it('找回码被打码', () => {
    expect(redactText('找回码：ABCD-EFGH-1234 提示错误')).not.toMatch(/ABCD-EFGH-1234/)
  })

  it('授权码 / 邀请码被打码', () => {
    expect(redactText('授权码：X9K2 校验失败')).not.toMatch(/X9K2/)
    expect(redactText('邀请码：INV2024 已过期')).not.toMatch(/INV2024/)
  })

  it('配对码/配码（班委同步）被打码', () => {
    expect(redactText('配对码：123456 与设备不符')).not.toMatch(/123456/)
    expect(redactText('配码：A1B2C3 已使用')).not.toMatch(/A1B2C3/)
  })

  it('英文键 recoveryCode / pairCode / authorizationCode 被打码', () => {
    expect(redactText('pairCode: ABC123 握手失败')).not.toMatch(/ABC123/)
    expect(redactText('recoveryCode=REC-888 无效')).not.toMatch(/REC-888/)
    expect(redactText('authorizationCode: AUTHXYZ')).not.toMatch(/AUTHXYZ/)
  })

  it('不影响普通语句，也不误伤非凭据词', () => {
    // "配码"只在带 key 的形态才脱敏，普通中文不吞整句
    const out = redactText('保存成功，共 3 条')
    expect(out).toContain('保存成功')
  })
})
