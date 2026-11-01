/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="compare-view">
    <div class="page-header">
      <h2 class="page-title">学生对比</h2>
      <div class="header-actions">
        <el-button @click="$router.push('/students')">
          <el-icon><Back /></el-icon> 返回档案
        </el-button>
      </div>
    </div>

    <!-- 被选学生（可移除） -->
    <div v-if="rows.length" class="cv-picks">
      <el-tag
        v-for="(r, i) in rows"
        :key="r.id || i"
        closable
        @close="removePick(i)"
      >
        {{ r.name }}<span class="cv-pick__meta">{{ r.className }}</span>
      </el-tag>
      <span class="cv-pick__hint">共 {{ rows.length }} 人 · 排名均为全班/全专业真实名次</span>
    </div>

    <!-- 对比表格 -->
    <el-card v-if="rows.length" class="cv-card" shadow="never">
      <template #header>
        <div class="card-header">
          <span><el-icon><DataAnalysis /></el-icon> 指标对比（累计口径：全部学期）</span>
          <span class="cv-legend">
            最优值
            <span class="cv-legend__dot"></span>
          </span>
        </div>
      </template>
      <div class="cv-table-wrap">
        <table class="cv-table">
          <thead>
            <tr>
              <th class="cv-th--sticky">学生</th>
              <th v-for="c in visibleCols" :key="c.key">{{ c.label }}</th>
              <th class="cv-th--sticky">预警 / 心理</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(r, i) in rows" :key="r.id || i">
              <td class="cv-cell--name cv-th--sticky">
                <span class="cv-name">{{ r.name }}</span>
                <span class="cv-meta">{{ r.className }} · {{ r.gender || '-' }}</span>
              </td>
              <td
                v-for="c in visibleCols"
                :key="c.key"
                class="cv-cell"
                :class="{ 'cv-cell--best': isBest(r, c) }"
              >
                {{ cellText(r, c) }}
              </td>
              <td class="cv-th--sticky cv-cell--flags">
                <el-tag v-if="r.warnLevel" type="danger" size="small">{{ r.warnLevel }}</el-tag>
                <el-tag v-if="r.crisis" type="danger" effect="dark" size="small">心理危机</el-tag>
                <el-tag v-else-if="r.watch" type="warning" size="small">心理关注</el-tag>
                <el-tag v-if="r.focusFlag" type="warning" effect="plain" size="small">重点关注</el-tag>
                <span v-if="!r.warnLevel && !r.crisis && !r.watch && !r.focusFlag" class="cv-meta">无</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </el-card>

    <!-- 雷达对比 -->
    <el-card v-if="rows.length > 1" class="cv-card" shadow="never">
      <template #header>
        <span class="card-header-inline"><el-icon><TrendCharts /></el-icon> 综合画像（归一化对比）</span>
      </template>
      <div class="cv-radar">
        <svg :viewBox="`0 0 ${R * 2 + 60} ${R * 2 + 60}`" role="img" aria-label="学生综合画像雷达图">
          <g :transform="`translate(${R + 30}, ${R + 30})`">
            <!-- 网格 -->
            <template v-for="ring in 4" :key="ring">
              <polygon
                :points="ringPoints(ring / 4)"
                fill="none"
                stroke="var(--line)"
                stroke-width="1"
              />
            </template>
            <!-- 轴线 -->
            <line
              v-for="(d, i) in radarDims"
              :key="d.key"
              :x1="0"
              :y1="0"
              :x2="Math.cos(angleOf(i)) * R"
              :y2="Math.sin(angleOf(i)) * R"
              stroke="var(--line)"
              stroke-width="1"
            />
            <!-- 维度标签 -->
            <text
              v-for="(d, i) in radarDims"
              :key="'t' + d.key"
              :x="Math.cos(angleOf(i)) * (R + 14)"
              :y="Math.sin(angleOf(i)) * (R + 14)"
              text-anchor="middle"
              dominant-baseline="middle"
              class="cv-radar__label"
            >{{ d.label }}</text>
            <!-- 每位学生一个多边形 -->
            <polygon
              v-for="(r, ri) in rows"
              :key="'p' + (r.id || ri)"
              :points="polygonPoints(ri)"
              :fill="colorOf(ri)"
              fill-opacity="0.18"
              :stroke="colorOf(ri)"
              stroke-width="2"
            />
          </g>
        </svg>
        <div class="cv-radar__legend">
          <span
            v-for="(r, ri) in rows"
            :key="'l' + (r.id || ri)"
            class="cv-radar__item"
          >
            <i :style="{ background: colorOf(ri) }"></i>{{ r.name }}
          </span>
        </div>
      </div>
    </el-card>

    <EmptyState v-else-if="!loading" title="还没有选择学生" desc="从「学生档案」勾选 2 名以上学生后进入对比" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { buildCompareRows, COMPARE_COLUMNS } from '../utils/compareScore'
import EmptyState from '../components/feedback/EmptyState.vue'

defineOptions({ name: 'CompareView' })

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const loading = ref(false)

/** 雷达维度：学业加权 / GPA / 综测 / 荣誉 / 考勤（低好 → 取反） */
const radarDims = [
  { key: 'weightedAvg', label: '学业分' },
  { key: 'gpa', label: 'GPA' },
  { key: 'zongceAvg', label: '综测' },
  { key: 'honorCount', label: '荣誉' },
  { key: 'absentCount', label: '考勤', invert: true }
]

const R = 120
const angleOf = i => (Math.PI * 2 * i) / radarDims.length - Math.PI / 2

const selectedIds = computed(() => {
  const q = route.query.ids
  return q ? String(q).split(',').filter(Boolean) : []
})

const rows = computed(() => {
  const ids = selectedIds.value
  if (!ids.length) return []
  const picked = store.students.filter(s => ids.includes(s.id) || ids.includes(s.name))
  return buildCompareRows({
    students: picked,
    scores: store.scores,
    zongce: store.zongce,
    attendance: store.attendance,
    talks: store.talks,
    honor: store.honor.filter(r => r && r.subjectType !== 'class'),
    warnhelp: store.warnhelp,
    focus: store.focus,
    psych: store.psych,
    timetable: store.timetable,
    settings: store.settings,
    classOf: (name) => store.classOf(name)
  })
})

const visibleCols = computed(() => COMPARE_COLUMNS.filter(c => c.key !== 'absentCount' || true))

function cellText(r, c) {
  if (c.fmt) return c.fmt(r[c.key])
  return r[c.key] == null || r[c.key] === '' ? '-' : String(r[c.key])
}

function isBest(r, c) {
  if (!c.better) return false
  const vals = rows.value.map(x => x[c.key]).filter(v => v != null && v !== '')
  if (!vals.length) return false
  const cur = r[c.key]
  if (cur == null || cur === '') return false
  const best = c.better === 'high' ? Math.max(...vals) : Math.min(...vals)
  // 数值精度：加权分/GPA 保留三位比较
  return Math.abs(Number(cur) - best) < 1e-6
}

function removePick(i) {
  const ids = [...selectedIds.value]
  ids.splice(i, 1)
  router.replace({ query: ids.length ? { ids: ids.join(',') } : {} })
}

/* ---- 雷达 ---- */
function normOf(r, d) {
  const vals = rows.value.map(x => x[d.key]).filter(v => v != null && Number.isFinite(v))
  if (!vals.length) return 0
  const max = Math.max(...vals)
  if (!max) return 0
  let v = Number(r[d.key]) / max
  if (d.invert) v = 1 - v
  return Math.max(0.08, Math.min(1, v))
}
const ringPoints = f => {
  return radarDims.map((d, i) => {
    const a = angleOf(i)
    return `${Math.cos(a) * R * f},${Math.sin(a) * R * f}`
  }).join(' ')
}
const polygonPoints = ri => {
  const r = rows.value[ri]
  return radarDims.map((d, i) => {
    const a = angleOf(i)
    const v = normOf(r, d) * R
    return `${Math.cos(a) * v},${Math.sin(a) * v}`
  }).join(' ')
}
/**
 * 图表调色板（v2.5.6）：颜色本身在 tokens.css 的 --chart-1..6，深浅两态各一套。
 * ECharts / SVG 要的是**具体颜色**，不能把 `var(...)` 直接塞进去，所以这里读
 * 计算后的样式；读不到（node 单测 / 无 DOM）就退回同一组兜底值。
 */
const CHART_FALLBACK = ['#5B8FF9', '#F6903D', '#5AD8A6', '#9270CA', '#F08BB4', '#5D7092']
function colorOf(ri) {
  const i = ((ri % CHART_FALLBACK.length) + CHART_FALLBACK.length) % CHART_FALLBACK.length
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.documentElement) {
    return CHART_FALLBACK[i]
  }
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--chart-${i + 1}`).trim()
  return v || CHART_FALLBACK[i]
}
</script>

<style scoped>
.compare-view { max-width: var(--content-max-wide); margin: 0 auto; display: flex; flex-direction: column; gap: var(--sp-4); }
.page-header { display: flex; align-items: center; justify-content: space-between; }
.header-actions { display: flex; gap: var(--sp-2); }

.cv-picks { display: flex; align-items: center; gap: var(--sp-2); flex-wrap: wrap; }
.cv-pick__meta { margin-left: 4px; font-size: 12px; opacity: 0.7; }
.cv-pick__hint { font-size: var(--fs-xs); color: var(--text-3); margin-left: var(--sp-2); }

.cv-card :deep(.el-card__header) { padding: var(--sp-3) var(--sp-4); }
.card-header { display: flex; align-items: center; justify-content: space-between; }
.card-header-inline { display: inline-flex; align-items: center; gap: var(--sp-2); font-weight: var(--weight-md); }
.cv-legend { display: inline-flex; align-items: center; gap: 6px; font-size: var(--fs-xs); color: var(--text-3); }
.cv-legend__dot { width: 10px; height: 10px; border-radius: 3px; background: var(--chart-best-bg); border: 1.5px solid var(--chart-best-line); }

.cv-table-wrap { overflow-x: auto; }
.cv-table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
.cv-table th, .cv-table td { padding: var(--sp-2) var(--sp-3); text-align: left; white-space: nowrap; }
.cv-table thead th { background: var(--card-2); color: var(--text-2); font-weight: var(--weight-md); border-bottom: 1px solid var(--line); }
.cv-table tbody td { border-bottom: 1px solid var(--line); }
.cv-table tbody tr:hover td { background: var(--card-2); }
.cv-th--sticky { position: sticky; left: 0; background: var(--card); z-index: 1; }
.cv-cell--name { min-width: 140px; }
.cv-name { font-weight: var(--weight-md); color: var(--text-1); }
.cv-meta { margin-left: 4px; font-size: 12px; color: var(--text-3); }
.cv-cell--best { background: var(--chart-best-bg); box-shadow: inset 3px 0 0 var(--chart-best-line); }
.cv-cell--flags { display: flex; gap: 4px; flex-wrap: wrap; }

.cv-radar { display: flex; align-items: center; gap: var(--sp-4); flex-wrap: wrap; padding: var(--sp-2) 0; }
.cv-radar svg { width: min(420px, 100%); height: auto; }
.cv-radar__label { font-size: 11px; fill: var(--text-2); }
.cv-radar__legend { display: flex; flex-direction: column; gap: var(--sp-2); }
.cv-radar__item { display: inline-flex; align-items: center; gap: 6px; font-size: var(--fs-sm); color: var(--text-1); }
.cv-radar__item i { width: 12px; height: 12px; border-radius: 3px; }
</style>
