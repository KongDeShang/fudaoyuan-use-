import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')

describe('心理摸排默认风险分层视图', () => {
  const psych = read('src/renderer/src/views/Psych.vue')

  it('默认进入风险分层，班级/周期仍可选', () => {
    expect(psych).toContain("viewMode: 'risk'")
    expect(psych).toContain('value="risk"')
    expect(psych).toContain('value="class"')
    expect(psych).toContain('value="period"')
  })

  it('三列按高危/观察/一般分组，并复用学生身份卡', () => {
    expect(psych).toContain('const riskColumns = computed')
    expect(psych).toContain("label: '高危'")
    expect(psych).toContain("label: '观察'")
    expect(psych).toContain("label: '一般'")
    expect(psych).toContain('class="psych-risk-board"')
    expect(psych).toContain('<StudentIdentityCard')
  })
})
