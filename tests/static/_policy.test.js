import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { scanTests } from './sourceReadPolicy.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const allowPath = join(root, 'tests', 'static', 'legacy-allowlist.json')

// T1-A2 的硬上限：只允许缩小，不允许调高。
// 迁移/删除后跑 node scripts/static-guard-audit.mjs --update 缩小清单与预算。
const HARD_CAP = 30

describe('静态守卫政策（T1-A2）', () => {
  const allow = JSON.parse(readFileSync(allowPath, 'utf8'))
  const hits = scanTests(root)
  const allowed = new Set(allow.files || [])

  it('没有新增的源码读取测试', () => {
    const unknown = hits.filter((f) => !allowed.has(f))
    expect(unknown, '新增的源码读取测试请改成行为测试，或经评审后迁入 tests/static').toEqual([])
  })

  it('清单里没有已失效的条目', () => {
    const stale = [...allowed].filter((f) => !hits.includes(f))
    expect(stale, '这些文件已不再读源码，请跑 static-guard-audit --update 缩小清单').toEqual([])
  })

  it('预算不超上限，且只减不增', () => {
    expect(Number(allow.maxFiles)).toBeLessThanOrEqual(HARD_CAP)
    expect(hits.length).toBeLessThanOrEqual(Number(allow.maxFiles))
  })
})
