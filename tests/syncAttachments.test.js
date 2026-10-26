import { describe, expect, it } from 'vitest'
import {
  findBySha256, manifestOf, missingSha256s
} from '../src/renderer/src/apps/cadre/syncAttachments.js'

describe('附件按 SHA256 去重同步（S-1 纯逻辑）', () => {
  const a = (over = {}) => ({
    id: 'a1', ownerType: 'honor', ownerId: 'h1', category: 'certificate',
    name: '证书.jpg', storedName: 'honor/h1/u.jpg', bytes: 1024,
    sha256: 'a'.repeat(64), deletedAt: null, ...over
  })

  it('manifestOf：跳过删除与非法 sha256，同内容去重只留一条', () => {
    const list = [
      a({ id: 'a1', sha256: 'a'.repeat(64) }),
      a({ id: 'a2', sha256: 'A'.repeat(64) }), // 同内容，大小写不同也应去重
      a({ id: 'a3', sha256: 'b'.repeat(64) }),
      a({ id: 'a4', sha256: 'x'.repeat(64), deletedAt: '2026-01-01' }),
      a({ id: 'a5', sha256: 'not-a-sha' })
    ]
    const m = manifestOf(list)
    expect(m.map(x => x.sha256)).toEqual(['a'.repeat(64), 'b'.repeat(64)])
  })

  it('missingSha256s：只返回远端有而本地缺的，已有一律不重传', () => {
    const local = [a({ sha256: 'a'.repeat(64) }), a({ sha256: 'b'.repeat(64) })]
    const remote = [
      a({ sha256: 'a'.repeat(64) }),
      a({ sha256: 'c'.repeat(64) }),
      a({ sha256: 'd'.repeat(64) })
    ]
    expect(missingSha256s(local, remote)).toEqual(['c'.repeat(64), 'd'.repeat(64)])
    // 本地已有全部 → 断点续传语义：重连后不再拉
    expect(missingSha256s(remote, remote)).toEqual([])
  })

  it('findBySha256：大小写不敏感，返回副本', () => {
    const m = manifestOf([a({ sha256: 'e'.repeat(64) })])
    expect(findBySha256(m, 'E'.repeat(64))).toMatchObject({ sha256: 'e'.repeat(64) })
    expect(findBySha256(m, 'f'.repeat(64))).toBeNull()
  })
})
