/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div ref="chartRef" class="trend-chart" :style="{ height: `${height}px` }" />
</template>

<script setup>
import { ref, watch } from 'vue'
import { useEcharts } from '../../utils/useEcharts'

const props = defineProps({
  data: { type: Object, required: true },
  height: { type: Number, default: 200 },
  theme: { type: String, default: '' }
})

const chartRef = ref(null)

// 实例的 init / resize / dispose 全在 useEcharts 里，这里只负责"画什么"
const { render } = useEcharts(chartRef, () => props.data, { theme: props.theme })

// deep：调用方传的是计算出来的 option 对象，内部分支变化也要重画
watch(() => props.data, render, { deep: true })
</script>

<style scoped>
.trend-chart {
  width: 100%;
}
</style>
