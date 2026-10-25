import { ref } from 'vue'

/**
 * 系统状态 refs（T2-B5 part 2）：设置、日志、草稿、导航信号、持久化状态。
 * appStore 解构使用，返回 API 不变。
 */
export function createSystemSlice() {
  return {
    settings: /** @type {import('vue').Ref<Record<string, any>>} */ (ref({})),
    custom: ref({}),
    seatPlan: ref({ rows: 3, cols: 4, assignments: [] }),
    logs: ref([]),
    syncState: ref({ schemaVersion: 1, changes: [], outbox: [], batches: [] }),
    conversations: ref([]),
    drafts: ref([]),
    profileRequest: ref(null),
    profileSection: ref(''),
    globalProfileId: ref(''),
    classFocus: ref(null),
    dbReady: ref(false),
    dbError: ref(''),
    saveError: ref(''),
    storageDegraded: ref(''),
    migrationResult: ref(null),
    loading: ref(true),
    dataRevision: ref(0)
  }
}
