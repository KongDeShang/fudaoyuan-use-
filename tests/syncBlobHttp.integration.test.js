import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncServer } from '../src/main/cadre/syncServer.js'
import { createSyncAttachmentStore } from '../src/main/cadre/syncAttachmentStore.js'
import { getBlobChunkBinary } from '../src/main/cadre/syncClient.js'

describe('v2 二进制附件 HTTP 往返', () => {
  it('客户端从真实 HTTP 服务读取并解密分块', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-http-'))
    const bytes = Buffer.from('binary-over-http')
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const storedName = 'honor/h1/blob.bin'
    mkdirSync(join(dir, 'attachments', 'honor', 'h1'), { recursive: true })
    writeFileSync(join(dir, 'attachments', ...storedName.split('/')), bytes)
    const store = createSyncAttachmentStore({ dir })
    store.setManifest([{
      sha256,
      bytes: bytes.length,
      name: 'blob.bin',
      ownerType: 'honor',
      ownerId: 'h1',
      storedName
    }])
    const runtime = createSyncServer({
      host: '127.0.0.1',
      port: 0,
      deps: {
        getIdentity: () => ({ deviceId: 'hub', isMonitor: true }),
        getClassId: () => 'cls_1',
        pair: () => ({ ok: false }),
        authorize: (body) => ({ ok: body.token === 'token' }),
        getSessionToken: () => 'token',
        applyOperations: () => ({ applied: 0, operationIds: [], conflicts: [] }),
        operationsSince: () => [],
        listAttachments: store.list,
        readAttachment: store.read,
        statAttachment: store.stat,
        readAttachmentChunk: store.readChunk
      }
    })
    const address = await runtime.listen()
    try {
      const result = await getBlobChunkBinary({
        host: '127.0.0.1',
        port: address.port,
        deviceId: 'dev-a',
        classId: 'cls_1',
        token: 'token',
        sha256,
        offset: 2,
        length: 8
      })
      expect(result.ok).toBe(true)
      expect(result.data.equals(bytes.subarray(2, 10))).toBe(true)
    } finally {
      await runtime.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
