import { describe, expect, it } from 'vitest'
import {
  findBySha256, manifestOf, missingSha256s, fetchChunkedAttachment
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

describe('附件分块下载编排（B3-1）', () => {
  const sha = 'a'.repeat(64)
  const total = 5
  const chunkSize = 2
  const chunks = [
    { offset: 0, data: [1, 2] },
    { offset: 2, data: [3, 4] },
    { offset: 4, data: [5] }
  ]
  const b64 = (bytes) => Buffer.from(bytes).toString('base64')
  const decode = (b) => new Uint8Array(Buffer.from(b, 'base64'))

  const statOk = async () => ({ ok: true, bytes: total })
  const chunkOk = async (s, offset) => {
    const c = chunks.find(x => x.offset === offset)
    return { ok: !!c, offset, data: c ? b64(new Uint8Array(c.data)) : '' }
  }

  it('分块拉齐后 sha256 一致即成功，拼回原字节', async () => {
    const res = await fetchChunkedAttachment({
      sha256: sha, stat: statOk, getChunk: chunkOk, chunkSize,
      b64ToBytes: decode, sha256Of: async () => sha
    })
    expect(res.ok).toBe(true)
    expect(Array.from(res.bytes)).toEqual([1, 2, 3, 4, 5])
  })

  it('某块失败后从断点续传，不重拉已收到的块', async () => {
    let failFirst = true
    const requested = []
    const res = await fetchChunkedAttachment({
      sha256: sha,
      stat: statOk,
      getChunk: async (s, offset) => {
        requested.push(offset)
        if (failFirst && offset === 2) { failFirst = false; return { ok: false } }
        const c = chunks.find(x => x.offset === offset)
        return { ok: !!c, offset, data: c ? b64(new Uint8Array(c.data)) : '' }
      },
      chunkSize, maxRetries: 3, b64ToBytes: decode, sha256Of: async () => sha
    })
    expect(res.ok).toBe(true)
    expect(requested).toEqual([0, 2, 2, 4])
  })

  it('sha256 不符拒绝落盘', async () => {
    const res = await fetchChunkedAttachment({
      sha256: sha, stat: statOk, getChunk: chunkOk, chunkSize,
      b64ToBytes: decode, sha256Of: async () => 'b'.repeat(64)
    })
    expect(res.ok).toBe(false)
    expect(res.reason).toContain('校验失败')
  })
})
