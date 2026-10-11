<template>
  <!-- 空库：图形化空态（不报错、不占位白板） -->
  <div v-if="!hasAnyData" class="bs-empty">
    <div class="bs-empty__orb bs-empty__orb--a" />
    <div class="bs-empty__orb bs-empty__orb--b" />
    <el-icon class="bs-empty__icon"><DataAnalysis /></el-icon>
    <p class="bs-empty__title">数据大屏待点亮</p>
    <p class="bs-empty__sub">导入学生名单或生成示例数据后，趋势与预警图表会自动亮起</p>
  </div>

  <div v-else class="bs-grid">
    <!-- 大卡 · 近半年工作节奏趋势（渐变面积 + 光晕） -->
    <section class="bs-card bs-card--trend">
      <header class="bs-card__head">
        <span class="bs-card__title">
          <el-icon><TrendCharts /></el-icon> 近半年工作节奏
        </span>
        <span class="bs-card__hint">谈话 · 考勤 · 任务完成</span>
      </header>
      <div ref="trendRef" class="bs-chart bs-chart--trend" />
      <footer class="bs-legend">
        <span class="bs-legend__item" style="--dot: #4F8CFF"><i />谈心谈话</span>
        <span class="bs-legend__item" style="--dot: #22D3EE"><i />考勤记录</span>
        <span class="bs-legend__item" style="--dot: #A78BFA"><i />完成任务</span>
      </footer>
    </section>

    <!-- 小卡列（右侧三张纵向） -->
    <div class="bs-side">
      <!-- 玫瑰图 · 关注群体构成 -->
      <section class="bs-card bs-card--rose">
        <header class="bs-card__head">
          <span class="bs-card__title">
            <el-icon><UserFilled /></el-icon> 关注群体
          </span>
          <span class="bs-card__pill">需关注 {{ roseFocusTotal }}</span>
        </header>
        <div class="bs-rose-wrap">
          <div ref="roseRef" class="bs-chart bs-chart--rose" />
        </div>
      </section>

      <!-- 预警来源分布（横向渐变色阶） -->
      <section class="bs-card bs-card--alert">
        <header class="bs-card__head">
          <span class="bs-card__title">
            <el-icon><Bell /></el-icon> 预警来源
          </span>
          <span class="bs-card__pill bs-card__pill--danger">高 {{ alertCriticalTotal }}</span>
        </header>
        <div v-if="!alertDist.length" class="bs-nodata">暂无预警</div>
        <div v-else class="bs-alert-list">
          <div v-for="(g, i) in alertDist" :key="g.name" class="bs-alert-row">
            <span class="bs-alert-row__name">{{ g.name }}</span>
            <span class="bs-alert-row__track">
              <span
                class="bs-alert-row__fill"
                :style="{
                  width: pctWidth(g.value),
                  '--tone': tone(i)
                }"
              />
            </span>
            <span class="bs-alert-row__val">
              {{ g.value }}<em v-if="g.critical">·{{ g.critical }}高</em>
            </span>
          </div>
        </div>
      </section>

      <!-- 本月闭环三环（conic 环形进度，不堆数字） -->
      <section class="bs-card bs-card--closure">
        <header class="bs-card__head">
          <span class="bs-card__title">
            <el-icon><Finished /></el-icon> 本月闭环
          </span>
        </header>
        <div class="bs-rings">
          <div
            v-for="r in closure"
            :key="r.key"
            class="bs-ring"
            :style="{ '--pct': r.value, '--ring': ringColor(r.key) }"
          >
            <div class="bs-ring__inner">
              <span class="bs-ring__val">{{ r.value }}<i>%</i></span>
              <span class="bs-ring__label">{{ r.label }}</span>
            </div>
          </div>
        </div>
        <div class="bs-ring-note">
          <span v-for="r in closure" :key="r.key" class="bs-ring-note__item">{{ r.label }} {{ r.text }}</span>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
/**
 * 工作台数据大屏（方案 A：主次不对称）。
 *
 * 数据全部来自 utils/useBigScreen（可单测），本组件只负责画：
 *   · 大卡 = 近半年趋势面积图（echarts，渐变面积 + 发光）
 *   · 玫瑰图 = 关注群体构成（echarts roseType，中心放"需关注"人数）
 *   · 预警来源 = 纯 CSS 渐变色阶条（6 组归并，critical 单独标）
 *   · 本月闭环 = 纯 CSS conic 三环进度（任务/谈话/出勤，图形化不堆数字）
 * echarts 实例生命周期一律走 utils/useEcharts（与 StudentDonut 同一套）。
 */
import { computed, ref, watch } from 'vue'
import { useEcharts } from '../../utils/useEcharts'

const props = defineProps({
  trend: { type: Object, required: true },
  rose: { type: Array, default: () => [] },
  roseFocusTotal: { type: Number, default: 0 },
  alertDist: { type: Array, default: () => [] },
  alertTotal: { type: Number, default: 0 },
  alertCriticalTotal: { type: Number, default: 0 },
  closure: { type: Array, default: () => [] },
  hasAnyData: { type: Boolean, default: false }
})

const trendRef = ref(null)
const roseRef = ref(null)

/** 主色板：蓝 → 青 → 紫，危险类红橙点缀 */
const PALETTE = ['#4F8CFF', '#22D3EE', '#A78BFA']

/** 预警色阶：按组序渐变，越靠前的组越接近危险色 */
const tone = (i) => {
  const n = Math.max(1, props.alertDist.length)
  const t = n === 1 ? 0.15 : (i / (n - 1)) * 0.85 + 0.1
  return `hsl(${Math.round(210 - t * 160)}, 80%, 58%)`
}

/** 预警条宽度：以最大值为满宽，避免单条 100% 的虚胖感 */
const maxAlert = computed(() => Math.max(1, ...props.alertDist.map(g => g.value)))
const pctWidth = (v) => `${Math.round((v / maxAlert.value) * 100)}%`

/** 闭环三环配色：任务=蓝、谈话=青、出勤=绿 */
const ringColor = (key) => ({ task: '#4F8CFF', talk: '#22D3EE', att: '#34D399' }[key] || '#4F8CFF')

/** 趋势面积图 option */
const trendOption = () => {
  const t = props.trend
  return {
    grid: { left: 8, right: 12, top: 26, bottom: 4, containLabel: true },
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(15,23,42,0.92)', borderWidth: 0, textStyle: { color: '#E2E8F0', fontSize: 12 } },
    legend: { show: false },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: t.months,
      axisLine: { lineStyle: { color: 'rgba(148,163,184,0.35)' } },
      axisTick: { show: false },
      axisLabel: { color: '#94A3B8', fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: 'rgba(148,163,184,0.15)' } },
      axisLabel: { color: '#94A3B8', fontSize: 11 }
    },
    series: [
      mkArea('谈心谈话', t.talks, 0),
      mkArea('考勤记录', t.attendance, 1),
      mkArea('完成任务', t.tasks, 2)
    ]
  }
}

/** 渐变面积序列（AreaStyle 渐变 + 光晕） */
function mkArea(name, data, idx) {
  const c = PALETTE[idx % PALETTE.length]
  return {
    name,
    type: 'line',
    smooth: 0.55,
    symbol: 'circle',
    symbolSize: 5,
    data,
    lineStyle: { width: 2.5, color: c, shadowColor: c, shadowBlur: 12 },
    itemStyle: { color: c },
    areaStyle: {
      color: {
        type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
        colorStops: [
          { offset: 0, color: hexA(c, 0.32) },
          { offset: 1, color: hexA(c, 0.02) }
        ]
      }
    },
    emphasis: { focus: 'series' }
  }
}

/** 给 hex 颜色加透明度（#RRGGBB → rgba） */
function hexA(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

/** 玫瑰图 option：roseType radius，中心显示需关注人数 */
const roseOption = () => {
  if (!props.rose.length) return null
  return {
    tooltip: { trigger: 'item', backgroundColor: 'rgba(15,23,42,0.92)', borderWidth: 0, textStyle: { color: '#E2E8F0', fontSize: 12 } },
    series: [{
      type: 'pie',
      roseType: 'radius',
      radius: ['28%', '82%'],
      center: ['50%', '50%'],
      minAngle: 18,
      itemStyle: { borderRadius: 6, borderColor: 'rgba(255,255,255,0.6)', borderWidth: 2 },
      label: { show: false },
      emphasis: { scaleSize: 8, itemStyle: { shadowBlur: 16, shadowColor: 'rgba(79,140,255,0.35)' } },
      data: props.rose.map((r, i) => ({
        name: r.name,
        value: r.value,
        itemStyle: { color: ['#F87171', '#FBBF24', '#4F8CFF'][i] || '#4F8CFF' }
      }))
    }]
  }
}

const { render: renderTrend } = useEcharts(trendRef, trendOption)
const { render: renderRose } = useEcharts(roseRef, roseOption)

// 数据变化（含 deep 分支变化）都重画；渲染交给父组件的 v-if 挂载，无需判空
watch(() => props.trend, renderTrend, { deep: true })
watch(() => props.rose, renderRose, { deep: true })
</script>

<style scoped>
/* ===== 玻璃拟态卡片基底 ===== */
.bs-card {
  position: relative;
  background: linear-gradient(160deg, rgba(255, 255, 255, 0.86), rgba(240, 248, 255, 0.72));
  border: 1px solid rgba(79, 140, 255, 0.18);
  border-radius: 16px;
  box-shadow: 0 10px 30px -12px rgba(37, 99, 235, 0.18);
  backdrop-filter: blur(14px);
  padding: 14px 16px;
  transition: transform 0.25s ease, box-shadow 0.25s ease;
}
.bs-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 16px 36px -12px rgba(37, 99, 235, 0.3);
}
.bs-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.bs-card__title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}
.bs-card__title .el-icon {
  color: #4f8cff;
  font-size: 15px;
}
.bs-card__hint {
  font-size: 11px;
  color: #94a3b8;
}
.bs-card__pill {
  font-size: 11px;
  font-weight: 600;
  color: #2563eb;
  background: rgba(79, 140, 255, 0.12);
  padding: 2px 8px;
  border-radius: 999px;
}
.bs-card__pill--danger {
  color: #dc2626;
  background: rgba(248, 113, 113, 0.14);
}

/* ===== 主次不对称网格 ===== */
.bs-grid {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 12px;
  margin-top: 12px;
}
.bs-side {
  display: grid;
  grid-template-rows: auto auto auto;
  gap: 12px;
  align-content: start;
}

/* ===== 大趋势卡 ===== */
.bs-card--trend {
  min-height: 100%;
  display: flex;
  flex-direction: column;
}
.bs-chart--trend {
  flex: 1;
  min-height: 210px;
  width: 100%;
}
.bs-legend {
  display: flex;
  gap: 16px;
  padding-top: 6px;
}
.bs-legend__item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: #64748b;
}
.bs-legend__item i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--dot);
  box-shadow: 0 0 6px var(--dot);
}

/* ===== 玫瑰卡 ===== */
.bs-rose-wrap {
  position: relative;
  height: 150px;
}
.bs-chart--rose {
  width: 100%;
  height: 100%;
}

/* ===== 预警来源 ===== */
.bs-alert-list {
  display: grid;
  gap: 7px;
  padding-top: 4px;
}
.bs-alert-row {
  display: grid;
  grid-template-columns: 3.2em 1fr auto;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
}
.bs-alert-row__name {
  color: #475569;
  white-space: nowrap;
}
.bs-alert-row__track {
  height: 8px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.16);
  overflow: hidden;
}
.bs-alert-row__fill {
  /* --tone 的真实值由每行的 :style 传入（inline 优先级高于这里的默认值）；
     这里给一个中性蓝默认，一是让令牌守卫能解析到定义，二是兜底不至于失效 */
  --tone: #4f8cff;
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--tone), color-mix(in srgb, var(--tone) 45%, #ffffff));
  box-shadow: 0 0 8px var(--tone);
  transition: width 0.5s ease;
}
.bs-alert-row__val {
  color: #64748b;
  font-variant-numeric: tabular-nums;
}
.bs-alert-row__val em {
  font-style: normal;
  color: #dc2626;
  font-size: 10.5px;
}
.bs-nodata {
  padding: 18px 0;
  text-align: center;
  font-size: 12px;
  color: #94a3b8;
}

/* ===== 本月闭环三环 ===== */
.bs-rings {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  padding: 8px 0 2px;
}
.bs-ring {
  --pct: 0;
  --ring: #4f8cff;
  position: relative;
  width: 74px;
  height: 74px;
  margin: 0 auto;
  border-radius: 50%;
  background: conic-gradient(var(--ring) calc(var(--pct) * 1%), rgba(148, 163, 184, 0.18) 0);
  box-shadow: 0 0 14px color-mix(in srgb, var(--ring) 35%, transparent);
}
.bs-ring__inner {
  position: absolute;
  inset: 7px;
  border-radius: 50%;
  background: #f8fbff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.bs-ring__val {
  font-size: 15px;
  font-weight: 700;
  color: #1e293b;
  font-variant-numeric: tabular-nums;
}
.bs-ring__val i {
  font-style: normal;
  font-size: 10px;
  color: #94a3b8;
  margin-left: 1px;
}
.bs-ring__label {
  font-size: 10px;
  color: #64748b;
}
.bs-ring-note {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  padding-top: 6px;
  font-size: 10.5px;
  color: #94a3b8;
}
.bs-ring-note__item {
  white-space: nowrap;
}

/* ===== 空库空态 ===== */
.bs-empty {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 320px;
  margin-top: 12px;
  border-radius: 16px;
  border: 1px dashed rgba(79, 140, 255, 0.35);
  background: linear-gradient(160deg, rgba(239, 246, 255, 0.7), rgba(240, 253, 250, 0.5));
}
.bs-empty__icon {
  font-size: 44px;
  color: #4f8cff;
  filter: drop-shadow(0 0 10px rgba(79, 140, 255, 0.5));
}
.bs-empty__title {
  font-size: 15px;
  font-weight: 600;
  color: #1e293b;
}
.bs-empty__sub {
  font-size: 12px;
  color: #64748b;
}
.bs-empty__orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(30px);
  opacity: 0.55;
}
.bs-empty__orb--a {
  width: 200px;
  height: 200px;
  left: -60px;
  top: -60px;
  background: rgba(79, 140, 255, 0.35);
}
.bs-empty__orb--b {
  width: 180px;
  height: 180px;
  right: -50px;
  bottom: -50px;
  background: rgba(34, 211, 238, 0.3);
}
</style>
