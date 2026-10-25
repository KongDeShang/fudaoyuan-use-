import { computed, ref } from 'vue'

/**
 * 业务页共用的“材料抽屉”状态。各页只需要记住目标记录，不复制抽屉 DOM。
 */
export function useMaterialsDrawer() {
  const open = ref(false)
  const target = ref(null)
  const ownerType = computed(() => target.value?.ownerType || 'honor')
  const ownerId = computed(() => target.value?.ownerId || '')
  const title = computed(() => target.value?.title || '')
  const meta = computed(() => target.value?.meta || [])

  function openMaterials(ownerTypeValue, record, titleValue, metaValue = []) {
    if (!record || !record.id) return
    target.value = {
      ownerType: ownerTypeValue,
      ownerId: String(record.id),
      title: titleValue || '记录材料',
      meta: metaValue
    }
    open.value = true
  }

  function closeMaterials() {
    open.value = false
  }

  return { open, target, ownerType, ownerId, title, meta, openMaterials, closeMaterials }
}
