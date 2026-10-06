import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * 发布说明的「本次变更」必须对得上当前的版本号。
 *
 * 为什么值得一条测试：这段文字原先写死在 `scripts/release.js` 的数组里。
 * 版本号一路涨到 2.0.0，那段文字还停在 1.1–1.4 的功能列表 —— 打出来的
 * 发布说明看着有内容，实际说的是另外几版的事，而**没有任何地方会报错**
 * （2026-10-06 出包时就是这么发现的）。现在按版本号取，且"没写"就是"没写"
 * （绝不许回落到上一版），这条测试守着"当前版本确实写了"。
 *
 * release.js 本身没法 require（它是从头跑到尾的脚本），所以这段逻辑单独
 * 放在 `scripts/release-changes.js` 里 —— 能单独测，正是拆出来的原因。
 */

const require = createRequire(import.meta.url)
const { CHANGES, changesFor, hasChanges } = require('../scripts/release-changes.js')

const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'))

describe('发布说明的「本次变更」', () => {
  it('当前版本号在 CHANGES 里有条目（没有的话发布说明会是"待填写"）', () => {
    expect(hasChanges(pkg.version), `scripts/release-changes.js 里缺 ${pkg.version}`).toBe(true)
  })

  it('每一条都是能给人看的非空句子', () => {
    for (const [version, list] of Object.entries(CHANGES)) {
      expect(Array.isArray(list), `${version} 不是数组`).toBe(true)
      expect(list.length, `${version} 是空的`).toBeGreaterThan(0)
      for (const line of list) {
        expect(typeof line).toBe('string')
        expect(line.trim().length).toBeGreaterThan(4)
        // 内部开发批次号（1.1 / 2.3 这种）不该出现在给用户看的说明里
        expect(line).not.toMatch(/（\d+\.\d+[^）]*）/)
      }
    }
  })

  it('没写的版本明确说"待填写"，不回落到别的版本的列表', () => {
    const fallback = changesFor('99.99.99')
    expect(fallback.length).toBe(1)
    expect(fallback[0]).toContain('待填写')
    // 最要命的是"印出一份别的版本的说明、还看不出来" —— 那样必须做不到
    expect(fallback[0]).not.toMatch(/虚拟滚动|激活码/)
  })
})
