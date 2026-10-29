import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { routeRequest } from '../src/main/cadre/syncServer.js'
import { createSyncAttachmentStore } from '../src/main/cadre/syncAttachmentStore.js'

describe('同步附件真实路由往返', () => {
  it('发布清单后可通过 HTTP 路由读取真实分块字节', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-sync-integration-'))
    const storedName = 'honor/h1/evidence.bin'
    const target = join(dir, 'attachments', ...storedName.split('/'))
    const bytes = Buffer.from('real attachment bytes')
    mkdirSync(join(dir, 'attachments', 'honor', 'h1'), { recursive: true })
    writeFileSync(target, bytes)
    const sha256 = createHash('sha256').update(bytes).digest('hex')

    const store = createSyncAttachmentStore({ dir })
    store.setManifest([{
      sha256,
      bytes: bytes.length,
      name: 'evidence.bin',
      ext: 'bin',
      ownerType: 'honor',
      ownerId: 'h1',
      storedName
    }])

    const deps = {
      getIdentity: () => ({ deviceId: 'hub', isMonitor: true }),
      getClassId: () => 'cls_1',
      pair: () => ({ ok: false }),
      authorize: () => ({ ok: true }),
      getSessionToken: () => 'token',
      applyOperations: () => ({ applied: 0, operationIds: [], conflicts: [] }),
      operationsSince: () => [],
      listAttachments: store.list,
      readAttachment: store.read,
      statAttachment: store.stat,
      readAttachmentChunk: store.readChunk
    }

    const listed = await routeRequest(deps, {
      method: 'POST',
      url: '/attachments/list',
      body: {}
    })
    expect(listed.status).toBe(200)
    expect(listed.body.entries).toHaveLength(1)
    expect(listed.body.manifest).toHaveLength(1)
    expect(listed.body.entries[0]).toMatchObject({ sha256, bytes: bytes.length })
    expect(listed.body.entries[0]).not.toHaveProperty('storedName')

    const stat = await routeRequest(deps, {
      method: 'POST',
      url: '/attachments/stat',
      body: { sha256 }
    })
    expect(stat.body).toMatchObject({ ok: true, bytes: bytes.length })

    const chunk = await routeRequest(deps, {
      method: 'POST',
      url: '/attachments/chunk',
      body: { sha256, offset: 5, length: 10 }
    })
    expect(Buffer.from(chunk.body.data, 'base64')).toEqual(bytes.subarray(5, 15))

    rmSync(dir, { recursive: true, force: true })
  })
})
