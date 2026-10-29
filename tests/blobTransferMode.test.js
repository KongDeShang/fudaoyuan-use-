import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  BLOB_TRANSFER_MODES,
  resolveBlobTransferMode,
  blobTransferCapabilities
} = require('../src/shared/blobTransferMode.js')

describe('附件传输 v2 灰度模式', () => {
  it('合法模式原样返回，非法和环境空值默认预览', () => {
    expect(BLOB_TRANSFER_MODES).toEqual(['off', 'diagnostic', 'preview', 'standard'])
    expect(resolveBlobTransferMode('off')).toBe('off')
    expect(resolveBlobTransferMode('STANDARD')).toBe('standard')
    expect(resolveBlobTransferMode('')).toBe('preview')
    expect(resolveBlobTransferMode('bad')).toBe('preview')
  })

  it('off 不宣告 v2 capability，其余模式保留 v1 能力', () => {
    expect(blobTransferCapabilities('off')).toMatchObject({
      protocolVersions: [1],
      blobProtocol: 1,
      capabilities: []
    })
    expect(blobTransferCapabilities('preview')).toMatchObject({
      protocolVersions: [1, 2],
      blobProtocol: 2,
      capabilities: expect.arrayContaining(['resume-v2', 'blob-offer-v2', 'background-sync-v2'])
    })
  })
})
