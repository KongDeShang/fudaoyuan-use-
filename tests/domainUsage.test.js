import { describe, it, expect } from 'vitest'
import {
  analyzeDomainUsage,
  domainIdForLog,
  usageDomains
} from '../src/renderer/src/utils/domainUsage.js'

const now = new Date(2026, 9, 16, 12, 0, 0)
const at = (day) => new Date(2026, 9, day, 9, 0, 0).toISOString()
const log = (module, day = 16, extra = {}) => ({ module, timestamp: at(day), action: '添加', source: 'manual', ...extra })

describe('domainUsage：从操作日志生成低频域依据', () => {
  it('模块名按 operationLog 的中文口径映射回域 id', () => {
    expect(domainIdForLog(log('成绩管理'))).toBe('scores')
    expect(domainIdForLog(log('谈心谈话'))).toBe('talks')
    // 科创的日志里可能来自子集合，operationLog 会写成「科创获奖」。
    expect(domainIdForLog(log('科创获奖'))).toBe('comp')
    expect(domainIdForLog(log('日程表'))).toBe('tasks')
    expect(domainIdForLog(log('完全未知'))).toBe('')
  })

  it('只统计真实业务域，不把日志/设置/派生入口算进战线冻结名单', () => {
    const ids = usageDomains().map(d => d.id)
    expect(ids).toContain('students')
    expect(ids).toContain('policy')
    expect(ids).not.toContain('logs')
    expect(ids).not.toContain('settings')
    expect(ids).not.toContain('alerts')
    expect(ids).not.toContain('summary')
  })

  it('样本不足时不输出冻结名单，避免空库被误判为低频', () => {
    const r = analyzeDomainUsage([log('成绩管理'), log('谈心谈话')], {
      now,
      minSampleLogs: 5,
      minDomainEvents: 2
    })
    expect(r.enoughData).toBe(false)
    expect(r.freezeIds).toEqual([])
    expect(r.domains.every(d => d.status === 'insufficient-data')).toBe(true)
  })

  it('样本足够后，低于阈值的域进入只修不增建议', () => {
    const logs = [
      ...Array.from({ length: 26 }, () => log('成绩管理')),
      ...Array.from({ length: 3 }, () => log('谈心谈话')),
      log('宿舍管理')
    ]
    const r = analyzeDomainUsage(logs, {
      now,
      minSampleLogs: 30,
      minDomainEvents: 3
    })
    const scores = r.domains.find(d => d.id === 'scores')
    const talks = r.domains.find(d => d.id === 'talks')
    const dorm = r.domains.find(d => d.id === 'dorm')
    const finance = r.domains.find(d => d.id === 'finance')

    expect(r.enoughData).toBe(true)
    expect(scores.status).toBe('active')
    expect(talks.status).toBe('active')
    expect(dorm.status).toBe('low')
    expect(dorm.recommendation).toBe('freeze-additions')
    expect(finance.status).toBe('unused')
    expect(r.freezeIds).toContain('dorm')
    expect(r.freezeIds).toContain('finance')
    expect(r.freezeIds).not.toContain('scores')
  })

  it('批量日志按 count 计入使用量，窗口外日志不参与', () => {
    const r = analyzeDomainUsage([
      log('成绩管理', 16, { count: 8 }),
      log('成绩管理', 1),
      log('成绩管理', 1)
    ], {
      now,
      windowDays: 7,
      minSampleLogs: 1,
      minDomainEvents: 8
    })
    const scores = r.domains.find(d => d.id === 'scores')
    expect(scores.count).toBe(8)
    expect(scores.status).toBe('active')
  })
})
