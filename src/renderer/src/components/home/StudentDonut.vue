/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-card class="section-card" shadow="hover">
    <template #header>
      <span class="card-title">👥 学生分布</span>
    </template>
    <div class="donut-container">
      <div ref="donutRef" class="donut-chart" />
      <div class="donut-center">
        <div class="donut-value">{{ focusOnlyCount + crisisCount }}</div>
        <div class="donut-label">需关注</div>
      </div>
    </div>
    <div class="donut-legend">
      <div class="legend-item">
        <span class="legend-dot" style="background: #F87171" />
        <span>心理危机未解除 {{ crisisCount }}</span>
      </div>
      <div class="legend-item">
        <span class="legend-dot" style="background: #FBBF24" />
        <span>重点关注 {{ focusOnlyCount }}</span>
      </div>
      <div class="legend-item">
        <span class="legend-dot" style="background: #6B8AFF" />
        <span>其余在读 {{ normalCount }}</span>
      </div>
    </div>
  </el-card>
</template>

<script setup>
/**
 * 学生分布环形图。
 *
 * 抽出来是因为 echarts 的 init / resize / dispose 生命周期是全页唯一有状态的
 * 代码：以前它和 20 多个纯 computed 混在 Home.vue 里，既看不出边界，也没法单独
 * 测。现在这一页只管算数字，画图归这里。
 *
 * 实例生命周期交给 utils/useEcharts（与 TrendChart 共用一套，含异步初始化的
 * 竞态处理和 ResizeObserver）。
 *
 * 调用方用 v-if 控制挂载（没学生时不渲染整张卡），所以这里不需要再判空。
 */
import { ref, watch } from 'vue'
import { useEcharts } from '../../utils/useEcharts'

const props = defineProps({
  studentsCount: { type: Number, default: 0 },
  focusCount: { type: Number, default: 0 },
  crisisCount: { type: Number, default: 0 },
  // 这两块由 useDashboard 算好传进来，**不在这里用总数相减重算**：
  // 相减要求"心理危机一定也是重点关注"，而这个包含关系并不成立，
  // 减出负数后各处再用 Math.max(0, …) 盖住，图例和饼图就对不上了。
  // 口径只留一处，这里只负责画。
  focusOnlyCount: { type: Number, default: 0 },
  normalCount: { type: Number, default: 0 }
})

const donutRef = ref(null)

const { render } = useEcharts(donutRef, () => {
  // 数据全为 0 时不画（全是 0 的饼图会渲染成一片空白加一个"0"标签）
  const data = [
    { value: props.crisisCount, name: '心理危机', itemStyle: { color: '#F87171' } },
    { value: props.focusOnlyCount, name: '重点关注', itemStyle: { color: '#FBBF24' } },
    { value: props.normalCount, name: '其余在读', itemStyle: { color: '#6B8AFF' } }
  ].filter(d => d.value > 0)
  if (!data.length) return null
  return {
    series: [{
      type: 'pie',
      radius: ['60%', '85%'],
      center: ['50%', '50%'],
      label: { show: false },
      data,
      emphasis: { scaleSize: 4 }
    }]
  }
})

watch(
  () => [props.studentsCount, props.focusCount, props.crisisCount, props.focusOnlyCount, props.normalCount],
  render
)
</script>

<style scoped>
/* 卡片外壳（.section-card / .card-title）已归到 styles/tokens.css 的
   「页面通用模式」，这里只剩环形图自己的类。 */

.donut-container {
  position: relative;
  width: 100%;
  height: 180px;
}

.donut-chart {
  width: 100%;
  height: 100%;
}

.donut-center {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
}

.donut-value {
  font-size: 24px;
  font-weight: 700;
  color: var(--text-1);
}

.donut-label {
  font-size: 12px;
  color: var(--text-3);
}

.donut-legend {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 12px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-2);
}

.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}
</style>
