import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * T-2：全站空态动作守卫。
 * 每个 `<EmptyState>` 都必须给「原因」（description）或「主路径」（action/按钮）。
 * 空态只说"没有数据"而不说"下一步干什么"，等于把人留在死胡同里。
 */

const ROOT = fileURLToPath(new URL('../../src/renderer/src', import.meta.url))

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else if (entry.name.endsWith('.vue')) out.push(full)
  }
  return out
}

describe('T-2 空态动作守卫', () => {
  it('每个 EmptyState 都有 description、title 或动作出口', () => {
    const bad = []
    for (const file of walk(ROOT)) {
      const src = readFileSync(file, 'utf8')
      const matches = src.matchAll(/<EmptyState[\s\S]*?(?:\/>|<\/EmptyState>)/g)
      let index = 0
      for (const m of matches) {
        index += 1
        const block = m[0]
        if (!/(description=|:description|title=|:title|action|@action|v-activate|#action|>[\s\S]*?<)/.test(block)) {
          bad.push(`${file.replace(ROOT, '').replace(/\\/g, '/')} 第 ${index} 处`)
        }
      }
    }
    expect(bad).toEqual([])
  })
})
