import { describe, it, expect } from 'vitest'
import {
  healthSignature,
  detectNewHighIssues,
  readLastSignature,
  writeLastSignature
} from '../src/renderer/src/utils/dataHealthAutomation.js'

/**
 * B1-1 · 数据健康自动体检：签名与「新高优先级问题」检测是纯函数，直接测。
 */

function fakeStorage() {
  const mem = new Map()
  return {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
    clear: () => mem.clear()
  }
}

describe('数据健康自动体检（B1-1）', () => {
  it('健康摘要 → 紧凑签名（高/中/低/总）', () => {
    expect(healthSignature({ high: 2, medium: 3, low: 4, total: 9 })).toBe('2/3/4/9')
    expect(healthSignature(null)).toBe('0/0/0/0')
  })

  it('高优先级问题变多才提示，变少/持平/首次都不提示', () => {
    expect(detectNewHighIssues('2/1/1/4', { high: 3, medium: 1, low: 1, total: 5 })).toBe(true)
    expect(detectNewHighIssues('2/1/1/4', { high: 2, medium: 1, low: 1, total: 4 })).toBe(false)
    expect(detectNewHighIssues('2/1/1/4', { high: 1, medium: 1, low: 1, total: 3 })).toBe(false)
    expect(detectNewHighIssues('', { high: 5 })).toBe(false)
  })

  it('签名读写走注入的 storage（换对象即换一份）', () => {
    const s = fakeStorage()
    writeLastSignature(s, '1/2/3/6')
    expect(readLastSignature(s)).toBe('1/2/3/6')
    expect(readLastSignature(fakeStorage())).toBe('')
  })
})
