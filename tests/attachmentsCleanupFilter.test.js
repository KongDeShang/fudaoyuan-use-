import { describe, expect, it, vi, beforeEach } from 'vitest'

const purgeAttachmentFile = vi.fn()
const purgeAttachmentTrash = vi.fn()
let electron = true

vi.mock('../src/renderer/src/utils/ebridge.js', () => ({
  isElectron: () => electron,
  purgeAttachmentFile: (...args) => purgeAttachmentFile(...args),
  purgeAttachmentTrash: (...args) => purgeAttachmentTrash(...args)
}))

import { cleanupDeletedAttachments } from '../src/renderer/src/utils/attachments/cleanup.js'
import { hasMissingMaterials } from '../src/renderer/src/utils/attachments/filter.js'

describe('附件清理与材料完整度', () => {
  beforeEach(() => {
    electron = true
    purgeAttachmentFile.mockReset().mockResolvedValue({ ok: true })
    purgeAttachmentTrash.mockReset().mockResolvedValue({ ok: true })
  })

  it('只清理超过保留期的软删除附件，并分别提示已清理/跳过', async () => {
    const old = { id: 'old', deletedAt: '2026-01-01T00:00:00.000Z', storedName: 'old.pdf' }
    const fresh = { id: 'fresh', deletedAt: '2026-01-20T00:00:00.000Z', storedName: 'fresh.pdf' }
    const store = {
      attachments: [old, fresh],
      markDirty: vi.fn()
    }
    const result = await cleanupDeletedAttachments(store, {
      now: Date.parse('2026-02-01T00:00:00.000Z'),
      retentionDays: 30
    })
    expect(result).toEqual({ ok: true, purged: 1 })
    expect(store.attachments).toEqual([fresh])
    expect(purgeAttachmentFile).toHaveBeenCalledWith({ storedName: 'old.pdf' })
    expect(purgeAttachmentTrash).toHaveBeenCalled()
    expect(store.markDirty).toHaveBeenCalledWith('attachments')
  })

  it('浏览器预览或附件集合缺失时跳过，不调用文件系统', async () => {
    electron = false
    expect(await cleanupDeletedAttachments({ attachments: [] })).toMatchObject({ ok: true, skipped: true })
    electron = true
    expect(await cleanupDeletedAttachments({})).toMatchObject({ ok: true, skipped: true })
    expect(purgeAttachmentFile).not.toHaveBeenCalled()
  })

  it('按 owner 过滤已删除附件，并复用材料缺失口径', () => {
    const store = {
      attachments: [
        { ownerType: 'honor', ownerId: 'h1', name: '证书.pdf' },
        { ownerType: 'honor', ownerId: 'h1', name: '删除.pdf', deletedAt: '2026-01-01' }
      ]
    }
    expect(hasMissingMaterials(store, 'honor', 'h1')).toBe(true)
    expect(hasMissingMaterials(store, 'honor', '')).toBe(false)
    expect(hasMissingMaterials(store, 'unknown', 'h1')).toBe(false)
  })
})
