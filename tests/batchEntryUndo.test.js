import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { applyBatchEntry } from '../src/renderer/src/utils/batchEntry.js'
import { createActions } from '../src/renderer/src/stores/actions.js'
import { createMutationService } from '../src/renderer/src/stores/mutation.js'

/**
 * U-1：批量登记可整批撤销——日志带 recordIds，日志页 restoreBatchEntry 经
 * mutation 整批软删；批后重复点击不会二次生效。
 */
describe('U-1 批量登记撤销', () => {
  it('批量登记留 undoBatchEntry，撤销后这批记录全部移除', () => {
    const talks = ref([])
    const logs = ref([])
    const students = ref([])
    const settings = ref({})
    const markDirty = () => {}
    const store = {
      talks: talks.value,
      logs: logs.value,
      students: students.value,
      settings: settings.value,
      markDirty,
      addLog: (/** @type {any} */ entry) => {
        const log = { id: 'l' + (logs.value.length + 1), ...entry }
        logs.value.unshift(log)
        return log
      }
    }
    store.mutations = createMutationService({
      getCollection: (/** @type {string} */ name) => store[name],
      markDirty: () => {}
    })

    const created = applyBatchEntry(store, {
      collection: 'talks',
      names: ['张伟', '李娜', '王强'],
      values: { content: '学期谈话', date: '2026-10-01' },
      make: (/** @type {any} */ v) => ({ ...v, id: 'talk-' + v.studentName })
    })
    expect(created).toHaveLength(3)
    expect(store.talks).toHaveLength(3)
    expect(logs.value[0].undoBatchEntry).toMatchObject({ collection: 'talks' })
    expect(logs.value[0].undoBatchEntry.recordIds).toHaveLength(3)

    const actions = createActions({
      logs, settings, students,
      dataRefs: { talks, students },
      canonicalPart: (/** @type {string} */ x) => x,
      markDirty,
      getMutations: () => store.mutations
    })
    const undo = actions.restoreBatchEntry(logs.value[0].id)
    expect(undo.ok).toBe(true)
    expect(undo.restored).toBe(3)
    expect(store.talks.filter((/** @type {any} */ r) => !r.deletedAt)).toHaveLength(0)

    // 再点一次：已撤销，不再二次生效。
    expect(actions.restoreBatchEntry(logs.value[0].id).ok).toBe(false)
  })

  it('没有 undoBatchEntry 的日志不给撤销', () => {
    const logs = ref([{ id: 'plain', module: 'students', action: '查看' }])
    const actions = createActions({
      logs, settings: ref({}), students: ref([]),
      dataRefs: {}, canonicalPart: (/** @type {string} */ x) => x,
      markDirty: () => {}, getMutations: () => null
    })
    expect(actions.restoreBatchEntry('plain')).toMatchObject({ ok: false })
  })
})
