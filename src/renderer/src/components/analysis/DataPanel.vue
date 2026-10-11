/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="data-panel">
    <button class="data-panel__toggle" type="button" @click="open = !open">
      <span class="data-panel__arrow" :class="{ 'is-open': open }" aria-hidden="true">▸</span>
      <span class="data-panel__title">{{ title }}</span>
      <el-tag v-if="!open && brief" size="small" effect="plain" type="info" class="data-panel__brief">{{ brief }}</el-tag>
    </button>

    <div v-show="open" class="data-panel__body">
      <!-- KPI 概览 -->
      <div v-if="kpis.length" class="dp-kpis">
        <div v-for="k in kpis" :key="k.label" class="dp-kpi">
          <div class="dp-kpi__label">{{ k.label }}</div>
          <div class="dp-kpi__value" :style="k.color ? { color: k.color } : {}">{{ k.value }}</div>
          <div v-if="k.hint" class="dp-kpi__hint">{{ k.hint }}</div>
        </div>
      </div>

      <!-- 对比条形（纯 CSS，零依赖） -->
      <div v-if="bars.length" class="dp-bars">
        <div v-for="b in bars" :key="b.label" class="dp-bar-row">
          <span class="dp-bar-row__name" :title="b.label">{{ b.label }}</span>
          <div class="dp-bar-row__track">
            <div
              class="dp-bar-row__fill"
              :style="{ width: pct(b.value) + '%', background: b.color || 'var(--el-color-primary)' }"
            />
          </div>
          <span class="dp-bar-row__value">{{ b.valueText }}</span>
        </div>
        <div v-if="barLegend" class="dp-bar-legend">{{ barLegend }}</div>
      </div>

      <div v-if="!kpis.length && !bars.length" class="dp-empty">暂无数据</div>
    </div>
  </div>
</template>

<script setup>
/**
 * 可折叠数据分析面板（P9）
 *
 * 给成绩 / 考勤 / 心理 / 谈话等业务页顶部加「不看 AI 也能看的数字」：
 *   · KPI 卡：若干个「标签 + 大数字」（及格率、加权平均分、人次等）
 *   · 对比条：按班级/类型分组的横向条形（纯 CSS 宽度，无外部依赖）
 * 默认折叠成一行标题 + 摘要 tag，点开才展开 —— 不占业务区首屏。
 */
import { ref, computed } from 'vue'

const props = defineProps({
  title: { type: String, default: '数据分析' },
  brief: { type: String, default: '' },
  kpis: { type: Array, default: () => [] },       // [{ label, value, hint, color }]
  bars: { type: Array, default: () => [] },        // [{ label, value, valueText, color }]
  barLegend: { type: String, default: '' }
})

const open = ref(false)

const maxValue = computed(() => {
  let m = 0
  for (const b of props.bars) {
    const v = Number(b.value) || 0
    if (v > m) m = v
  }
  return m || 1
})

function pct (v) {
  return Math.max(0, Math.min(100, ((Number(v) || 0) / maxValue.value) * 100))
}
</script>

<style scoped>
.data-panel {
  border: 1px solid var(--line-2, #ececec);
  border-radius: 12px;
  background: var(--card);
  margin-bottom: 14px;
}

.data-panel__toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 14px;
  border: none;
  background: none;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.data-panel__arrow {
  display: inline-block;
  transition: transform .2s;
  font-size: 12px;
  color: var(--text-3, #8a8a8a);
}
.data-panel__arrow.is-open {
  transform: rotate(90deg);
}

.data-panel__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1, #1a1a1a);
}

.data-panel__brief {
  margin-left: 6px;
}

.data-panel__body {
  padding: 4px 14px 14px;
  border-top: 1px dashed var(--line-2, #ececec);
}

.dp-kpis {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding-top: 12px;
}

.dp-kpi {
  flex: 1 1 130px;
  min-width: 110px;
  padding: 12px 14px;
  border-radius: 10px;
  background: linear-gradient(135deg, rgba(155, 187, 244, .12), rgba(155, 187, 244, .22));
}

.dp-kpi__label {
  font-size: 12px;
  color: var(--text-2, #555);
}

.dp-kpi__value {
  font-size: 22px;
  font-weight: 700;
  color: var(--text-1, #1a1a1a);
  margin-top: 4px;
  line-height: 1.2;
}

.dp-kpi__hint {
  font-size: 11px;
  color: var(--text-3, #8a8a8a);
  margin-top: 4px;
}

.dp-bars {
  padding-top: 14px;
}

.dp-bar-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.dp-bar-row__name {
  flex: 0 0 88px;
  font-size: 12px;
  color: var(--text-2, #555);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dp-bar-row__track {
  flex: 1;
  height: 14px;
  border-radius: 7px;
  background: var(--card-2);
  overflow: hidden;
}

.dp-bar-row__fill {
  height: 100%;
  border-radius: 7px;
  transition: width .3s ease;
}

.dp-bar-row__value {
  flex: 0 0 auto;
  min-width: 52px;
  text-align: right;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-1, #1a1a1a);
}

.dp-bar-legend {
  padding-top: 4px;
  font-size: 11px;
  color: var(--text-3, #8a8a8a);
}

.dp-empty {
  padding: 24px 0 8px;
  text-align: center;
  font-size: 13px;
  color: var(--text-3, #8a8a8a);
}
</style>
