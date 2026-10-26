import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * Phase 0 脚手架自检：只证明静态测试目录能被 vitest 收集、关键文档存在。
 * T1-A2 会用真正的静态不变量替换/扩展这里。
 */
describe('tests/static 脚手架', () => {
  it('计划与文档骨架存在', () => {
    for (const rel of [
      'docs/README.md',
      'docs/adr/README.md',
      'docs/plans/active/2026Q4-remaining-tasks-plan.md',
      'CHANGELOG.md',
      'playwright.config.ts'
    ]) {
      expect(existsSync(join(root, rel)), rel).toBe(true)
    }
  })

  it('package.json 版本是语义化版本', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('CHANGELOG 最新已发布版本与 package.json 一致', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8')
    const versions = [...changelog.matchAll(/^## \[([^\]]+)\]/gm)]
      .map((m) => m[1])
      .filter((v) => v.toLowerCase() !== 'unreleased')
    expect(versions[0]).toBe(pkg.version)
  })
})
