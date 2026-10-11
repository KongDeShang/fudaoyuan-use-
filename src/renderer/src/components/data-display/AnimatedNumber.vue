/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <span ref="el">{{ displayValue }}</span>
</template>

<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { prefersReducedMotion } from '../../utils/motion'

const props = defineProps({
  value: { type: [Number, String], default: 0 },
  duration: { type: Number, default: 600 },
  format: { type: Function, default: (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') }
})

const el = ref(null)
const displayValue = ref(props.format(props.value))

/**
 * 当前这段动画的 rAF 句柄。**必须有**，理由是两个都不报错的静默问题：
 *
 *   1. 数值连着变（仪表盘刷新、筛选后重新统计）时，后一段动画不会打断前一段 ——
 *      两个 `frame` 循环同时往同一个 `displayValue` 上写，谁最后写谁算。光标
 *      在数字上来回跳，最终停在哪个值取决于两个循环的相位，**不是数据不对，
 *      但看起来就是不对**。
 *   2. 组件卸载后循环还在跑（一直跑到 progress >= 1），期间不断写一个已经没人
 *      看的 ref。仪表盘上这种组件很多，一次路由切换会留下几十个这样的循环。
 */
let rafId = null
/** 屏幕上**当前**显示的数。被打断时下一段从这里接着走，而不是跳回旧值重来 */
let rendered = 0

function stop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
}

function animate(to) {
  stop()
  if (prefersReducedMotion() || !el.value) {
    rendered = to
    displayValue.value = props.format(to)
    return
  }

  const from = rendered
  const diff = to - from
  const start = performance.now()

  function frame(now) {
    const progress = Math.min((now - start) / props.duration, 1)
    const eased = 1 - Math.pow(1 - progress, 3)
    rendered = from + diff * eased
    displayValue.value = props.format(rendered)
    rafId = progress < 1 ? requestAnimationFrame(frame) : null
  }

  rafId = requestAnimationFrame(frame)
}

watch(() => props.value, (newVal) => {
  animate(Number(newVal) || 0)
})

onMounted(() => {
  animate(Number(props.value) || 0)
})

onUnmounted(stop)
</script>