import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncServer } from '../src/main/cadre/syncServer.js'
import { createSyncAttachmentStore } from '../src/main/cadre/syncAttachmentStore.js'
import { createBlobStore } from '../src/main/cadre/blobStore.js'
import { createTransferJournal } from '../src/main/cadre/transferJournal.js'
import { createBlobUploadStore } from '../src/main/cadre/blobUploadStore.js'
import {
  downloadSmallBlobs, getBlobChunkBinary, getBlobRemoteState, uploadBlobChunk, uploadSmallBlobs
} from '../src/main/cadre/syncClient.js'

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
        length: 8,
        totalBytes: bytes.length
      })
      expect(result.ok).toBe(true)
      expect(result.data.equals(bytes.subarray(2, 10))).toBe(true)
    } finally {
      await runtime.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('客户端可查询上传状态并上传到真实 HTTP 服务', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-upload-http-'))
    const bytes = Buffer.from('upload-over-http')
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const blobStore = createBlobStore({ dir })
    const journal = createTransferJournal({ dir })
    const uploads = createBlobUploadStore({ blobStore, journal, chunkSize: 4 })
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
        listAttachments: () => [],
        readAttachment: () => ({ ok: false }),
        getBlobState: uploads.state,
        writeBlobChunk: uploads.writeChunk
      }
    })
    const address = await runtime.listen()
    try {
      const before = await getBlobRemoteState({
        host: '127.0.0.1', port: address.port, deviceId: 'dev-a', classId: 'cls_1',
        token: 'token', sha256, totalBytes: bytes.length
      })
      expect(before.ok).toBe(true)
      expect(before.body.verifiedOffsets).toEqual([])

      for (let offset = 0; offset < bytes.length; offset += 4) {
        const data = bytes.subarray(offset, offset + 4)
        const uploaded = await uploadBlobChunk({
          host: '127.0.0.1', port: address.port, deviceId: 'dev-a', classId: 'cls_1',
          token: 'token', sha256, totalBytes: bytes.length, chunkSize: 4, offset, data,
          fileId: 'att_a', ownerType: 'honor', ownerId: 'h1', name: 'a.txt', ext: 'txt'
        })
        expect(uploaded.ok).toBe(true)
      }
      expect(blobStore.read(sha256).data.equals(bytes)).toBe(true)
    } finally {
      await runtime.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('4MB 分块与中文文件名可经真实 HTTP 完整上传', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-upload-4mb-'))
    const bytes = Buffer.alloc(4 * 1024 * 1024, 7)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const blobStore = createBlobStore({ dir })
    const journal = createTransferJournal({ dir })
    const uploads = createBlobUploadStore({ blobStore, journal, chunkSize: bytes.length })
    let receivedUpload = null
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
        listAttachments: () => [],
        readAttachment: () => ({ ok: false }),
        getBlobState: uploads.state,
        writeBlobChunk: (input) => {
          receivedUpload = input
          return uploads.writeChunk(input)
        }
      }
    })
    const address = await runtime.listen()
    try {
      const uploaded = await uploadBlobChunk({
        host: '127.0.0.1', port: address.port, deviceId: 'dev-a', classId: 'cls_1',
        token: 'token', sha256, totalBytes: bytes.length, chunkSize: bytes.length, offset: 0, data: bytes,
        fileId: 'att_cn', ownerType: 'honor', ownerId: 'h1', name: '资助材料.pdf', ext: 'pdf',
        ownerRefs: [
          { ownerType: 'honor', ownerId: 'h1' },
          { ownerType: 'student', ownerId: 's1' }
        ]
      })
      expect(uploaded).toMatchObject({ ok: true, body: { committed: true } })
      expect(receivedUpload.ownerRefs).toEqual([
        { ownerType: 'honor', ownerId: 'h1' },
        { ownerType: 'student', ownerId: 's1' }
      ])
      expect(blobStore.read(sha256).data.equals(bytes)).toBe(true)
    } finally {
      await runtime.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('小附件批量传输使用加密 JSON 信封，一次往返多个文件', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-blob-small-batch-'))
    const bytesA = Buffer.from('small-a')
    const shaA = createHash('sha256').update(bytesA).digest('hex')
    const blobStore = createBlobStore({ dir })
    blobStore.commitBuffer(shaA, bytesA)
    const journal = createTransferJournal({ dir })
    const uploads = createBlobUploadStore({ blobStore, journal, chunkSize: 256 * 1024 })
    const registered = []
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
        listAttachments: () => [],
        readAttachment: (sha256) => ({
          ok: sha256 === shaA,
          sha256,
          name: 'small-a.txt',
          data: sha256 === shaA ? bytesA.toString('base64') : ''
        }),
        getBlobState: uploads.state,
        writeBlobChunk: uploads.writeChunk,
        registerBlobMetadata: (input) => {
          registered.push(input)
          return { ok: true }
        }
      }
    })
    const address = await runtime.listen()
    try {
      const downloaded = await downloadSmallBlobs({
        host: '127.0.0.1',
        port: address.port,
        payload: {
          deviceId: 'dev-a',
          classId: 'cls_1',
          token: 'token',
          items: [{ sha256: shaA, name: 'small-a.txt', ownerType: 'honor', ownerId: 'h1' }]
        }
      })
      expect(downloaded).toMatchObject({ ok: true, body: { files: [{ sha256: shaA }] } })

      const bytesC = Buffer.from('small-c')
      const shaC = createHash('sha256').update(bytesC).digest('hex')
      const uploaded = await uploadSmallBlobs({
        host: '127.0.0.1',
        port: address.port,
        payload: {
          deviceId: 'dev-a',
          classId: 'cls_1',
          token: 'token',
          items: [{
            sha256: shaC,
            bytes: bytesC.length,
            data: bytesC.toString('base64'),
            fileId: 'small-c',
            ownerType: 'student',
            ownerId: 's1',
            ownerRefs: [
              { ownerType: 'student', ownerId: 's1' },
              { ownerType: 'honor', ownerId: 'h1' }
            ],
            name: 'small-c.txt',
            ext: 'txt'
          }]
        }
      })
      expect(uploaded.body.uploaded).toHaveLength(1)
      expect(registered[0].ownerRefs).toEqual([
        { ownerType: 'student', ownerId: 's1' },
        { ownerType: 'honor', ownerId: 'h1' }
      ])
      expect(blobStore.read(shaC).data.equals(bytesC)).toBe(true)
    } finally {
      await runtime.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
