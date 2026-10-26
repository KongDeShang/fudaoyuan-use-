import { describe, expect, it } from 'vitest'
import { getAlertContexts, getAlertContextIndex } from '../src/renderer/src/utils/alertContext.js'

describe('预警上下文统一缓存（O-5）', () => {
  const store = (revision = 0) => ({
    dataRevision: revision,
    students: [{ id: 's1', name: '张三' }],
    talks: [], attendance: [], focus: [], warnhelp: [], discipline: [],
    safety: [], scores: [], graduate: [], settings: {}, classOf: () => ''
  })

  it('同一 revision 与日期内复用同一份结果，revision 变了才重算', () => {
    const a = store(1)
    const first = getAlertContexts(a, new Date('2026-10-27T12:00:00').getTime())
    const second = getAlertContexts(a, new Date('2026-10-27T12:00:00').getTime())
    expect(second).toBe(first)

    const b = store(2)
    const third = getAlertContexts(b, new Date('2026-10-27T12:00:00').getTime())
    expect(third).not.toBe(first)
  })

  it('getAlertContextIndex 按 id 建索引', () => {
    const index = getAlertContextIndex(store(3), new Date('2026-10-27T12:00:00').getTime())
    expect(index.get('s1').name).toBe('张三')
  })

  it('索引与上下文同缓存：同一 revision/日期内复用同一个 Map（不重建）', () => {
    const a = store(4)
    const first = getAlertContextIndex(a, new Date('2026-10-27T12:00:00').getTime())
    const second = getAlertContextIndex(a, new Date('2026-10-27T12:00:00').getTime())
    expect(second).toBe(first)
  })
})
