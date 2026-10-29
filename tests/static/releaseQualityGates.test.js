import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const doc = readFileSync(fileURLToPath(new URL('../../docs/operations/release-quality-gates.md', import.meta.url)), 'utf8')

describe('发布质量门禁矩阵', () => {
  it('硬门禁覆盖测试、AI、构建、资产和双端冒烟', () => {
    for (const command of [
      'npm run verify',
      'npm run test:e2e',
      'npm run bench:ux',
      'npm run bench:data',
      'npm run check:ai-counselor',
      'npm run ai:eval',
      'npm run electron:build:unified',
      'npm run electron:build:win',
      'npm run electron:build:cadre',
      'node scripts/check-release-assets.mjs',
      'npm run smoke',
      'npm run smoke:cadre'
    ]) {
      expect(doc).toContain(command)
    }
  })

  it('明确软信号不能代替发布前硬跑', () => {
    expect(doc).toContain('continue-on-error')
    expect(doc).toContain('发布前必须在本机空闲环境硬跑')
  })
})
