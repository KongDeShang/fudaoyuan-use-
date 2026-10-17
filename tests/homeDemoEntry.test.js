import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const home = readFileSync(new URL('../src/renderer/src/views/Home.vue', import.meta.url), 'utf8')

/**
 * Phase 5 · 5.1：首页演示数据入口。
 *
 * 「生成演示数据」会清空现有数据，因此它只应出现在库还是空的时候；一旦有真实
 * 学生数据，首页就不再常驻这个危险入口（命令面板与首次引导仍可找到它）。
 */

describe('首页演示数据入口', () => {
  it('生成演示数据只在没有学生数据时出现', () => {
    expect(home).toContain('v-if="!store.students.length"')
  })
})
