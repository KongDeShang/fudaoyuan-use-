/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div ref="viewport" class="vl-viewport" @scroll.passive="onScroll">
    <div class="vl-spacer" :style="{ height: totalHeight + 'px' }">
      <div class="vl-window" :style="windowStyle">
        <div
          v-for="(item, i) in visible"
          :key="keyOf ? keyOf(item) : i"
          :ref="setRowRef(i)"
          class="vl-row"
        >
          <slot :item="item" :index="range.start + i" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * VirtualList（2.1）——div 列表虚拟滚动
 *
 * props：
 *  - items：任意数组
 *  - itemHeight：估算行高（动态高度模式下作为首次渲染的初始值）
 *  - overscan：上下缓冲行数（默认 6）
 *  - keyOf：行 key 函数（默认用渲染序号）
 *  - fixedHeight：true=固定行高（快速路径，不测量）；false=动态测量
 *
 * 动态测量：每行渲染后记录真实高度；高度变化（如展开详情）时
 * 通过 expose() 的 invalidate(index) 让该行被重新测量。
 */
import { computed, ref, reactive, onMounted, onBeforeUnmount } from 'vue'
import { buildOffsets, rangeAt } from '../../utils/virtualList'

const props = defineProps({
  items: { type: Array, default: () => [] },
  itemHeight: { type: Number, default: 48 },
  overscan: { type: Number, default: 6 },
  keyOf: { type: Function, default: null },
  fixedHeight: { type: Boolean, default: true }
})

const viewport = ref(null)
const scrollTop = ref(0)
const viewportH = ref(0)
/**
 * 实测行高表。**必须是响应式的** —— `offsets` 是由它算出来的 computed，
 * 而 plain Map 的 set/delete 不会触发依赖更新：于是动态行高模式下
 * 「测量 → 写进高度表」这一步完全没用上，列表永远按 itemHeight 估算排布，
 * 展开详情后下方的行会叠在一起/露出空白。日志页的展开正是靠这条路径。
 */
const heights = reactive(new Map())
const rowEls = new Map()

const offsets = computed(() => buildOffsets(heights, props.items.length, props.itemHeight))
const range = computed(() =>
  rangeAt(offsets.value, props.items.length, scrollTop.value, viewportH.value, props.overscan)
)
const totalHeight = computed(() => range.value.totalHeight)
const visible = computed(() => props.items.slice(range.value.start, range.value.end))
const windowStyle = computed(() => ({
  transform: `translateY(${range.value.paddingTop}px)`
}))

function onScroll(e) {
  scrollTop.value = e.target.scrollTop
}

function measure() {
  if (props.fixedHeight) return
  // key 必须是**绝对索引**：buildOffsets 按绝对索引取高度表，
  // 用窗口内相对索引会把行高记到错误的行上（滚动一屏后前缀和错位）。
  rowEls.forEach((el, abs) => {
    if (el && el.offsetHeight > 0) heights.set(abs, el.offsetHeight)
  })
}

function setRowRef(i) {
  const abs = range.value.start + i
  return (el) => {
    if (el) rowEls.set(abs, el)
    else rowEls.delete(abs)
  }
}

/** 某行高度可能变了（展开/折叠/内容变化）：标记重测。
 *  index 是**绝对索引**（调用方传 range.start + i），与高度表同口径。 */
function invalidate(index) {
  heights.delete(index)
  // 触发重渲染后重新测量
  requestAnimationFrame(measure)
}

function onResize() {
  if (viewport.value) {
    viewportH.value = viewport.value.clientHeight
    measure()
  }
}

let ro = null
onMounted(() => {
  onResize()
  ro = new ResizeObserver(onResize)
  ro.observe(viewport.value)
})
onBeforeUnmount(() => { ro && ro.disconnect() })

defineExpose({ invalidate, refresh: measure })
</script>

<style scoped>
.vl-viewport { overflow-y: auto; height: 100%; }
.vl-spacer { position: relative; width: 100%; }
.vl-window { position: absolute; left: 0; right: 0; top: 0; will-change: transform; }
</style>
