import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const ai = readFileSync(new URL('../src/renderer/src/views/Ai.vue', import.meta.url), 'utf8')

describe('AI 一次性示例提问', () => {
  it('路由携带 ask 时自动发送一次，并立即用 replace 清掉查询参数', () => {
    expect(ai).toContain("import { useRoute, useRouter } from 'vue-router'")
    expect(ai).toContain('sendMessage')
    expect(ai).toContain('route.query.ask')
    expect(ai).toContain('router.replace')
    expect(ai).toContain('ask: undefined')
    expect(ai).toMatch(/await initSession\(\)[\s\S]{0,220}sendMessage\(q\)/)
  })

  it('普通进入 AI 页且没有 ask 时不自动提问', () => {
    expect(ai).toContain('if (q)')
    expect(ai).not.toContain('sendMessage(\'本月哪些学生需要重点关注？\')')
  })
})
