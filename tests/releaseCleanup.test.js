// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  createReleaseCleanupPlan,
  applyReleaseCleanupPlan
} from '../scripts/cleanup-release-workspace.mjs'

let root

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'edu-release-clean-'))
  mkdirSync(join(root, 'release', 'old-versions'), { recursive: true })
  mkdirSync(join(root, 'release-rebuild'), { recursive: true })
  touch('release/latest.yml', 'version: 2.4.1\npath: edu-workbench-2.4.1-setup.exe\n')
  touch('release/SHA256SUMS.txt', 'hash  edu-workbench-2.4.1-setup.exe\n')
  touch('release/edu-workbench-setup.exe', 'latest alias')
  touch('release/edu-workbench-2.4.1-setup.exe', 'latest setup')
  touch('release/edu-workbench-2.4.1-setup.exe.blockmap', 'latest blockmap')
  touch('release/edu-workbench-2.4.0-setup.exe', 'old setup')
  touch('release/edu-workbench-2.4.0-setup.exe.blockmap', 'old blockmap')
  touch('release/build-2.2.0.log', 'build log')
  touch('release/old-versions/edu-workbench-2.3.4-setup.exe', 'archived setup')
  touch('release-rebuild/latest.yml', 'temp latest')
  touch('release-v2.4.0.log', 'old release log')
  touch('release-v2.4.1.log', 'latest release log')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function touch(rel, text) {
  const path = join(root, rel)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}

describe('发布工作区清理脚本', () => {
  it('默认计划清理旧包、旧 blockmap、临时重打包目录与日志，但保留最新版差分文件', () => {
    const plan = createReleaseCleanupPlan({ root })
    const clean = plan.items.map(i => i.relativePath).sort()

    expect(plan.latestVersion).toBe('2.4.1')
    expect(clean).toContain('release/edu-workbench-2.4.0-setup.exe')
    expect(clean).toContain('release/edu-workbench-2.4.0-setup.exe.blockmap')
    expect(clean).toContain('release/old-versions')
    expect(clean).toContain('release-rebuild')
    expect(clean).toContain('release-v2.4.0.log')
    expect(clean).toContain('release-v2.4.1.log')
    expect(clean).toContain('release/build-2.2.0.log')

    expect(clean).not.toContain('release/edu-workbench-2.4.1-setup.exe')
    expect(clean).not.toContain('release/edu-workbench-2.4.1-setup.exe.blockmap')
    expect(clean).not.toContain('release/latest.yml')
    expect(clean).not.toContain('release/SHA256SUMS.txt')
    expect(clean).not.toContain('release/edu-workbench-setup.exe')
  })

  it('--apply 等价路径只删除计划内目标', () => {
    const plan = createReleaseCleanupPlan({ root })
    const removed = applyReleaseCleanupPlan(plan)

    expect(removed).toBe(plan.items.length)
    expect(existsSync(join(root, 'release/edu-workbench-2.4.0-setup.exe'))).toBe(false)
    expect(existsSync(join(root, 'release-rebuild'))).toBe(false)
    expect(existsSync(join(root, 'release-v2.4.0.log'))).toBe(false)

    expect(existsSync(join(root, 'release/edu-workbench-2.4.1-setup.exe'))).toBe(true)
    expect(existsSync(join(root, 'release/edu-workbench-2.4.1-setup.exe.blockmap'))).toBe(true)
    expect(existsSync(join(root, 'release/latest.yml'))).toBe(true)
  })
})
