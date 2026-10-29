import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = join(fileURLToPath(new URL('../../', import.meta.url)))
const mainIndex = readFileSync(join(root, 'src', 'main', 'index.js'), 'utf8')

describe('班委同步 IPC 按 edition 门控（G-8）', () => {
  it('registerCadreSyncIpc 只在班委端注册', () => {
    expect(mainIndex).toMatch(/if\s*\(\s*PRODUCT_CONFIG\.edition\s*===\s*'cadre'\s*\)\s*\{\s*const cadreSync\s*=\s*registerCadreSyncIpc\(/)
  })
})
