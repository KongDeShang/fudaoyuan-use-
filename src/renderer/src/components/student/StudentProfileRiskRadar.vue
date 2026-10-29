/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!-- P1：轴的「—」要有图例，否则"为什么这根轴没数"只能靠猜 -->
  <div class="pf-radar__legend">— 表示该维度无记录，不参与综合等级</div>
  <div class="pf-radar">
    <svg
      class="pf-radar__svg"
      :viewBox="radarShape.viewBox"
      :width="radarShape.width"
      :height="radarShape.height"
      role="img"
      :aria-label="`五维风险雷达，综合等级 ${radar.overall.label}`"
    >
      <polygon
        v-for="ring in radarShape.rings"
        :key="`ring${ring.level}`"
        class="pf-radar__ring"
        :points="ring.points"
      />
      <line
        v-for="(spoke, i) in radarShape.spokes"
        :key="`spoke${i}`"
        class="pf-radar__spoke"
        :x1="spoke.x1" :y1="spoke.y1" :x2="spoke.x2" :y2="spoke.y2"
      />
      <polygon class="pf-radar__area" :points="radarShape.shape" />
      <circle
        v-for="axis in radarShape.axes"
        :key="`dot${axis.key}`"
        class="pf-radar__dot"
        :class="{ 'is-unknown': !axis.known }"
        :cx="axis.x" :cy="axis.y" r="3"
      />
      <text
        v-for="axis in radarShape.axes"
        :key="`lab${axis.key}`"
        class="pf-radar__label"
        :class="{ 'is-unknown': !axis.known }"
        :x="axis.lx" :y="axis.ly"
        :text-anchor="axis.anchor"
        :dominant-baseline="axis.baseline"
      >{{ axis.text }}</text>
    </svg>

    <div class="pf-radar__side">
      <div class="pf-overall" :class="`is-${riskTone(radar.overall.score, radar.overall.score != null)}`">
        <div class="pf-overall__label">综合等级</div>
        <div class="pf-overall__value">
          {{ radar.overall.label }}<em v-if="radar.overall.score != null">{{ radar.overall.score }} 级</em>
        </div>
        <div class="pf-overall__reason">{{ radar.overall.reason }}</div>
        <!-- 只在真算出等级时才说"覆盖面不全"。一个什么记录都没有的学生，
             score 是 null、上面已经写着"不下结论"，再补一句"等级只在有依据
             的维度上算"就成了自相矛盾：没有等级可算。 -->
        <div
          v-if="radar.overall.score != null && radar.coverage.known < radar.coverage.total"
          class="pf-overall__coverage"
        >
          仅 {{ radar.coverage.known }}/{{ radar.coverage.total }} 个维度有记录，等级只在有依据的维度上算
        </div>
      </div>
    </div>
  </div>

  <div class="pf-dims">
    <div v-for="d in radar.dimensions" :key="d.key" class="pf-dim" :class="`is-${riskTone(d.score, d.known)}`">
      <span class="pf-dim__label">{{ d.label }}</span>
      <span class="pf-dim__bar"><i :style="{ width: (d.known ? d.score : 1) * 20 + '%' }"></i></span>
      <span class="pf-dim__score">{{ d.known ? d.score : '—' }}</span>
      <span class="pf-dim__reason" :title="d.hint">{{ d.reason }}</span>
    </div>
  </div>
</template>

<script setup>
/**
 * 风险雷达 + 逐维依据（批次 B 拆分，从 StudentProfileDrawer 抽出）。
 *
 * 纯展示：`radar` / `radarShape` 由父组件算好传入，这里只排版 ——
 * 哪一维几分、为什么是这个分，仍在 utils/riskRadar.js 复算（可单测）。
 */
import { riskTone } from '../../utils/riskRadar'

defineProps({
  radar: { type: Object, required: true },
  radarShape: { type: Object, required: true }
})
</script>

<style scoped>
.pf-radar { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; }
.pf-radar__legend {
  margin: -2px 0 8px; font-size: 12px; color: var(--text-3);
}
/* 宽高由打包里的 width/height 属性给（它比 size 大一圈，是为标签留的边），
   CSS 这里不能再钉一个固定值 —— 钉住就会把留出来的那圈边又切掉。 */
.pf-radar__svg { flex-shrink: 0; }
.pf-radar__ring { fill: none; stroke: var(--line-2); stroke-width: 1; }
.pf-radar__spoke { stroke: var(--line-2); stroke-width: 1; }
.pf-radar__area {
  fill: var(--accent-soft, rgba(107,138,255,0.18));
  stroke: var(--accent, #6b8aff);
  stroke-width: 2;
  stroke-linejoin: round;
}
.pf-radar__dot { fill: var(--accent, #6b8aff); }
.pf-radar__dot.is-unknown { fill: var(--text-3); }
.pf-radar__label { font-size: 11px; fill: var(--text-2); }
.pf-radar__label.is-unknown { fill: var(--text-3); }
.pf-radar__side { flex: 1; min-width: 200px; }

.pf-overall {
  padding: 12px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-2);
  border-radius: var(--r-sm, 10px);
  background: var(--card, #fff);
}
.pf-overall.is-ok { border-left-color: var(--success-ink, #0b7a51); }
.pf-overall.is-watch { border-left-color: var(--warn-ink, #8a5d0a); }
.pf-overall.is-risk { border-left-color: var(--danger-ink, #b33431); }
.pf-overall__label { font-size: 12px; color: var(--text-3); }
.pf-overall__value { font-size: 22px; font-weight: 700; color: var(--text-1); }
.pf-overall__value em { font-size: 12px; font-weight: 500; color: var(--text-3); margin-left: 6px; font-style: normal; }
.pf-overall__reason { font-size: 12px; color: var(--text-2); margin-top: 6px; line-height: 1.6; }
.pf-overall__coverage { font-size: 12px; color: var(--warn-ink, #8a5d0a); margin-top: 6px; }

/* 逐维依据：雷达上每一轴为什么是这个分，摊开写在这里，不藏在提示气泡里 */
.pf-dims { display: flex; flex-direction: column; gap: 6px; margin: 12px 0 4px; }
.pf-dim {
  display: grid;
  grid-template-columns: 40px 84px 24px 1fr;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.pf-dim__label { color: var(--text-2); }
.pf-dim__bar { height: 6px; border-radius: 999px; background: var(--card-2, #f0f0f0); overflow: hidden; }
.pf-dim__bar i { display: block; height: 100%; border-radius: 999px; background: var(--text-3); }
.pf-dim.is-ok .pf-dim__bar i { background: var(--success-ink, #0b7a51); }
.pf-dim.is-watch .pf-dim__bar i { background: var(--warn-ink, #8a5d0a); }
.pf-dim.is-risk .pf-dim__bar i { background: var(--danger-ink, #b33431); }
.pf-dim__score { text-align: center; font-weight: 600; color: var(--text-1); }
.pf-dim__reason { color: var(--text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
