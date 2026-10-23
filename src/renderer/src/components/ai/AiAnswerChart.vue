<template>
  <div class="ai-answer-chart">
    <div ref="chartEl" class="ai-answer-chart__canvas" role="img" :aria-label="ariaLabel"></div>
    <p class="ai-answer-chart__insight">{{ insight }}</p>
    <details class="ai-answer-chart__data">
      <summary>查看数据</summary>
      <table>
        <thead><tr><th v-if="hasRank">名次</th><th>项目</th><th>数值</th></tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.label">
            <td v-if="hasRank">{{ row.rank ?? '-' }}</td>
            <td>{{ row.label }}<span v-if="row.meta" class="ai-answer-chart__meta"> · {{ row.meta }}</span></td>
            <td>{{ row.text || row.value }}</td>
          </tr>
        </tbody>
      </table>
    </details>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useEcharts } from '../../utils/useEcharts'

const props = defineProps({
  card: { type: Object, required: true }
})

const chartEl = ref(null)
const isBars = computed(() => props.card?.kind === 'bars')
const rows = computed(() => {
  const raw = isBars.value ? props.card?.rows || [] : props.card?.points || []
  return raw.map((item, index) => ({
    label: String(item.label ?? item.name ?? index + 1),
    value: Number(item.value) || 0,
    text: item.text || String(item.value ?? ''),
    rank: item.rank,
    meta: item.meta || ''
  }))
})
const hasRank = computed(() => rows.value.some(row => row.rank != null))

const insight = computed(() => {
  if (!rows.value.length) return '暂无可绘制数据。'
  const sorted = [...rows.value].sort((a, b) => b.value - a.value)
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (isBars.value) {
    return `${first.label}最高（${first.text}），${last.label}最低（${last.text}）。`
  }
  return `共 ${rows.value.length} 个时间点，最高为 ${first.label}（${first.text}）。`
})

const ariaLabel = computed(() => `${props.card?.title || '统计图'}。${insight.value}`)

const { render } = useEcharts(chartEl, () => {
  if (!rows.value.length) return null
  const labels = rows.value.map(r => r.label)
  const values = rows.value.map(r => r.value)
  const reduceMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const styles = typeof getComputedStyle !== 'undefined' ? getComputedStyle(document.documentElement) : null
  const accent = styles?.getPropertyValue('--accent').trim() || '#1F4F7A'
  const line = styles?.getPropertyValue('--line-2').trim() || '#EAF0F6'
  const text3 = styles?.getPropertyValue('--text-3').trim() || '#5B6B7F'
  const text2 = styles?.getPropertyValue('--text-2').trim() || '#334155'
  return {
    animation: !reduceMotion,
    animationDuration: 240,
    grid: { left: 12, right: 18, top: 14, bottom: isBars.value ? 14 : 34 },
    tooltip: { trigger: 'axis', axisPointer: { type: isBars.value ? 'shadow' : 'line' } },
    xAxis: isBars.value
      ? { type: 'value', splitLine: { lineStyle: { color: line } }, axisLabel: { color: text3 } }
      : { type: 'category', data: labels, axisLabel: { color: text3 }, axisLine: { lineStyle: { color: line } } },
    yAxis: isBars.value
      ? { type: 'category', data: labels, inverse: true, axisLabel: { color: text2 }, axisLine: { show: false } }
      : { type: 'value', splitLine: { lineStyle: { color: line } }, axisLabel: { color: text3 } },
    series: [{
      type: isBars.value ? 'bar' : 'line',
      data: values,
      smooth: !isBars.value,
      symbolSize: 6,
      barMaxWidth: 24,
      itemStyle: { color: accent, borderRadius: isBars.value ? [4, 4, 4, 4] : 0 },
      lineStyle: { color: accent, width: 2 },
      areaStyle: isBars.value ? undefined : { color: accent, opacity: .1 }
    }]
  }
})

watch(() => props.card, render, { deep: true })
</script>

<style scoped>
.ai-answer-chart { margin-top: 8px; }
.ai-answer-chart__canvas { width: 100%; height: 220px; }
.ai-answer-chart__insight {
  margin: 4px 0 0;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.55;
}
.ai-answer-chart__data {
  margin-top: 8px;
  color: var(--text-3);
  font-size: 12px;
}
.ai-answer-chart__data summary { cursor: pointer; }
.ai-answer-chart__data table {
  width: 100%;
  margin-top: 6px;
  border-collapse: collapse;
}
.ai-answer-chart__data th,
.ai-answer-chart__data td {
  padding: 4px 6px;
  border-bottom: 1px solid var(--line-2);
  text-align: left;
}
.ai-answer-chart__data td:last-child { text-align: right; font-variant-numeric: tabular-nums; }
.ai-answer-chart__meta { color: var(--text-mute); }
@media (prefers-reduced-motion: reduce) {
  .ai-answer-chart * { scroll-behavior: auto; }
}
</style>
