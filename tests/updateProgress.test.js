import { describe, it, expect } from 'vitest'
import { formatUpdateProgress } from '../src/renderer/src/utils/updateProgress.js'

describe('P-1 更新下载进度格式化', () => {
  it('有百分比与总大小：取整并给已下载/总数/速度', () => {
    const r = formatUpdateProgress({ percent: 62.4, transferred: 142 * 1024 * 1024, total: 230 * 1024 * 1024, bytesPerSecond: 9.6 * 1024 * 1024 })
    expect(r).toMatchObject({ percent: 62, indeterminate: false, detail: '142.0 / 230.0 MB', speed: '9.6 MB/s' })
  })

  it('缺 percent 时用 transferred/total 计算', () => {
    const r = formatUpdateProgress({ transferred: 50, total: 100 })
    expect(r.percent).toBe(50)
  })

  it('没有总大小时显示不定进度与已下载量', () => {
    const r = formatUpdateProgress({ transferred: 10 * 1024 * 1024 })
    expect(r).toMatchObject({ indeterminate: true, detail: '10.0 MB 已下载', speed: '' })
  })

  it('百分比越界夹到 0–100，空值不炸', () => {
    expect(formatUpdateProgress({ percent: 140 }).percent).toBe(100)
    expect(formatUpdateProgress({ percent: -3 }).percent).toBe(0)
    expect(formatUpdateProgress(null)).toBe(null)
  })
})
