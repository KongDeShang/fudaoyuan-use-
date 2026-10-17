import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const palette = readFileSync(new URL('../src/renderer/src/components/CommandPalette.vue', import.meta.url), 'utf8')

/**
 * Phase 4 · 4.5：命令面板无结果时的下一步。
 *
 * 无结果不该是死胡同：告诉用户可以搜什么，并给两个高频动作出口。
 */

describe('命令面板无结果的出口', () => {
  it('有可搜索提示与高频动作，而不是只有一句「没有匹配结果」', () => {
    expect(palette).toContain('试试学生姓名')
    expect(palette).toContain('新建任务')
    expect(palette).toContain('记一次谈话')
  })
})
