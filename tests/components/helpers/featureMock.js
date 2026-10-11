/**
 * useFeature 的替身（组件测试用）：档位开关得能在用例里改。
 *
 * 组件在 setup 阶段就调用 useFeature('student.profile') 并解构出 ok，
 * 所以替身必须返回**响应式的 computed**，而不是一个死值 ——
 * 否则测不了"同一份代码在两种档位下各自的表现"。
 */
import { computed, ref } from 'vue'

export const featureFlags = ref({})

export function useFeature (name) {
  return {
    ok: computed(() => featureFlags.value[name] !== false),
    visibleByTier: () => true
  }
}

export function setFeature (name, on) {
  featureFlags.value = { ...featureFlags.value, [name]: on }
}
