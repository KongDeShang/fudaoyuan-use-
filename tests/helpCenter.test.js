import { describe, it, expect } from 'vitest'
import { HELP_SCENARIOS } from '../src/renderer/src/content/help/scenarios'
import '../src/renderer/src/domains/help/domain'
import { getRoutes } from '../src/renderer/src/domains/registry'

const KNOWN_PATHS = new Set([
  '/home', '/students', '/tasks', '/talks', '/ai', '/import-center',
  '/settings', '/help', '/cadre-appointments', '/system-admin'
])

describe('应用内使用指南', () => {
  it('至少有 5 篇，id 唯一，步骤与结果不为空', () => {
    expect(HELP_SCENARIOS.length).toBeGreaterThanOrEqual(5)
    const ids = HELP_SCENARIOS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of HELP_SCENARIOS) {
      expect(s.title, s.id).toBeTruthy()
      expect(s.category, s.id).toBeTruthy()
      expect(s.steps.length, s.id).toBeGreaterThan(0)
      expect(s.result, s.id).toBeTruthy()
    }
  })

  it('relatedRoutes 只指向真实存在的页面', () => {
    for (const s of HELP_SCENARIOS) {
      for (const r of s.relatedRoutes || []) {
        const path = String(r.path).split('?')[0]
        expect(KNOWN_PATHS.has(path), s.id + ' -> ' + r.path).toBe(true)
      }
      for (const step of s.steps) {
        if (!step.route) continue
        const path = String(step.route).split('?')[0]
        expect(KNOWN_PATHS.has(path), s.id + ' step -> ' + step.route).toBe(true)
      }
    }
  })

  it('help 域注册了 /help 路由', () => {
    expect(getRoutes().some((r) => r.path === '/help')).toBe(true)
  })
})
