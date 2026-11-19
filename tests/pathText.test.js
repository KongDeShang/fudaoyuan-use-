import { describe, it, expect } from 'vitest'
import { shortenPathForToast, backupSavedText } from '../src/renderer/src/utils/pathText.js'

/**
 * 备份成功提示的路径/体积文案（「最后一厘米」批次 5.2）。
 * toast 只有一行：路径要能认出"存哪儿/叫什么"，又不能挤掉「再存一份」的建议。
 */
describe('shortenPathForToast', () => {
  it('不长的路径原样返回', () => {
    expect(shortenPathForToast('D:\\备份\\a.json')).toBe('D:\\备份\\a.json')
  })

  it('长路径中间截断：保留盘符开头与文件名结尾', () => {
    const path = 'C:\\Users\\kong\\AppData\\Roaming\\edu-workbench\\backups\\辅导员工作平台-备份-2026-11-20.json'
    const shown = shortenPathForToast(path, 40)
    expect(shown.length).toBe(40)
    expect(shown).toContain('…')
    expect(shown.startsWith('C:\\Users')).toBe(true)
    expect(shown.endsWith('.json')).toBe(true)
  })

  it('空值不抛', () => {
    expect(shortenPathForToast(null)).toBe('')
    expect(shortenPathForToast(undefined)).toBe('')
  })
})

describe('backupSavedText', () => {
  it('带上体积和「再存一份」的建议', () => {
    const text = backupSavedText('D:\\备份\\a.json', 1024 * 1024 * 3)
    expect(text).toContain('备份已保存到：D:\\备份\\a.json（3.00 MB）')
    expect(text).toContain('建议复制到 U 盘或网盘另存一份')
  })

  it('体积未知时如实说，不编 0 B', () => {
    expect(backupSavedText('D:\\a.json', NaN)).toContain('体积未知')
  })
})
