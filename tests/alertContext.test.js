import { describe, expect, it } from 'vitest'
import { getAlertContexts, getAlertContextIndex, markCollectionDirty } from '../src/renderer/src/utils/alertContext.js'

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

  it('B2-3：单类关联记录改动只重算该类波及的学生，无记录学生复用原对象', () => {
    const now = new Date('2026-10-27T12:00:00').getTime()
    const st = {
      dataRevision: 1,
      students: [
        { id: 's1', name: '张三' },
        { id: 's2', name: '李四' },
        { id: 's3', name: '王五' }
      ],
      talks: [{ id: 't1', studentId: 's1', date: '2026-09-01', content: '' }],
      attendance: [], focus: [], warnhelp: [], discipline: [], safety: [],
      scores: [{ id: 'sc1', studentId: 's3', course: '高数', score: 88 }],
      graduate: [], courses: [], timetable: [], settings: {}, classOf: () => ''
    }
    const first = getAlertContexts(st, now)
    const s1a = first.find(c => c.id === 's1')
    const s2a = first.find(c => c.id === 's2')
    const s3a = first.find(c => c.id === 's3')
    expect(s1a.daysSinceLastTalk).toBeGreaterThan(0)

    // 只动 s1 的谈话；s2 没有任何记录、s3 只有成绩，都不该被重算。
    st.talks = [...st.talks, { id: 't2', studentId: 's1', date: '2026-10-27', content: '' }]
    st.dataRevision = 2
    markCollectionDirty('talks')

    const second = getAlertContexts(st, now)
    const s1b = second.find(c => c.id === 's1')
    const s2b = second.find(c => c.id === 's2')
    const s3b = second.find(c => c.id === 's3')
    expect(s1b.daysSinceLastTalk).toBe(0)
    expect(s1b).not.toBe(s1a)
    expect(s2b).toBe(s2a)
    expect(s3b).toBe(s3a)
  })
})
