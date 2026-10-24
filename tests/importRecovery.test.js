import { describe, expect, it, vi } from 'vitest'
import { createImportRecoveryPoint } from '../src/renderer/src/utils/importRecovery.js'

function makeStore(settings = {}) {
  return {
    settings,
    markDirty: vi.fn()
  }
}

describe('导入前恢复点', () => {
  it('桌面版成功后才返回，并记录真实备份时间', async () => {
    const store = makeStore({
      backupDir: 'D:/备份',
      lastBackupError: '上次失败',
      lastBackupFailedAt: '2026-10-24T00:00:00.000Z'
    })
    const exportNative = vi.fn(async () => ({
      ok: true,
      path: 'D:/备份/辅导员工作平台-自动备份-2026-10-25-01-00.json',
      dir: 'D:/备份'
    }))
    const result = await createImportRecoveryPoint(store, {
      electron: true,
      buildPayload: () => ({ students: [{ id: 's-empty-is-still-a-starting-point' }] }),
      exportNative,
      now: () => '2026-10-25T01:00:00.000Z'
    })

    expect(exportNative).toHaveBeenCalledWith(
      { students: [{ id: 's-empty-is-still-a-starting-point' }] },
      { dir: 'D:/备份' }
    )
    expect(result).toMatchObject({ ok: true, path: expect.stringContaining('自动备份'), dir: 'D:/备份' })
    expect(store.settings).toMatchObject({
      lastBackupAt: '2026-10-25T01:00:00.000Z',
      lastBackupEncrypted: false
    })
    expect(store.settings.lastBackupError).toBeUndefined()
    expect(store.markDirty).toHaveBeenCalledWith('settings')
  })

  it('空库也创建恢复点，不走自动备份的空库跳过', async () => {
    const store = makeStore()
    const exportNative = vi.fn(async () => ({ ok: true, path: 'C:/ud/backups/one.json', dir: 'C:/ud/backups' }))
    const result = await createImportRecoveryPoint(store, {
      electron: true,
      buildPayload: () => ({ students: [], scores: [] }),
      exportNative
    })

    expect(result.ok).toBe(true)
    expect(exportNative).toHaveBeenCalledOnce()
    expect(exportNative.mock.calls[0][0]).toEqual({ students: [], scores: [] })
  })

  it('磁盘写入失败时明确失败，不伪造成功', async () => {
    const store = makeStore({ backupDir: 'D:/只读目录' })
    const result = await createImportRecoveryPoint(store, {
      electron: true,
      buildPayload: () => ({ students: [] }),
      exportNative: async () => ({ ok: false, dir: 'D:/只读目录', error: '没有权限写入「D:/只读目录」' })
    })

    expect(result).toEqual({
      ok: false,
      dir: 'D:/只读目录',
      error: '没有权限写入「D:/只读目录」'
    })
    expect(store.settings.lastBackupAt).toBeUndefined()
    expect(store.settings.lastBackupError).toBe('没有权限写入「D:/只读目录」')
    expect(store.markDirty).toHaveBeenCalledWith('settings')
  })

  it('回包缺少实际文件路径时仍按失败处理', async () => {
    const store = makeStore()
    const result = await createImportRecoveryPoint(store, {
      electron: true,
      buildPayload: () => ({ students: [] }),
      exportNative: async () => ({ ok: true, dir: 'D:/备份' })
    })

    expect(result.ok).toBe(false)
    expect(result.error).toContain('没有返回可确认的成功结果')
  })

  it('IPC 抛错也中止，不把恢复点当作已创建', async () => {
    const store = makeStore()
    const result = await createImportRecoveryPoint(store, {
      electron: true,
      buildPayload: () => ({ students: [] }),
      exportNative: async () => {
        throw new Error("Error invoking remote method 'backup:autoExport': Error: 数据无法传给后台进程")
      }
    })

    expect(result.ok).toBe(false)
    expect(result.error).toBe('数据无法传给后台进程')
  })

  it('浏览器预览明确返回降级，不偷偷下载后冒充本机恢复点', async () => {
    const store = makeStore()
    const exportNative = vi.fn()
    const result = await createImportRecoveryPoint(store, {
      electron: false,
      buildPayload: () => ({ students: [] }),
      exportNative
    })

    expect(result).toMatchObject({
      ok: false,
      browser: true,
      error: expect.stringContaining('不能自动创建本机恢复点')
    })
    expect(exportNative).not.toHaveBeenCalled()
    expect(store.markDirty).not.toHaveBeenCalled()
  })
})
