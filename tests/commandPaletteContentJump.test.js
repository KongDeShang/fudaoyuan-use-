import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

/**
 * Phase 4 · 4.2/4.3：内容结果跳转。
 *
 * 谈话页已有搜索框，因此命令面板搜到具体谈话时应带关键词跳过去，让用户不必
 * 再手动输入一遍；其余暂不支持关键词筛选的内容源保持"跳到栏目"，不在 hint 上
 * 承诺打开详情。
 */

describe('命令面板内容结果跳转', () => {
  it('谈话内容结果带关键词跳到 /talks，并由谈话页读取', () => {
    const palette = read('src/renderer/src/components/CommandPalette.vue')
    const talks = read('src/renderer/src/views/Talks.vue')
    expect(palette).toContain("'/talks?q='")
    expect(talks).toContain('route.query.q')
  })

  it('课程结果带课程 id 跳到成绩页课程视图', () => {
    const palette = read('src/renderer/src/components/CommandPalette.vue')
    const scores = read('src/renderer/src/views/Scores.vue')
    expect(palette).toContain('tab=course&course=')
    expect(scores).toContain("tab === 'course'")
  })
})
