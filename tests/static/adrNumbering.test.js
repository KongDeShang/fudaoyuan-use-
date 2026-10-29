import { describe, expect, it } from 'vitest'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

describe('ADR 编号治理', () => {
  it('每个四位编号只出现一次', () => {
    const dir = fileURLToPath(new URL('../../docs/adr/', import.meta.url))
    const numbers = readdirSync(dir)
      .map(name => /^(\d{4})-[^.]+\.md$/.exec(name)?.[1])
      .filter(Boolean)
    expect(numbers.length).toBeGreaterThan(10)
    expect(new Set(numbers).size).toBe(numbers.length)
  })
})
