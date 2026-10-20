import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(root, '../scripts/release.js'), 'utf8')

describe('发布说明里的上传命令', () => {
  it('按版本号点名安装包和 blockmap，不使用通配符', () => {
    expect(source).toContain('${OUT}/edu-workbench-${VERSION}-setup.exe')
    expect(source).toContain('${OUT}/edu-workbench-${VERSION}-setup.exe.blockmap')
    expect(source).toContain('${OUT}/edu-workbench-setup.exe')
    expect(source).toContain('${OUT}/SHA256SUMS.txt')
    expect(source).not.toContain('${OUT}/*.exe')
  })
})
