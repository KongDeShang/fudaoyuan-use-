import { describe, expect, it } from 'vitest'
import { chunkOffsets, nextMissingOffset, assembleChunked } from '../src/main/cadre/attachmentResume.js'

describe('附件分块断点续传（B3-1）', () => {
  it('chunkOffsets 把字节切成连续区间，最后一块不满', () => {
    expect(chunkOffsets(5, 2)).toEqual([
      { offset: 0, length: 2 },
      { offset: 2, length: 2 },
      { offset: 4, length: 1 }
    ])
    expect(chunkOffsets(0)).toEqual([])
  })

  it('nextMissingOffset 从断点接着取，全齐返回 null', () => {
    expect(nextMissingOffset(5, new Set([0]), 2)).toBe(2)
    expect(nextMissingOffset(5, new Set([0, 2, 4]), 2)).toBeNull()
  })

  it('assembleChunked 缺块/重复/长度不符都拒绝，全齐拼回原字节', () => {
    const total = 5
    const size = 2
    const parts = new Map([
      [0, Buffer.from([1, 2])],
      [2, Buffer.from([3, 4])],
      [4, Buffer.from([5])]
    ])
    const full = assembleChunked({ totalBytes: total, chunkSize: size, parts })
    expect(full.ok).toBe(true)
    expect(full.bytes).toBe(5)
    expect(Array.from(full.buffer)).toEqual([1, 2, 3, 4, 5])

    const missing = new Map([[0, Buffer.from([1, 2])]])
    expect(assembleChunked({ totalBytes: total, chunkSize: size, parts: missing }).complete).toBe(false)
  })
})
