/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <section v-if="show" class="setup-progress" aria-label="继续搭建工作台">
    <button
      v-if="collapsed"
      type="button"
      class="setup-progress__collapsed"
      @click="collapsed = false"
    >
      <el-icon><ArrowRight /></el-icon>
      继续搭建（{{ doneCount }}/{{ steps.length }}）· 展开
    </button>

    <template v-else>
      <header class="setup-progress__head">
        <div class="setup-progress__text">
          <p class="setup-progress__eyebrow">继续搭建</p>
          <h2 class="setup-progress__title">{{ title }}</h2>
          <p class="setup-progress__meta">
            已完成 {{ doneCount }} / {{ steps.length }}
            <template v-if="nextStep"> · 下一步：{{ nextStep.label }}</template>
          </p>
        </div>
        <button type="button" class="setup-progress__collapse" @click="collapsed = true">暂时收起</button>
      </header>

      <div
        class="setup-progress__bar"
        role="progressbar"
        :aria-valuenow="doneCount"
        :aria-valuemin="0"
        :aria-valuemax="steps.length"
        :aria-label="`搭建进度 ${doneCount} / ${steps.length}`"
      >
        <i :style="{ width: pct + '%' }" />
      </div>

      <ul class="setup-progress__steps">
        <li v-for="step in steps" :key="step.key" :class="{ 'is-done': step.done }">
          <el-icon class="setup-progress__icon">
            <CircleCheck v-if="step.done" />
            <ArrowRight v-else />
          </el-icon>
          <span class="setup-progress__label">{{ step.label }}</span>
          <button
            v-if="!step.done"
            type="button"
            class="setup-progress__go"
            @click="$emit('go', step.to)"
          >
            {{ step.cta || '去完成' }}
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup>
/**
 * 首页「继续搭建」进度卡。
 *
 * 数据由 utils/homeSetup.js 从真实集合推导，不落库、不新增字段；
 * 全部完成时自动消失，收起只作用于当前会话。
 */
import { computed, ref } from 'vue'

const props = defineProps({
  steps: { type: Array, default: () => [] },
  title: { type: String, default: '把工作台继续搭完' }
})

defineEmits(['go'])

const collapsed = ref(false)
const show = computed(() => props.steps.some(step => !step.done))
const doneCount = computed(() => props.steps.filter(step => step.done).length)
const nextStep = computed(() => props.steps.find(step => !step.done) || null)
const pct = computed(() => (props.steps.length ? Math.round((doneCount.value / props.steps.length) * 100) : 0))
</script>

<style scoped>
.setup-progress {
  margin: 0 0 18px;
  padding: 18px 20px;
  border: 1px solid var(--accent-line);
  border-radius: var(--r-lg);
  background: linear-gradient(120deg, var(--accent-soft), transparent 60%), var(--card);
}

.setup-progress__collapsed {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--text-2);
  font: inherit;
  cursor: pointer;
}

.setup-progress__collapsed:hover {
  color: var(--accent);
}

.setup-progress__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.setup-progress__eyebrow {
  margin: 0 0 4px;
  font-size: var(--fs-xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--accent);
}

.setup-progress__title {
  margin: 0;
  font-size: var(--fs-h3);
  font-weight: 700;
  color: var(--text-1);
}

.setup-progress__meta {
  margin: 6px 0 0;
  font-size: var(--fs-sm);
  color: var(--text-2);
}

.setup-progress__collapse {
  flex: none;
  border: 0;
  background: transparent;
  color: var(--text-3);
  font-size: var(--fs-sm);
  cursor: pointer;
}

.setup-progress__collapse:hover {
  color: var(--accent);
}

.setup-progress__bar {
  height: 6px;
  margin: 14px 0 12px;
  border-radius: 999px;
  background: var(--line-2);
  overflow: hidden;
}

.setup-progress__bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 0.3s ease;
}

.setup-progress__steps {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 18px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.setup-progress__steps li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 6px 0;
  font-size: var(--fs-sm);
  color: var(--text-2);
}

.setup-progress__steps li.is-done {
  color: var(--text-3);
}

.setup-progress__icon {
  flex: none;
  color: var(--text-3);
}

.setup-progress__steps li.is-done .setup-progress__icon {
  color: var(--ok, #10b981);
}

.setup-progress__label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.setup-progress__steps li.is-done .setup-progress__label {
  text-decoration: line-through;
}

.setup-progress__go {
  flex: none;
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--accent);
  font-size: var(--fs-xs);
  font-weight: 700;
  cursor: pointer;
}

.setup-progress__go:hover {
  text-decoration: underline;
}

@media (max-width: 900px) {
  .setup-progress__steps {
    grid-template-columns: 1fr;
  }
}
</style>
