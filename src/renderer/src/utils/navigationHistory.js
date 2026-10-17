/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

import { computed, ref } from 'vue'

function cleanPath(path) {
  const p = String(path || '').trim()
  if (!p || p[0] !== '/') return ''
  return p.split('?')[0].split('#')[0]
}

const currentPagePath = ref('')
const previousPagePathValue = ref('')

export const previousPagePath = computed(() => previousPagePathValue.value)

export function recordPageNavigation(path, allowedPaths) {
  const next = cleanPath(path)
  if (!next) return false
  if (allowedPaths && !allowedPaths.has(next)) return false
  if (!currentPagePath.value) {
    currentPagePath.value = next
    return false
  }
  if (currentPagePath.value === next) return false
  previousPagePathValue.value = currentPagePath.value
  currentPagePath.value = next
  return true
}
