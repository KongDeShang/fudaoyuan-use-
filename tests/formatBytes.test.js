import { describe, it, expect } from 'vitest'
import { formatBytes } from '../src/renderer/src/utils/formatBytes.js'

/**
 * 批次五 · 7b：设置页「数据与存储」那一列数字。
 *
 * 这块测试真正要钉住的不是"1 GB 显示成 1.00 GB"，而是两条边界：
 *   · **0 是 0**（目录真的是空的，界面必须敢说 0 B）
 *   · **认不出就是认不出**（null / NaN / 负数 → '—'，不能显示成 0 B）
 * 后者才是危险的那个：把"统计失败"显示成"0 B"，用户会以为里面没东西。
 */

describe('formatBytes：正常换算', () => {
  it('小于 1KB 按字节给（不四舍五入成 0.0 KB）', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1)).toBe('1 B')
    expect(formatBytes(1023)).toBe('1023 B')
  })

  it('逐级进位，且各级取 3～4 位有效数字', () => {
    expect(formatBytes(1024)).toBe('1.00 KB')
    expect(formatBytes(1024 * 12.5)).toBe('12.5 KB')
    expect(formatBytes(1024 * 470)).toBe('470 KB')
    expect(formatBytes(1024 * 1024)).toBe('1.00 MB')
    expect(formatBytes(1024 * 1024 * 50.4)).toBe('50.4 MB')
    expect(formatBytes(1024 ** 3)).toBe('1.00 GB')
    expect(formatBytes(1024 ** 3 * 1.234)).toBe('1.23 GB')
  })

  it('TB 是最后一级：更大的数不再进位（不出现 PB）', () => {
    expect(formatBytes(1024 ** 4 * 3)).toBe('3.00 TB')
    expect(formatBytes(1024 ** 5 * 3)).toBe('3072 TB')
  })

  it('小数的输入不炸（文件大小本来就是整数，但调用方传什么都要接得住）', () => {
    expect(formatBytes(1536.7)).toBe('1.50 KB')
  })
})

describe('formatBytes：认不出就说认不出', () => {
  it('null / undefined / NaN / 负数 → 破折号，而不是 0 B', () => {
    for (const v of [null, undefined, NaN, -1, -1024]) {
      expect(formatBytes(v)).toBe('—')
    }
  })

  it('数字字符串照样算（IPC 来回一趟什么都可能变成字符串）', () => {
    expect(formatBytes('2048')).toBe('2.00 KB')
  })

  it('纯文本认不出 → 破折号', () => {
    expect(formatBytes('abc')).toBe('—')
    expect(formatBytes({})).toBe('—')
  })
})
