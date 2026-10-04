import { describe, it, expect } from 'vitest'
import { safeUrl } from '../src/renderer/src/utils/safeUrl'

/**
 * `<a :href>` 的值是用户自由录入的（学习资料的网址）。
 * 这一层只干一件事：**认不出的当文本，别当链接**。
 */
describe('safeUrl：只放行 http/https', () => {
  it('正常的网址原样通过（并规范成绝对地址）', () => {
    expect(safeUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(safeUrl('http://example.com')).toBe('http://example.com/')
  })

  it('javascript: / data: / file: 一律不给链接 —— 这是它存在的理由', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      '  javascript:alert(1)  ',
      'data:text/html,<script>alert(1)</script>',
      'file:///C:/Windows/System32/calc.exe',
      'vbscript:msgbox(1)'
    ]) {
      expect(safeUrl(bad), bad).toBe('')
    }
  })

  it('大小写与前后空白不影响判断（"JavaScript:" 同样要挡住）', () => {
    expect(safeUrl('   HTTPS://example.com  ')).toBe('https://example.com/')
    // 混在协议名里的大小写由 URL 解析归一化，不靠字符串比较
    expect(safeUrl('jAvAsCrIpT:alert(1)')).toBe('')
  })

  it('没写协议的常见写法不自动补 https://，按文本处理', () => {
    // 补一个前缀会把用户写错的东西变成一条看起来像真的的链接
    expect(safeUrl('www.example.com')).toBe('')
    expect(safeUrl('这是一段说明文字')).toBe('')
  })

  it('空值不炸', () => {
    expect(safeUrl('')).toBe('')
    expect(safeUrl(undefined)).toBe('')
    expect(safeUrl(null)).toBe('')
  })
})
