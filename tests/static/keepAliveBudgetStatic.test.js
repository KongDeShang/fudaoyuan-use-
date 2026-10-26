import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  KEEP_ALIVE_VIEWS,
  KEEP_ALIVE_BUDGET,
  keepAliveBudgetReport,
  keepAliveMissingViews
} from '../../src/renderer/src/utils/keepAliveBudget.js'

/**
 * P4-1「keep-alive 内存量化」的静态门禁：
 * 白名单有明确预算上限，且每个名字都必须对应一个真实视图组件名（defineOptions）。
 * 名字写错 = keep-alive include 永远匹配不上 = 那个列表页静默失去缓存，极难发现。
 */

function viewSource(name) {
  return readFileSync(
    new URL(`../../src/renderer/src/views/${name}.vue`, import.meta.url),
    'utf8'
  )
}

describe('keep-alive 白名单：内存预算与名字有效性', () => {
  it('白名单规模在预算之内，且预算有富余', () => {
    const report = keepAliveBudgetReport()
    expect(report.count).toBe(KEEP_ALIVE_VIEWS.length)
    expect(report.within).toBe(true)
    expect(report.budget).toBe(KEEP_ALIVE_BUDGET)
    expect(report.headroom).toBe(KEEP_ALIVE_BUDGET - KEEP_ALIVE_VIEWS.length)
  })

  it('每个白名单名字都对应一个真实视图组件（defineOptions 名称匹配）', () => {
    for (const name of KEEP_ALIVE_VIEWS) {
      const src = viewSource(name)
      expect(src, `${name} 缺少 defineOptions 组件名`).toContain(`defineOptions({ name: '${name}' })`)
    }
  })

  it('keepAliveMissingViews 能抓出不在视图表里的名字', () => {
    const known = new Set(KEEP_ALIVE_VIEWS)
    expect(keepAliveMissingViews(KEEP_ALIVE_VIEWS, known)).toEqual([])
    expect(keepAliveMissingViews(['Students', 'Ghost'], known)).toEqual(['Ghost'])
  })

  it('白名单无重复、无空名', () => {
    const list = KEEP_ALIVE_VIEWS.map(String).filter(Boolean)
    expect(new Set(list).size).toBe(list.length)
  })
})
