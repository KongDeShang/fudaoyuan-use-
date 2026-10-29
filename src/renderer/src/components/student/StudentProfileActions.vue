/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div v-if="ruleActions.length" class="pf-rule-actions">
    <div class="pf-rule-actions__head">
      <span class="pf-rule-actions__title">来自预警</span>
      <span class="pf-rule-actions__sub">点击生成确认卡，确认后才写入</span>
    </div>
    <button
      v-for="action in ruleActions"
      :key="action.alertId + action.key"
      type="button"
      class="pf-next__item is-risk"
      @click="emit('run-rule-action', action)"
    >
      <span class="pf-next__label">{{ action.label }}</span>
      <span class="pf-next__hint">{{ action.ruleName }}</span>
      <span class="pf-next__go" aria-hidden="true">→</span>
    </button>
  </div>

  <div class="pf-next">
    <div class="pf-next__head">
      <span class="pf-next__title">下一步</span>
      <span class="pf-next__sub">按风险与资料缺口排序</span>
    </div>
    <button
      v-for="action in nextActions"
      :key="action.key"
      type="button"
      class="pf-next__item"
      :class="`is-${action.tone}`"
      @click="emit('jump-section', action.section)"
    >
      <span class="pf-next__label">{{ action.label }}</span>
      <span v-if="action.hint" class="pf-next__hint">{{ action.hint }}</span>
      <span class="pf-next__go" aria-hidden="true">→</span>
    </button>
    <div v-if="!nextActions.length" class="pf-next__empty">
      暂无待处理，资料和近期记录都比较完整。
    </div>
  </div>
</template>

<script setup>
/**
 * 行动段（批次 B 拆分，从 StudentProfileDrawer 抽出）。
 *
 * 纯展示：预警动作与「下一步」由父级算好传入，点击通过 emit 交回父级处理
 * （生成确认卡 / 跳转对应分区）。
 */
defineProps({
  ruleActions: { type: Array, default: () => [] },
  nextActions: { type: Array, default: () => [] }
})
const emit = defineEmits(['run-rule-action', 'jump-section'])
</script>

<style scoped>
.pf-next {
  margin: 14px 0 4px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-md, 12px);
  background: var(--card);
}
.pf-next__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}
.pf-next__title { font-size: 13px; font-weight: 600; color: var(--text-1); }
.pf-next__sub { font-size: 11.5px; color: var(--text-mute); }
.pf-next__item {
  display: flex;
  align-items: baseline;
  gap: 9px;
  width: 100%;
  padding: 8px 4px;
  border: 0;
  border-top: 1px solid var(--line-2);
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.pf-next__item:hover .pf-next__label { color: var(--accent); }
.pf-next__item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  border-radius: 6px;
}
.pf-next__label { font-size: 13px; color: var(--text-1); }
.pf-next__hint { flex: 1; font-size: 11.5px; color: var(--text-mute); }
.pf-next__go { color: var(--text-mute); }
.pf-next__item.is-danger .pf-next__label { color: var(--danger-ink); }
.pf-next__item.is-warn .pf-next__label { color: var(--warn-ink); }
.pf-next__empty { padding: 8px 2px 4px; font-size: 12px; color: var(--text-mute); }
.pf-rule-actions { margin-bottom: 14px; }
.pf-rule-actions__head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 4px; }
.pf-rule-actions__title { font-size: 13px; font-weight: 600; color: var(--text-1); }
.pf-rule-actions__sub { font-size: 11.5px; color: var(--text-mute); }
</style>
