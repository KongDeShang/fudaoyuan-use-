import { describe, expect, it } from 'vitest'
import { buildClassProfiles } from '../src/renderer/src/utils/classProfile.js'

describe('班级画像（P3-3）', () => {
  const store = () => ({
    dataRevision: 1,
    students: [
      { id: 's1', name: '张三', class: '机械1班' },
      { id: 's2', name: '李四', class: '机械1班' },
      { id: 's3', name: '王五', class: '机械2班' }
    ],
    talks: [], attendance: [], focus: [], warnhelp: [], discipline: [],
    safety: [], scores: [], graduate: [], settings: {}, classOf: () => ''
  })

  it('按班级分组，数字来自 buildContext（同源）', () => {
    const s = store()
    s.focus = [{ studentName: '张三', category: '心理', level: 'L1' }]
    const profiles = buildClassProfiles(s)
    expect(profiles.map(p => p.className)).toEqual(['机械1班', '机械2班'])
    const c1 = profiles.find(p => p.className === '机械1班')
    expect(c1.studentCount).toBe(2)
    expect(c1.focusL1Count).toBe(1)
    expect(c1.alertCount).toBeGreaterThan(0) // 张三命中 psych-l1 / no-talk-l1
  })

  it('空库不抛，返回空数组', () => {
    expect(buildClassProfiles({ ...store(), students: [], dataRevision: 2 })).toEqual([])
  })
})
