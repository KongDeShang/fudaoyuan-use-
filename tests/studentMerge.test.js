import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { duplicateStudentGroups, buildStudentMergePlan, applyStudentMergePlan } from '../src/renderer/src/utils/studentMerge.js'
import { createActions } from '../src/renderer/src/stores/actions.js'

function makeStore() {
  return {
    students: [
      { id: 's1', name: '张伟', studentNo: '2021001', class: '计算机1班', phone: '' },
      { id: 's2', name: '张伟', studentNo: '2021001', class: '计算机1班', phone: '13800000001' }
    ],
    talks: [
      { id: 't1', studentId: 's2', studentName: '张伟', topic: '学习' },
      { id: 't2', studentName: '张伟', topic: '无主' }
    ],
    scores: [],
    markDirty() {}
  }
}

describe('重复学生识别与合并', () => {
  it('同学号只产生一组，不因同名同班重复列出', () => {
    const groups = duplicateStudentGroups(makeStore())
    expect(groups).toHaveLength(1)
    expect(groups[0].students.map(s => s.id).sort()).toEqual(['s1', 's2'])
  })

  it('预演只读，不修改 store', () => {
    const store = makeStore()
    const plan = buildStudentMergePlan(store, 's1', ['s2'])
    expect(plan.ok).toBe(true)
    expect(plan.primaryAfter.phone).toBe('13800000001')
    expect(store.students).toHaveLength(2)
    expect(store.talks[0].studentId).toBe('s2')
  })

  it('合并后补空字段、转关联、删重复；同名无主记录只计数不猜', () => {
    const store = makeStore()
    const plan = buildStudentMergePlan(store, 's1', ['s2'])
    const result = applyStudentMergePlan(store, plan)
    expect(result.ok).toBe(true)
    expect(store.students.map(s => s.id)).toEqual(['s1'])
    expect(store.students[0].phone).toBe('13800000001')
    expect(store.talks.find(t => t.id === 't1').studentId).toBe('s1')
    expect(store.talks.find(t => t.id === 't2').studentId).toBeUndefined()
    expect(result.ambiguous).toBe(1)
    expect(result.reassigned).toBe(1)
  })
})

describe('合并撤销', () => {
  it('恢复重复档案、主档案字段和关联记录', () => {
    const students = ref([
      { id: 's1', name: '张伟', phone: '139' },
      { id: 's2', name: '张伟', phone: '' }
    ])
    const talks = ref([{ id: 't1', studentId: 's1', studentName: '张伟' }])
    const logs = ref([{
      id: 'l1',
      module: '学生档案',
      mergeUndo: {
        primaryId: 's1',
        primaryBefore: { id: 's1', name: '张伟', phone: '' },
        duplicates: [{ index: 1, record: { id: 's2', name: '张伟', phone: '' } }],
        related: [{ collection: 'talks', records: [{ id: 't1', before: { id: 't1', studentId: 's1', studentName: '张伟' } }] }]
      }
    }])
    const settings = ref({})
    const actions = createActions({
      logs,
      settings,
      students,
      dataRefs: { students, talks },
      canonicalPart: (x) => x,
      markDirty: () => {}
    })
    const r = actions.restoreMerge('l1')
    expect(r.ok).toBe(true)
    expect(students.value.map(s => s.id).sort()).toEqual(['s1', 's2'])
    expect(talks.value[0].studentId).toBe('s1')
    expect(logs.value.find(l => l.id === 'l1').restoredAt).toBeTruthy()
  })
})
