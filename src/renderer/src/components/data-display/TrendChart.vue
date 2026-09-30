<template>
  <div ref="chartRef" class="trend-chart" :style="{ height: `${height}px` }" />
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch, shallowRef } from 'vue'

const props = defineProps({
  data: { type: Object, required: true },
  height: { type: Number, default: 200 },
  theme: { type: String, default: '' }
})

const chartRef = ref(null)
const chart = shallowRef(null)

async function initChart() {
  if (!chartRef.value) return
  const echarts = await import('echarts')
  chart.value = echarts.init(chartRef.value, props.theme || undefined)
  updateChart()
}

function updateChart() {
  if (!chart.value || !props.data) return
  chart.value.setOption(props.data, true)
}

function handleResize() {
  chart.value?.resize()
}

watch(() => props.data, updateChart, { deep: true })

onMounted(() => {
  initChart()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  chart.value?.dispose()
})
</script>

<style scoped>
.trend-chart {
  width: 100%;
}
</style>