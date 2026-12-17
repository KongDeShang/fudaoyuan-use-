import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { registerCadreSyncIpc } from '../src/main/cadre/syncIpc.js'

function harness() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cadre-revoke-'))
  const handlers = new Map()
  const ipcMain = {
    handle: (channel, fn) => { handlers.set(channel, fn) },
    removeHandler: (channel) => { handlers.delete(channel) }
  }
  const controller = registerCadreSyncIpc({
    ipcMain,
    assertTrusted: () => {},
    getWindow: () => null,
    userDataDir: tmp,
    recordEvent: () => {}
  })
  return { tmp, handlers, controller }
}

describe('M-8 · cadre-sync:revoke 返回影响范围', () => {
  it('撤销后返回影响范围（不删除对方数据、告知剩余会话数）', () => {
    const { tmp, handlers, controller } = harness()
    try {
      const init = controller.runtime.init({ classId: 'cls_1', isMonitor: true, name: '班长机' })
      expect(init.ok).toBe(true)
      controller.runtime.store.putSession({
        deviceId: 'dev-b', classId: 'cls_1', token: 'tok-b', isMonitor: false, name: '副机B'
      })
      const revoke = handlers.get('cadre-sync:revoke')
      expect(typeof revoke).toBe('function')
      const result = revoke({ sender: {} }, { deviceId: 'dev-b' })
      expect(result.ok).toBe(true)
      expect(result).toMatchObject({
        deviceId: 'dev-b',
        deviceName: '副机B',
        affected: true,
        sessionRevoked: true,
        nextSyncResult: 'device-revoked',
        localDataUntouched: true
      })
      expect(typeof result.remainingActiveSessions).toBe('number')
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('缺少 deviceId 或设备不存在时给出可读失败原因', () => {
    const { tmp, handlers } = harness()
    try {
      const revoke = handlers.get('cadre-sync:revoke')
      expect(revoke({ sender: {} }, { deviceId: '' })).toMatchObject({ ok: false, reason: '缺少设备标识' })
      expect(revoke({ sender: {} }, { deviceId: 'no-such-device' })).toMatchObject({ ok: false })
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })
})
