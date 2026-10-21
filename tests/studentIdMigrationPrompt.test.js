import { describe, it, expect } from 'vitest'
import {
  studentIdPromptDecision,
  studentIdPromptSignature,
  dismissStudentIdPrompt
} from '../src/renderer/src/utils/studentIdMigrationPrompt'

describe('O2 studentId 首次升级预检', () => {
  const plan = { fixableTotal: 3, ambiguousTotal: 2, orphanTotal: 1 }

  it('有缺口时给出提醒，签名由三类计数组成', () => {
    const d = studentIdPromptDecision(plan, {})
    expect(d).toEqual({ signature: '3:2:1', fixableTotal: 3, ambiguousTotal: 2, orphanTotal: 1 })
    expect(studentIdPromptSignature(plan)).toBe('3:2:1')
  })

  it('无缺口不提醒', () => {
    expect(studentIdPromptDecision({ fixableTotal: 0, ambiguousTotal: 0, orphanTotal: 0 }, {})).toBeNull()
  })

  it('点过稍后后同一签名不再打扰；缺口变化会重新提醒', () => {
    expect(studentIdPromptDecision(plan, { studentIdPromptDismissed: '3:2:1' })).toBeNull()
    expect(studentIdPromptDecision({ ...plan, orphanTotal: 2 }, { studentIdPromptDismissed: '3:2:1' })).not.toBeNull()
  })

  it('稍后写入 settings 并标脏，不改业务集合', () => {
    const dirty = []
    const store = { settings: { userName: '孔' }, markDirty: (k) => dirty.push(k) }
    dismissStudentIdPrompt(store, '3:2:1')
    expect(store.settings.userName).toBe('孔')
    expect(store.settings.studentIdPromptDismissed).toBe('3:2:1')
    expect(dirty).toEqual(['settings'])
  })
})
