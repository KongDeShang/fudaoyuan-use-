// @ts-check
import { ref, computed, onMounted, onActivated, onBeforeUnmount, nextTick } from 'vue'

/**
 * 长列表「增量渲染」的统一入口（P4-1）。
 *
 * 只渲染前 pageSize 项，底部哨兵进入视口就追加一页；筛选/来源变化时由调用方
 * `reset()` 回到第一页。与 VirtualList.vue 的差异：这是**追加式**渲染，DOM 只增不减，
 * 适合行高不定、量级在几千以内的卡片网格；VirtualList 是**窗口式**渲染，适合行高
 * 已知、量级更大且要回收 DOM 的列表（如日志）。
 *
 * 为什么从 Students.vue 抽出来：同一套「哨兵 + IntersectionObserver + keep-alive 重连」
 * 逻辑不该只活在学生页。调用方仍保留自己的 watch（筛选变化 reset、结果集大小变化
 * 只重连不动页码），这里只负责渲染窗口与哨兵生命周期。
 */

/**
 * 纯函数：取前 count 项。抽出来是为了在 node 下可单测。
 * @param {any[]} items
 * @param {number} count
 */
export function incrementalSlice(items, count) {
  const list = Array.isArray(items) ? items : []
  return list.slice(0, Math.max(0, count))
}

/**
 * @param {import('vue').Ref<any[]> | import('vue').ComputedRef<any[]>} source
 * @param {{pageSize?: number, rootMargin?: string}} [options]
 */
export function useIncrementalList(source, { pageSize = 60, rootMargin = '200px 0px' } = {}) {
  const renderedCount = ref(pageSize)
  const sentinel = ref(null)
  /** @type {IntersectionObserver|null} */
  let observer = null

  const total = () => (Array.isArray(source.value) ? source.value.length : 0)
  const visible = computed(() => incrementalSlice(source.value, renderedCount.value))
  const hasMore = computed(() => renderedCount.value < total())

  function reset() {
    renderedCount.value = pageSize
  }

  /**
   * 哨兵可能因「结果 ≤ 一页」而没渲染出来；结果一变又要从头数 —— 每次筛选变化后
   * 重连观察器，避免「哨兵出现了却没人看它」。
   */
  function ensureObserve() {
    nextTick(() => {
      if (sentinel.value && observer) {
        observer.disconnect()
        observer.observe(sentinel.value)
      }
    })
  }

  function mount() {
    if (typeof IntersectionObserver === 'undefined') return
    observer = new IntersectionObserver((entries) => {
      const count = total()
      for (const en of entries) {
        if (en.isIntersecting && renderedCount.value < count) {
          renderedCount.value = Math.min(renderedCount.value + pageSize, count)
        }
      }
    }, { rootMargin })
    ensureObserve()
  }

  onMounted(mount)
  onActivated(ensureObserve)
  onBeforeUnmount(() => {
    if (observer) observer.disconnect()
    observer = null
  })

  return { visible, renderedCount, hasMore, sentinel, reset, ensureObserve }
}
