import { describe, expect, it, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createDiagnostics, registerDiagnosticsIpc } from '../src/main/diag/index.js'

const roots = []
function tempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-diag-kit-'))
  roots.push(dir)
  return dir
}
afterEach(() => {
  while (roots.length) {
    try { fs.rmSync(roots.pop(), { recursive: true, force: true }) } catch (_) {}
  }
})

describe('诊断套件 · 主进程', () => {
  it('错误会写入结构化证据日志，自由文本经过脱敏', async () => {
    const root = tempRoot()
    const kit = createDiagnostics({ userDataDir: root })
    const result = kit.recordError({
      name: 'Error',
      message: '保存失败 token=secret-token C:\\Users\\teacher\\data',
      stack: 'at A\nat B'
    }, { feature: 'storage', operation: 'save' })
    expect(result.report_id).toMatch(/^err_/)
    await kit.errorLog.flush()
    const rows = await kit.errorLog.read()
    expect(rows).toHaveLength(1)
    expect(rows[0].error.message).not.toContain('secret-token')
    expect(rows[0].context.feature).toBe('storage')
    kit.clear()
  })

  it('注册 diag IPC，并通过同一个 kit 返回摘要', async () => {
    const kit = createDiagnostics({ userDataDir: tempRoot() })
    const handlers = new Map()
    const ipcMain = { handle: (channel, fn) => handlers.set(channel, fn) }
    registerDiagnosticsIpc({ ipcMain, kit, assertTrusted: () => {} })
    expect(handlers.has('diag:error')).toBe(true)
    expect(handlers.has('diag:summary')).toBe(true)
    const summary = await handlers.get('diag:summary')({})
    expect(summary.session_reports).toBe(0)
    const result = await handlers.get('diag:error')({}, {
      payload: { name: 'Error', message: '测试错误' },
      context: { feature: 'ui', operation: 'test' }
    })
    expect(result.report_id).toMatch(/^err_/)
  })
})
