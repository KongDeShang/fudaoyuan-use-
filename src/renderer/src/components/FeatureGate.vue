/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!-- 有权限：原样渲染 -->
  <slot v-if="ok" />

  <!-- 降级：调用方给一份"低档能用的那个版本"（HTML 报告 → 只有正文） -->
  <slot v-else-if="mode === 'degrade'" name="fallback" />

  <!--
    禁用：画出来、但不给用，右上角挂一个升级角标。
    为什么不禁用整个盒子（`:disabled`）而是盖一层：这一块里通常不是一个按钮，
    而是七八个控件，"逐个 disable"要么漏、要么写成一堆 prop 传递；
    盖一层透明的按钮既挡得住所有点击，又能把"点它就解释"这件事做在一处。
  -->
  <div v-else-if="mode === 'disabled'" class="gate gate--disabled">
    <div class="gate__body" aria-hidden="true"><slot /></div>
    <button
      type="button"
      class="gate__cover"
      :aria-label="coverLabel"
      @click="upgrade()"
    >
      <span class="gate__badge">{{ badgeText }}</span>
    </button>
  </div>

  <!-- hide（默认）：什么都不渲染。这是有意的 —— 灰着的方块比没有更让人费解 -->
</template>

<script setup>
/**
 * 门控组件（批次 0 · P-03）：整块功能的隐藏 / 降级 / 禁用+升级提示。
 *
 * 只做三件事：问一次 tierStore、按模式画、点角标时弹升级引导。
 * **不在这里写任何"哪些功能靠哪档"的判断** —— 那在 features/featureFlags.js，
 * 这里只按判定结果画（见该文件头部：一件事只在一处定义）。
 *
 *   <FeatureGate flag="ai.htmlReport" mode="degrade">
 *     <template #default>…完整报告出口…</template>
 *     <template #fallback>…只有正文…</template>
 *   </FeatureGate>
 */
import { computed } from 'vue'
import { useFeature } from '../features/useFeature'

const props = defineProps({
  /** 开关表的 key，如 'ai.htmlReport' */
  flag: { type: String, required: true },
  /** hide | degrade | disabled —— 与开关表里的 fallback 同名，界面上说的就是它 */
  mode: {
    type: String,
    default: 'hide',
    validator: v => ['hide', 'degrade', 'disabled'].includes(v)
  },
  /** 角标文案，缺省用「升级到X版」 */
  badge: { type: String, default: '' }
})

const { ok, requiredTierName, flag, upgrade } = useFeature(props.flag)

const badgeText = computed(() => {
  if (props.badge) return props.badge
  const n = requiredTierName.value
  return n ? `升级到${n}` : '升级可用'
})

const coverLabel = computed(() => {
  const name = (flag.value && flag.value.name) || '这个功能'
  return `${name}需要${requiredTierName.value || '更高档位'}，点击了解`
})
</script>

<style scoped>
.gate {
  position: relative;
}

/* 降一档的观感：能看清是什么，但一眼知道现在用不了 */
.gate__body {
  opacity: 0.5;
  filter: grayscale(0.35);
  pointer-events: none;
  user-select: none;
}

.gate__cover {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding: 8px;
  border: none;
  border-radius: var(--r-sm);
  background: transparent;
  cursor: pointer;
}

.gate__cover:focus-visible {
  outline: 2px solid var(--m05, #9bbbf4);
  outline-offset: -2px;
}

.gate__badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: #2f54eb;
  background: linear-gradient(135deg, rgba(79, 116, 200, 0.12), rgba(155, 187, 244, 0.22));
  border: 1px solid rgba(79, 116, 200, 0.28);
  box-shadow: 0 1px 3px rgba(16, 24, 40, 0.06);
  transition: transform 0.15s var(--ease, ease);
}

.gate__cover:hover .gate__badge {
  transform: translateY(-1px);
}

@media print {
  .gate__cover { display: none; }
  .gate__body { opacity: 1; filter: none; }
}
</style>
