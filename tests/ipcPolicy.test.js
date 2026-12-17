import { describe, it, expect, vi } from 'vitest'
import { createGuardedIpcMain, isChannelAllowed, detectLegacyEnvFlags } from '../src/main/permissionPolicy.js'

/**
 * IPC 的产品边界（5.3.1）。
 *
 * 这一层的存在理由：注册了 130 多个通道，此前只有 `cadre-sync:*` 一处按角色分支，
 * 而那个写法**默认开放** —— 以后新增"只给辅导员"的通道时，班干部端会自动获得。
 * 下面这几条钉的就是"默认值到底站在哪一边"。
 */

/** 最小 ipcMain：只实现 handle（全仓也只用了这一个方法）。 */
function fakeIpcMain() {
  /** @type {Map<string, Function>} */
  const handlers = new Map()
  return {
    handlers,
    handle(channel, listener) {
      handlers.set(channel, listener)
    }
  }
}

describe('isChannelAllowed：差异清单只列真分叉的通道', () => {
  it('没进清单的通道两端都能调（AGENTS.md §10：两端功能一致）', () => {
    for (const channel of ['backup:exportArchive', 'app:factoryReset', 'license:activate', 'attachments:addFile']) {
      expect(isChannelAllowed('counselor', channel), channel).toBe(true)
      expect(isChannelAllowed('cadre', channel), channel).toBe(true)
    }
  })

  it('cadre-sync 只属于班干部端，子通道按前缀一起命中', () => {
    expect(isChannelAllowed('cadre', 'cadre-sync:init')).toBe(true)
    expect(isChannelAllowed('cadre', 'cadre-sync')).toBe(true)
    expect(isChannelAllowed('counselor', 'cadre-sync:init')).toBe(false)
    expect(isChannelAllowed('counselor', 'cadre-sync')).toBe(false)
  })

  it('前缀要整段匹配，`cadre-syncx:init` 不能被误判成班委专属', () => {
    // 否则以后出现同前缀的兄弟通道时，会被悄悄挡在辅导员端外面（且很难发现）
    expect(isChannelAllowed('counselor', 'cadre-syncx:init')).toBe(true)
  })

  it('空通道名一律不放行', () => {
    expect(isChannelAllowed('counselor', '')).toBe(false)
    expect(isChannelAllowed('cadre', null)).toBe(false)
  })
})

describe('createGuardedIpcMain：越权返回结构化结果，而不是抛错', () => {
  it('班干部端调用辅导员不该有的通道：拒绝 + 留痕，且真实 handler 一次都没跑', () => {
    const raw = fakeIpcMain()
    const denied = []
    const ipc = createGuardedIpcMain({
      ipcMain: raw,
      edition: 'counselor',
      onDenied: (channel) => denied.push(channel)
    })
    const handler = vi.fn(() => 'should-not-run')
    ipc.handle('cadre-sync:init', handler)

    const result = raw.handlers.get('cadre-sync:init')({})

    expect(handler).not.toHaveBeenCalled()
    expect(result).toMatchObject({ ok: false, code: 'edition-forbidden' })
    expect(denied).toEqual(['cadre-sync:init'])
  })

  it('班干部端自己调：原样执行，参数完整透传', () => {
    const raw = fakeIpcMain()
    const ipc = createGuardedIpcMain({ ipcMain: raw, edition: 'cadre' })
    const handler = vi.fn((_event, a, b) => `${a}+${b}`)
    ipc.handle('cadre-sync:init', handler)

    expect(raw.handlers.get('cadre-sync:init')({ sender: 'x' }, 'a', 'b')).toBe('a+b')
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('两端通用的通道在两端都原样执行（代理不改变既有行为）', () => {
    for (const edition of ['counselor', 'cadre']) {
      const raw = fakeIpcMain()
      const ipc = createGuardedIpcMain({ ipcMain: raw, edition })
      ipc.handle('backup:export', () => 'exported')
      expect(raw.handlers.get('backup:export')({}), edition).toBe('exported')
    }
  })
})

describe('detectLegacyEnvFlags：调试开关只在打包版留痕', () => {
  it('开发模式恒为空 —— dev / dev:cadre 本来就靠这些变量', () => {
    expect(detectLegacyEnvFlags({
      env: { EDU_SMOKE: '1', EDU_E2E: '1', EDU_LLM_VERIFY: '1' },
      isPackaged: false
    })).toEqual([])
  })

  it('打包版三个开关各自生效，且只记开关名不记值', () => {
    expect(detectLegacyEnvFlags({
      env: { EDU_SMOKE: '2', EDU_E2E: '1', EDU_LLM_VERIFY: '1' },
      isPackaged: true
    })).toEqual(['EDU_E2E', 'EDU_SMOKE', 'EDU_LLM_VERIFY'])
  })

  it('开关未启用或值不是约定的 1/2：不留痕，避免误报', () => {
    expect(detectLegacyEnvFlags({
      env: { EDU_SMOKE: '0', EDU_E2E: 'true', EDU_LLM_VERIFY: '' },
      isPackaged: true
    })).toEqual([])
    expect(detectLegacyEnvFlags({ env: {}, isPackaged: true })).toEqual([])
  })
})
