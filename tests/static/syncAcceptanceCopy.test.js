import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * A-3：班内同步的对外口径必须诚实——真机签字前发布说明与落地页一律标「预览」，
 * 签字后统一改「已真机验收」。这里钉住两条文案链路都在。
 */
const read = (p) => readFileSync(fileURLToPath(new URL('../..' + p, import.meta.url)), 'utf8')

describe('班内同步验收口径（A-3）', () => {
  it('发布脚本带「班内同步验收状态」段', () => {
    const src = read('/scripts/release.js')
    expect(src).toContain('## 班内同步验收状态')
    expect(src).toContain('SYNC_ACCEPTANCE')
  })

  it('落地页如实标注班内同步仍为预览', () => {
    const landing = read('/landing/index.html')
    expect(landing).toContain('预览')
    expect(landing).toContain('局域网')
  })
})
