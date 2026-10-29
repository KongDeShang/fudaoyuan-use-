/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!-- P3-1 · T3.2：预警强度 + 规则命中（组合横幅置顶）。 -->
  <div v-if="alertRankEntry && alertRankEntry.score > 0" class="pf-strength">
    <span class="pf-strength__label">预警强度</span>
    <span class="pf-strength__value">{{ alertRankEntry.score }} / 100</span>
    <span v-if="alertRankEntry.rank" class="pf-strength__rank">全班第 {{ alertRankEntry.rank }}</span>
  </div>

  <div v-if="comboAlerts.length || ruleHitAlerts.length" class="pf-rule-hits">
    <div class="pf-rule-hits__head">
      <span class="pf-rule-hits__label">规则命中</span>
      <span class="pf-rule-hits__hint">命中的预警规则与依据</span>
    </div>
    <div v-for="c in comboAlerts" :key="c.id" class="pf-combo">
      <div class="pf-combo__head">
        <strong class="pf-combo__name">{{ c.ruleName }}</strong>
        <span class="pf-combo__members">{{ comboMemberNames(c).join(' · ') }}</span>
      </div>
      <div class="pf-combo__msg">{{ c.message }}</div>
    </div>
    <details v-for="hit in ruleHitAlerts" :key="hit.id" class="pf-rule-hit">
      <summary class="pf-rule-hit__summary">
        <span class="pf-rule-hit__name">{{ hit.ruleName }}</span>
        <span class="pf-rule-hit__msg">{{ hit.message }}</span>
      </summary>
      <ul v-if="hit.why && hit.why.length" class="pf-rule-hit__why">
        <li v-for="(w, i) in hit.why" :key="i">{{ w }}</li>
      </ul>
    </details>
  </div>
</template>

<script setup>
/**
 * 预警强度 + 规则命中（批次 B 拆分，从 StudentProfileDrawer 抽出）。
 *
 * 纯展示：`alertRankEntry` / `comboAlerts` / `ruleHitAlerts` 由父级算好传入，
 * 组合横幅里成员规则 ID → 名称的解析是纯展示逻辑，放这里自包含。
 */
import { DEFAULT_RULES } from '../../ai-core/alertRules'

defineProps({
  alertRankEntry: { type: Object, default: null },
  comboAlerts: { type: Array, default: () => [] },
  ruleHitAlerts: { type: Array, default: () => [] }
})

const ruleNameById = new Map(DEFAULT_RULES.map((/** @type {any} */ r) => [r.id, r.name]))
function comboMemberNames(/** @type {any} */ combo) {
  return (combo.members || []).map((/** @type {string} */ rid) => ruleNameById.get(rid) || rid)
}
</script>

<style scoped>
/* P3-1 · T3.2：预警强度与规则命中（组合横幅置顶） */
.pf-strength {
  display: flex; align-items: baseline; gap: 8px;
  padding: 10px 12px; margin-top: 12px;
  border: 1px solid var(--line); border-left: 3px solid var(--danger-ink, #b33431);
  border-radius: var(--r-sm, 10px); background: var(--card, #fff);
}
.pf-strength__label { font-size: 12px; color: var(--text-3); }
.pf-strength__value { font-size: 17px; font-weight: 700; color: var(--danger-ink, #b33431); }
.pf-strength__rank { font-size: 12px; color: var(--text-2); }

.pf-rule-hits { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }
.pf-rule-hits__head { display: flex; align-items: baseline; gap: 8px; }
.pf-rule-hits__label { font-size: 13px; font-weight: 600; color: var(--text-1); }
.pf-rule-hits__hint { font-size: 11.5px; color: var(--text-mute); }

.pf-combo {
  padding: 10px 12px;
  border: 1px solid var(--danger-ink, #b33431);
  border-radius: var(--r-sm, 10px);
  background: var(--danger-soft, rgba(179, 52, 49, 0.08));
}
.pf-combo__head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.pf-combo__name { font-size: 13px; color: var(--danger-ink, #b33431); }
.pf-combo__members { font-size: 11.5px; color: var(--text-2); }
.pf-combo__msg { font-size: 12px; color: var(--text-2); margin-top: 4px; line-height: 1.5; }

.pf-rule-hit {
  border: 1px solid var(--line); border-radius: var(--r-sm, 10px);
  background: var(--card, #fff); overflow: hidden;
}
.pf-rule-hit__summary {
  display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap;
  padding: 9px 12px; cursor: pointer; list-style: none; user-select: none;
}
.pf-rule-hit__summary::-webkit-details-marker { display: none; }
.pf-rule-hit__name { font-size: 12.5px; font-weight: 600; color: var(--text-1); }
.pf-rule-hit__msg { font-size: 12px; color: var(--text-2); }
.pf-rule-hit__why { margin: 0; padding: 0 12px 10px 24px; font-size: 12px; color: var(--text-3); }
.pf-rule-hit__why li { margin: 2px 0; }
</style>
