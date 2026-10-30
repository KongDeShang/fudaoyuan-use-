import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * B-24：同步角色口径统一——主节点是班内裁定角色，与「班长」职务是两码事。
 * 同步页面/设置/主进程同步栈里不允许再把这两个概念写成同一个词。
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const renderer = join(root, 'src/renderer/src')
const mainCadre = join(root, 'src/main/cadre')

function filesIn(dir, exts = ['.js', '.vue']) {
  return readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && exts.some(ext => entry.name.endsWith(ext)))
    .map(entry => join(dir, entry.name))
}

const targets = [
  ...filesIn(join(renderer, 'apps/cadre')),
  join(renderer, 'components/layout/CadreSyncChip.vue'),
  join(renderer, 'components/settings/SettingsProfilePane.vue'),
  ...filesIn(mainCadre)
]

const forbidden = ['班长节点', '班长电脑', '本机是班长', '班长是班内同步', '一个班只应有一台班长']

describe('班委同步角色口径（B-24）', () => {
  it('同步相关文件不再把主节点写成班长节点/班长电脑', () => {
    const hits = []
    for (const file of targets) {
      const source = readFileSync(file, 'utf8')
      for (const word of forbidden) {
        if (source.includes(word)) hits.push(`${file.replace(root + '\\', '')} 含「${word}」`)
      }
    }
    expect(hits).toEqual([])
  })

  it('任何电脑都能成为主节点：设置里不再有节点开关，班内协作有本机节点控制', () => {
    const settings = readFileSync(join(renderer, 'components/settings/SettingsProfilePane.vue'), 'utf8')
    expect(settings).not.toContain('协同节点')
    const collab = readFileSync(join(renderer, 'apps/cadre/CadreCollab.vue'), 'utf8')
    expect(collab).toContain('本机节点')
    expect(collab).toContain('主节点是班内裁定角色')
    expect(collab).toContain('任何一台电脑都能成为主节点')
  })
})
