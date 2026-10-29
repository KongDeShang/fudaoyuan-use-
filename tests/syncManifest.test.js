import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  normalizeManifest,
  publicManifest
} = require('../src/shared/syncManifest.mjs')

describe('同步附件 manifest v2', () => {
  it('兼容旧平铺字段、嵌套 meta 和 ownerRefs', () => {
    const legacy = normalizeManifest([{
      sha256: 'A'.repeat(64),
      name: '证书.jpg',
      bytes: 12,
      ownerType: 'honor',
      ownerId: 'h1',
      storedName: 'honor/h1/u.jpg'
    }])
    const nested = normalizeManifest({
      entries: [{
        sha256: 'B'.repeat(64),
        name: '材料.pdf',
        size: 20,
        meta: { ownerType: 'finance', ownerId: 'f1' }
      }]
    })

    expect(legacy).toHaveLength(1)
    expect(legacy[0]).toMatchObject({
      sha256: 'a'.repeat(64),
      bytes: 12,
      ownerType: 'honor',
      ownerId: 'h1',
      ownerRefs: [{ ownerType: 'honor', ownerId: 'h1' }]
    })
    expect(nested[0]).toMatchObject({
      sha256: 'b'.repeat(64),
      bytes: 20,
      ownerType: 'finance',
      ownerId: 'f1'
    })
  })

  it('同 SHA 合并 owner，不产生重复物理文件', () => {
    const manifest = normalizeManifest([
      { sha256: 'c'.repeat(64), name: 'a.pdf', ownerType: 'honor', ownerId: 'h1' },
      { sha256: 'C'.repeat(64), name: 'b.pdf', ownerType: 'finance', ownerId: 'f1' }
    ])
    expect(manifest).toHaveLength(1)
    expect(manifest[0].ownerRefs).toEqual([
      { ownerType: 'honor', ownerId: 'h1' },
      { ownerType: 'finance', ownerId: 'f1' }
    ])
  })

  it('公开清单不泄露 storedName，但保留传输所需字段', () => {
    const publicEntries = publicManifest([{
      sha256: 'd'.repeat(64),
      bytes: 9,
      name: '通知.pdf',
      ext: 'pdf',
      category: 'doc',
      sensitive: true,
      ownerRefs: [{ ownerType: 'honor', ownerId: 'h1' }],
      storedName: 'honor/h1/private.pdf'
    }])

    expect(publicEntries[0]).toMatchObject({
      sha256: 'd'.repeat(64),
      bytes: 9,
      name: '通知.pdf',
      ownerType: 'honor',
      ownerId: 'h1'
    })
    expect(publicEntries[0]).not.toHaveProperty('storedName')
    expect(JSON.stringify(publicEntries)).not.toContain('private.pdf')
  })

  it('拒绝非法 SHA、绝对路径和路径穿越', () => {
    expect(normalizeManifest([
      { sha256: 'bad', name: 'x.pdf' },
      { sha256: 'e'.repeat(64), name: 'x.pdf', storedName: '../secret.pdf' },
      { sha256: 'f'.repeat(64), name: 'x.pdf', storedName: 'C:/secret.pdf' }
    ])).toEqual([])
  })
})
