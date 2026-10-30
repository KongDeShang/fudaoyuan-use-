import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  captureContext,
  clearDiagnosticEvidence,
  exportDiagnosticEvidence,
  formatLatestDiagnosticError,
  getDiagnosticLocation,
  getDiagnosticSummary,
  getRecentDiagnosticErrors,
  installDiagnostics,
  openDiagnosticLogFolder,
  recordDiagnosticError,
  recordDiagnosticEvent
} from '../src/renderer/src/utils/diagnostics/client.js'
import { clearRuntimeErrors, recordError } from '../src/renderer/src/utils/rendererErrors.js'

function bridge(overrides = {}) {
  return {
    isElectron: true,
    platform: 'win32',
    diag: {
      error: vi.fn(async () => ({ report_id: 'r1' })),
      event: vi.fn(async () => ({ ok: true })),
      summary: vi.fn(async () => ({ session_reports: 3 })),
      format: vi.fn(async () => 'latest error'),
      export: vi.fn(async () => ({ ok: true, path: 'C:/logs/evidence.json' })),
      location: vi.fn(async () => ({ evidence: { directory: 'C:/logs' } })),
      clear: vi.fn(async () => true),
      ...overrides
    },
    app: { openPath: vi.fn(async () => ({ ok: true })) }
  }
}

beforeEach(() => {
  clearRuntimeErrors()
  vi.stubGlobal('window', { electronAPI: bridge() })
})

afterEach(async () => {
  await clearDiagnosticEvidence()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('diagnostics client', () => {
  it('captureContext 只收环境字段并允许覆盖', () => {
    const context = captureContext({ feature: 'settings', operation: 'load' })
    expect(context).toMatchObject({
      feature: 'settings',
      operation: 'load',
      platform: 'win32',
      session_id: expect.stringMatching(/^ses_/)
    })
    expect(context.online === undefined || typeof context.online === 'boolean').toBe(true)
  })

  it('recordDiagnosticError 同时保留本地副本并交给主进程', async () => {
    const result = await recordDiagnosticError(
      { message: 'render failed', stack: 'stack', source: 'vue', where: 'render' },
      { route: '/students' }
    )
    expect(result).toEqual({ report_id: 'r1' })
    expect(window.electronAPI.diag.error).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Error',
      message: 'render failed',
      context: expect.objectContaining({ route: '/students' })
    }))
    expect(getRecentDiagnosticErrors()[0]).toMatchObject({ message: 'render failed' })
  })

  it('主进程异常时记录不抛错，摘要与格式化走降级', async () => {
    const api = bridge()
    api.diag.error.mockRejectedValueOnce(new Error('ipc down'))
    api.diag.summary.mockRejectedValueOnce(new Error('summary down'))
    api.diag.format.mockRejectedValueOnce(new Error('format down'))
    fixtureWindow(api)
    expect(await recordDiagnosticError({ message: 'still local' })).toBeNull()
    expect(await getDiagnosticSummary()).toMatchObject({ session_reports: 1, bridge: false })
    expect(await formatLatestDiagnosticError()).toBe('')
    expect(await recordDiagnosticEvent({ operation: 'save', level: 'warn' })).toEqual({ ok: true })
  })

  it('installDiagnostics 幂等，并在卸载后停止转发', async () => {
    const onReport = vi.fn()
    const off = installDiagnostics({
      getRoute: () => '/home',
      getVersion: () => '5.2.0',
      onReport
    })
    const offAgain = installDiagnostics({ onReport })
    recordError('storage', new Error('disk full'))
    await vi.waitFor(() => expect(window.electronAPI.diag.error).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(onReport).toHaveBeenCalledWith({ report_id: 'r1' }))
    off()
    offAgain()
    recordError('storage', new Error('after off'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(window.electronAPI.diag.error).toHaveBeenCalledTimes(1)
  })

  it('摘要、导出、定位、打开目录与清空都有桥接和降级路径', async () => {
    expect(await getDiagnosticSummary()).toEqual({ session_reports: 3 })
    expect(await exportDiagnosticEvidence()).toEqual({ ok: true, path: 'C:/logs/evidence.json' })
    expect(await getDiagnosticLocation()).toEqual({ evidence: { directory: 'C:/logs' } })
    expect(await openDiagnosticLogFolder()).toBe(true)
    expect(window.electronAPI.app.openPath).toHaveBeenCalledWith('C:/logs')
    expect(await clearDiagnosticEvidence()).toBe(true)

    fixtureWindow(null)
    expect(await getDiagnosticSummary()).toMatchObject({ bridge: false })
    expect(await exportDiagnosticEvidence()).toMatchObject({ bridge: false })
    expect(await getDiagnosticLocation()).toBeNull()
    expect(await openDiagnosticLogFolder()).toBe(false)
    expect(await clearDiagnosticEvidence()).toBe(true)
  })
})

function fixtureWindow(api) {
  vi.stubGlobal('window', api ? { electronAPI: api } : {})
}
