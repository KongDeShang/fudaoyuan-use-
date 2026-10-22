import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { batchDeleteRecords } from '../src/renderer/src/utils/batchDelete.js'
import { createActions } from '../src/renderer/src/stores/actions.js'

describe('批量删除与撤销', () => {
  it('按 id 删除并记录原位置，撤销后放回', () => {
    const discipline = ref([
      { id: 'a', type: '警告' },
      { id: 'b', type: '严重警告' },
      { id: 'c', type: '记过' }
    ])
    const logs = ref([])
    const settings = ref({})
    const students = ref([])
    const dataRefs = { discipline, students }
    const markDirty = () => {}
    const store = {
      discipline: discipline.value,
      logs,
      settings,
      students,
      markDirty,
      addLog: (entry) => {
        const log = { id: 'l' + (logs.value.length + 1), ...entry }
        logs.value.unshift(log)
        return log
      }
    }
    const r = batchDeleteRecords(store, 'discipline', ['a', 'c'], { label: '处分记录' })
    expect(r.ok).toBe(true)
    discipline.value = store.discipline
    expect(discipline.value.map(x => x.id)).toEqual(['b'])
    expect(logs.value[0].undoBatchDelete.records).toHaveLength(2)
    const actions = createActions({ logs, settings, students, dataRefs, canonicalPart: x => x, markDirty })
    const undo = actions.restoreBatchDelete(logs.value[0].id)
    expect(undo.ok).toBe(true)
    expect(discipline.value.map(x => x.id)).toEqual(['a', 'b', 'c'])
  })
})
