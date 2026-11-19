import { describe, it, expect } from 'vitest'
import { passphraseRetryText, PASSPHRASE_MAX_ATTEMPTS } from '../src/renderer/src/utils/passphraseRetry.js'

/**
 * 恢复口令重试文案（「最后一厘米」批次 5.3）。
 * 用户输错两次就该知道：不是文件坏了，是口令不对、而且没有找回通道。
 */
describe('passphraseRetryText', () => {
  const base = '请输入导出时设置的口令。'

  it('第一次原样返回，不吓人', () => {
    expect(passphraseRetryText(base, 0)).toBe(base)
  })

  it('第 2 次起说清「连续错误」与「没有找回通道」', () => {
    const text = passphraseRetryText(base, 1)
    expect(text).toContain('口令连续错误 1 次')
    expect(text).toContain('加密备份没有找回通道')
    expect(text).toContain('请确认口令后再试')
  })

  it('最后一次仍错 → 建议改用明文备份/新建备份', () => {
    const text = passphraseRetryText(base, PASSPHRASE_MAX_ATTEMPTS - 1)
    expect(text).toContain(`已连续错误 ${PASSPHRASE_MAX_ATTEMPTS - 1} 次`)
    expect(text).toContain('改用更早的明文备份')
    expect(text).toContain('新建一份备份')
  })

  it('自定义上限也按同一口径升级', () => {
    expect(passphraseRetryText(base, 2, 3)).toContain('已连续错误 2 次')
    expect(passphraseRetryText(base, 1, 3)).toContain('口令连续错误 1 次')
  })
})
