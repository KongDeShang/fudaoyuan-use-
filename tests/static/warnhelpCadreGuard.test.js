import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * C（2026-11-02）：学业预警保存前接入班委端「学生必须来自本班名册」校验的接线守卫。
 * 行为单测在 tests/cadreStudentGuard.test.js；这里只钉「页面确实接了」。
 */
describe('学业预警名册校验接线（C）', () => {
  it('保存提交经 submitWarnhelp → cadreStudentSaveCheck', () => {
    const src = readFileSync(fileURLToPath(new URL('../../src/renderer/src/views/Warnhelp.vue', import.meta.url)), 'utf8')
    expect(src).toContain("from '../utils/cadreStudentGuard'")
    expect(src).toContain('@submit="submitWarnhelp"')
    expect(src).toContain('cadreStudentSaveCheck({')
    expect(src).toContain('function submitWarnhelp')
  })
})
