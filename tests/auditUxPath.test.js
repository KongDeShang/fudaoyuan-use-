import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../scripts/audit-ux.mjs', import.meta.url), 'utf8')

describe('C7 · 渲染规模审计报告路径', () => {
  it('审计报告写入 docs-archive，而不是已归档清空的 docs 目录', () => {
    expect(src).toContain("join(ROOT, 'docs-archive', 'ux-audit.md')")
    expect(src).toContain('报告已写入 docs-archive/ux-audit.md')
    expect(src).not.toContain("join(ROOT, 'docs', 'ux-audit.md')")
    expect(src).not.toContain('报告已写入 docs/ux-audit.md')
  })
})
