import { describe, expect, it, vi } from 'vitest'
import { createCadreBackgroundSync } from '../src/renderer/src/apps/cadre/cadreBackgroundSync.js'

function makeStore(source = 'real') {
  return {
    dbReady: true,
    settings: {
      userName: '张三',
      cadreWorkspace: {
        classId: 'cls_1',
        name: '机械2401班',
        isMonitor: false,
        source,
        profile: { name: '张三', position: '学习委员' }
      }
    }
  }
}

function makeDeps(overrides = {}) {
  return {
    init: vi.fn(async () => ({ ok: true })),
    start: vi.fn(async () => ({ ok: true, address: { port: 41234 } })),
    status: vi.fn(async () => ({
      ok: true,
      status: { hub: { deviceId: 'hub', host: '127.0.0.1', port: 41234 } }
    })),
    hello: vi.fn(async () => ({
      ok: true,
      body: {
        peer: { deviceId: 'hub', isMonitor: true },
        head: { count: 3, updatedAt: '2026-10-30T01:00:00.000Z' },
        activity: { active: false }
      }
    })),
    runCycle: vi.fn(async () => ({ ok: true, pulled: 1, pushed: 2, downloaded: 0, uploaded: 0, failed: 0 })),
    ...overrides
  }
}

describe('班委后台同步控制器', () => {
  it('真实单班工作区会初始化、启动服务并执行完整同步周期', async () => {
    const deps = makeDeps()
    const controller = createCadreBackgroundSync({
      store: makeStore(),
      deviceId: () => 'dev-a',
      deps
    })
    const result = await controller.tick()
    expect(result).toMatchObject({ ok: true, pulled: 1, pushed: 2 })
    expect(deps.init).toHaveBeenCalledWith(expect.objectContaining({
      deviceId: 'dev-a',
      classId: 'cls_1',
      isDemo: false
    }))
    expect(deps.start).toHaveBeenCalledWith({ port: 41234 })
    expect(deps.runCycle).toHaveBeenCalledTimes(1)
  })

  it('演示班未绑定真实班长时不启动网络请求', async () => {
    const deps = makeDeps()
    const controller = createCadreBackgroundSync({
      store: makeStore('demo'),
      deviceId: () => 'dev-a',
      deps
    })
    expect(await controller.tick()).toMatchObject({ ok: false, skipped: true })
    expect(deps.init).not.toHaveBeenCalled()
    expect(deps.runCycle).not.toHaveBeenCalled()
  })

  it('心跳轮询不触发业务同步，只更新班长水位和同步状态', async () => {
    const deps = makeDeps()
    const controller = createCadreBackgroundSync({
      store: makeStore(),
      deviceId: () => 'dev-a',
      deps
    })
    const result = await controller.pollStatus()
    expect(result.ok).toBe(true)
    expect(deps.hello).toHaveBeenCalledWith(expect.objectContaining({
      host: '127.0.0.1',
      port: 41234,
      deviceId: 'dev-a',
      classId: 'cls_1',
      protocolVersion: 1
    }))
    expect(deps.runCycle).not.toHaveBeenCalled()
  })
})
