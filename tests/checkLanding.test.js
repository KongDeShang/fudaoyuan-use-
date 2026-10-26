import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * O-6 · landing 一致性的源码守卫：校验脚本存在、接进了 check:docs，
 * 且真的在比对版本号与下载链接 —— 标题/描述/链接与 package.json 漂移时能红。
 */

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const read = rel => readFileSync(join(root, rel), 'utf8')

describe('check-landing 纪律（O-6）', () => {
  it('check:docs 串了 check-landing（否则 CI 只跑文档检查、不跑推广页）', () => {
    const pkg = JSON.parse(read('package.json'))
    expect(pkg.scripts['check:docs']).toContain('check-landing.mjs')
    expect(pkg.scripts['check:landing']).toContain('check-landing.mjs')
  })

  it('脚本比对标题/描述版本号，并按 product-editions 推导下载链接', () => {
    const src = read('scripts/check-landing.mjs')
    expect(src).toContain('landing/index.html')
    expect(src).toContain('<title>')
    expect(src).toContain('meta name="description"')
    expect(src).toContain('product-editions.json')
    expect(src).toContain('releases/latest')
  })
})
