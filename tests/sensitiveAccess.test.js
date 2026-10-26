import { describe, it, expect, vi } from 'vitest'

vi.mock('../src/renderer/src/utils/diagnostics/client.js', () => ({
  recordDiagnosticEvent: vi.fn()
}))

import { recordSensitiveRead } from '../src/renderer/src/utils/sensitiveAccess.js'
import { recordDiagnosticEvent } from '../src/renderer/src/utils/diagnostics/client.js'

/**
 * B4-2 · 敏感档案只读审计：只记「谁看了哪类」，不记原文。
 */

describe('敏感档案只读审计（B4-2）', () => {
  it('记录查看敏感域，且不包含原文内容', () => {
    recordSensitiveRead('张三', ['psych', 'talks', 'discipline'])
    const event = recordDiagnosticEvent.mock.calls[0][0]
    expect(event.feature).toBe('sensitive-read')
    expect(event.operation).toBe('profile-view')
    expect(event.message).toContain('张三')
    expect(event.message).toContain('心理摸排')
    expect(event.message).toContain('谈心谈话')
    expect(event.message).toContain('记过处分')
  })

  it('没有敏感域时不落日志；姓名缺失时仍记录（读动作发生了）', () => {
    recordDiagnosticEvent.mockClear()
    recordSensitiveRead('张三', [])
    expect(recordDiagnosticEvent).not.toHaveBeenCalled()
    recordSensitiveRead('', ['psych'])
    expect(recordDiagnosticEvent).toHaveBeenCalledTimes(1)
    expect(recordDiagnosticEvent.mock.calls[0][0].message).toContain('未填姓名')
  })
})
