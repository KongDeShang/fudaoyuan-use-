import { describe, expect, it } from 'vitest'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { createSyncRuntime } from '../src/main/cadre/syncRuntime.js'
import { pairWith } from '../src/main/cadre/syncClient.js'
import { normalizeOwnerRefs } from '../src/shared/syncManifest.mjs'

const require = createRequire(import.meta.url)
const { createBlobStore } = require('../src/main/cadre/blobStore.js')
const { createTransferJournal } = require('../src/main/cadre/transferJournal.js')
const { createBlobUploadStore } = require('../src/main/cadre/blobUploadStore.js')
const { createSyncAttachmentStore } = require('../src/main/cadre/syncAttachmentStore.js')
const { createBlobUploader } = require('../src/main/cadre/blobUploader.js')
const { createBlobDownloader } = require('../src/main/cadre/blobTransfer.js')
const {
  getBlobChunkBinary, getBlobRemoteState, uploadBlobChunk
} = require('../src/main/cadre/syncClient.js')

function createAttachmentService(dir) {
  const blobStore = createBlobStore({ dir })
  const journal = createTransferJournal({ dir })
  const uploads = createBlobUploadStore({ blobStore, journal })
  const attachmentStore = createSyncAttachmentStore({ dir, blobStore })

  function register(input) {
    if (!blobStore.has(input.sha256)) return { ok: false, reason: '尚未落档' }
    const ownerRefs = normalizeOwnerRefs(input)
    for (let index = 0; index < ownerRefs.length; index += 1) {
      const owner = ownerRefs[index]
      blobStore.addReference({
        fileId: ownerRefs.length === 1 ? input.fileId : `${input.fileId}-${index + 1}`,
        sha256: input.sha256,
        ownerType: owner.ownerType,
        ownerId: owner.ownerId,
        name: input.name,
        ext: input.ext,
        bytes: input.totalBytes
      })
    }
    attachmentStore.upsert({
      sha256: input.sha256,
      bytes: input.totalBytes,
      name: input.name,
      ext: input.ext,
      ownerType: ownerRefs[0]?.ownerType || '',
      ownerId: ownerRefs[0]?.ownerId || '',
      ownerRefs,
      storedName: `_blobs/${input.sha256}`,
      storage: 'blob'
    })
    return { ok: true }
  }

  return {
    blobStore,
    service: {
      ...attachmentStore,
      getBlobState: uploads.state,
      registerBlobMetadata: register,
      writeBlobChunk: async (input) => {
        const result = await uploads.writeChunk(input)
        if (result.ok && result.committed) register(input)
        return result
      }
    }
  }
}

async function startHub(dir) {
  const attachments = createAttachmentService(dir)
  const hub = createSyncRuntime({
    dir,
    deviceId: 'hub',
    blobTransferMode: 'standard',
    attachments: attachments.service
  })
  hub.init({ classId: 'cls_1', name: '班长机', isMonitor: true })
  const started = await hub.start(0)
  if (!started.ok) throw new Error(started.reason)
  return { hub, attachments, port: started.address.port }
}

async function pairNode(hub, port, deviceId) {
  const dir = mkdtempSync(join(tmpdir(), `ew-cadre-v2-${deviceId}-`))
  const node = createSyncRuntime({ dir, deviceId, blobTransferMode: 'standard' })
  node.init({ classId: 'cls_1', name: deviceId, isMonitor: false })
  const { code } = hub.generatePairCodeNow()
  const paired = await pairWith({
    host: '127.0.0.1',
    port,
    payload: {
      deviceId,
      classId: 'cls_1',
      name: deviceId,
      isMonitor: false,
      pairCode: code
    }
  })
  if (!paired.ok) throw new Error(paired.reason)
  node.store.putSession({
    deviceId: 'hub',
    classId: 'cls_1',
    token: paired.body.token,
    isMonitor: true,
    name: '班长机'
  })
  return { node, dir, token: node.store.getSession('hub').token }
}

async function verifyTopology(deviceCount) {
  const hubDir = mkdtempSync(join(tmpdir(), 'ew-cadre-v2-hub-'))
  const nodeDirs = []
  const { hub, attachments, port } = await startHub(hubDir)
  try {
    const nodes = []
    for (let index = 1; index < deviceCount; index += 1) {
      const deviceId = `node-${index}`
      const paired = await pairNode(hub, port, deviceId)
      nodeDirs.push(paired.dir)
      nodes.push({ deviceId, ...paired })
    }

    const bytes = randomBytes(256 * 1024)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const source = nodes[0]
    source.node.store; // keep source runtime alive for the pair session
    const sourceBlob = createBlobStore({ dir: source.dir })
    sourceBlob.commitBuffer(sha256, bytes)

    const uploader = createBlobUploader({
      chunkSize: 64 * 1024,
      concurrency: 2,
      readChunk: sourceBlob.readChunk,
      getRemoteState: (sha, totalBytes) => getBlobRemoteState({
        host: '127.0.0.1',
        port,
        deviceId: source.deviceId,
        classId: 'cls_1',
        token: source.token,
        sha256: sha,
        totalBytes,
        chunkSize: 64 * 1024,
        fileId: 'shared',
        ownerType: 'student',
        ownerId: 's1',
        ownerRefs: [
          { ownerType: 'student', ownerId: 's1' },
          { ownerType: 'honor', ownerId: 'h1' }
        ],
        name: '共享材料.bin',
        ext: 'bin'
      }),
      putChunk: (input) => uploadBlobChunk({
        host: '127.0.0.1',
        port,
        deviceId: source.deviceId,
        classId: 'cls_1',
        token: source.token,
        sha256,
        totalBytes: bytes.length,
        chunkSize: input.chunkSize,
        offset: input.offset,
        data: input.data,
        fileId: 'shared',
        ownerType: 'student',
        ownerId: 's1',
        ownerRefs: [
          { ownerType: 'student', ownerId: 's1' },
          { ownerType: 'honor', ownerId: 'h1' }
        ],
        name: '共享材料.bin',
        ext: 'bin'
      })
    })
    expect(await uploader.upload({ sha256, totalBytes: bytes.length, sourceDeviceId: source.deviceId }))
      .toMatchObject({ ok: true, committed: true })
    expect(attachments.service.list()).toEqual([
      expect.objectContaining({
        sha256,
        ownerRefs: [
          { ownerType: 'student', ownerId: 's1' },
          { ownerType: 'honor', ownerId: 'h1' }
        ]
      })
    ])

    for (const target of nodes.slice(1)) {
      const targetBlob = createBlobStore({ dir: target.dir })
      const downloader = createBlobDownloader({
        blobStore: targetBlob,
        journal: createTransferJournal({ dir: target.dir }),
        chunkSize: 64 * 1024,
        concurrency: 2,
        fetchChunk: (sha, offset, length) => getBlobChunkBinary({
          host: '127.0.0.1',
          port,
          deviceId: target.deviceId,
          classId: 'cls_1',
          token: target.token,
          sha256: sha,
          offset,
          length,
          totalBytes: bytes.length
        })
      })
      expect(await downloader.download({
        sha256,
        totalBytes: bytes.length,
        sourceDeviceId: 'hub'
      })).toMatchObject({ ok: true })
      expect(targetBlob.read(sha256).data.equals(bytes)).toBe(true)
    }
    expect(attachments.blobStore.read(sha256).data.equals(bytes)).toBe(true)
  } finally {
    await hub.stop()
    rmSync(hubDir, { recursive: true, force: true })
    for (const dir of nodeDirs) rmSync(dir, { recursive: true, force: true })
  }
}

describe('v2 班内附件多设备拓扑', () => {
  for (const count of [2, 4, 8]) {
    it(`${count} 台设备完成 A → 班长中转 → B 下载`, async () => {
      await verifyTopology(count)
    })
  }
})
