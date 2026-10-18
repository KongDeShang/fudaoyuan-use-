/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div
    class="class-card"
    :class="{ 'class-card--empty': count === 0 }"
    role="button"
    :aria-label="ariaLabel"
    v-activate
    @click="$emit('click')"
  >
    <span class="class-card__bar" :style="{ background: accent }" aria-hidden="true"></span>

    <div class="class-card__head">
      <span class="class-card__dot" :style="{ background: accent }" aria-hidden="true"></span>
      <span class="class-card__name">{{ name }}</span>
      <span v-if="badge" class="class-card__badge" :class="'is-' + badgeTone">{{ badge }}</span>
    </div>

    <div class="class-card__body">
      <div class="class-card__num-wrap">
        <span class="class-card__num">{{ count }}</span>
        <span class="class-card__unit">{{ countLabel }}</span>
      </div>
      <span
        v-if="ringVisible"
        class="class-card__ring"
        :style="ringStyle"
        role="img"
        :aria-label="`男女比：男 ${male}，女 ${female}`"
      ></span>
    </div>

    <!-- 男女 / 重点关注：由组件统一算，不给每个页面自己拼的机会。 -->
    <div v-if="chips.length" class="class-card__chips">
      <span
        v-for="c in chips"
        :key="c.text"
        class="class-card__chip"
        :class="c.tone ? 'is-' + c.tone : ''"
      >{{ c.text }}</span>
    </div>

    <div v-if="clue || okText" class="class-card__clue" :class="{ 'is-ok': !clue }">
      {{ clue || okText }}
    </div>

    <div v-if="headTeacher || registered === false" class="class-card__foot">
      <span v-if="headTeacher" class="class-card__teacher">班主任 {{ headTeacher }}</span>
      <span v-if="registered === false" class="class-card__tag">未登记</span>
    </div>
  </div>
</template>

<script setup>
/**
 * 班级卡片 —— 全站唯一的一张。
 *
 * 纯展示组件，不认识 store：人数 / 男女 / 关注由调用方从 `utils/classList.js`
 * 的 `classStats()` 取好传进来。每个班按班名稳定取一个低调"身份色"
 * （顶部色条 + 班名色点），并用一个 40px 圆环展示男女比 —— 这是卡片唯一的
 * "形状"，不引图表库。hover 只改边框，不上浮（与全站动效降噪一致）。
 */
import { computed } from 'vue'

/** 班级身份色：低饱和、深浅主题下都看得清的一小组色，按班名哈希稳定取一个 */
const CLASS_PALETTE = ['#5B8DEF', '#8A63D2', '#2FA48C', '#D9822B', '#C75B7A', '#3B82A0']

const props = defineProps({
  name: { type: String, required: true },
  count: { type: Number, default: 0 },
  countLabel: { type: String, default: '人' },
  male: { type: Number, default: 0 },
  female: { type: Number, default: 0 },
  focus: { type: Number, default: 0 },
  extraChips: { type: Array, default: () => [] },
  badge: { type: String, default: '' },
  badgeTone: { type: String, default: 'danger' },
  clue: { type: String, default: '' },
  okText: { type: String, default: '' },
  headTeacher: { type: String, default: '' },
  registered: { type: Boolean, default: null }
})

defineEmits(['click'])

/** 班名 → 0..N 的稳定哈希，换页、刷新、排序都不会变 */
const accent = computed(() => {
  let h = 0
  for (const ch of String(props.name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0
  return CLASS_PALETTE[h % CLASS_PALETTE.length]
})

const chips = computed(() => {
  const out = []
  if (props.male) out.push({ text: `男 ${props.male}` })
  if (props.female) out.push({ text: `女 ${props.female}` })
  if (props.focus) out.push({ text: `关注 ${props.focus}`, tone: 'danger' })
  return [...out, ...props.extraChips.filter(Boolean)]
})

/** 圆环只画男女比；男女都为空（比如按记录条数分组的栏目）就不画 */
const ringVisible = computed(() => (props.male || 0) + (props.female || 0) > 0)
const ringStyle = computed(() => {
  const total = (props.male || 0) + (props.female || 0)
  const ratio = total > 0 ? (props.female || 0) / total : 0
  return { background: `conic-gradient(var(--accent) ${ratio * 360}deg, var(--line-2) 0deg)` }
})

const ariaLabel = computed(() => {
  const parts = [`${props.name}，${props.count} ${props.countLabel}`]
  for (const c of chips.value) parts.push(c.text)
  if (props.clue) parts.push(props.clue)
  if (props.headTeacher) parts.push(`班主任 ${props.headTeacher}`)
  if (props.registered === false) parts.push('未登记')
  return parts.join('，')
})
</script>

<style scoped>
.class-card {
  position: relative;
  padding: 16px 18px;
  background: var(--card, #fff);
  border: 1px solid var(--line, #e5e3de);
  border-radius: var(--r-md, 16px);
  cursor: pointer;
  overflow: hidden;
  transition: border-color var(--dur, .2s) var(--ease, cubic-bezier(.32,.72,0,1)),
              box-shadow var(--dur, .2s) var(--ease, cubic-bezier(.32,.72,0,1));
}
.class-card:hover {
  border-color: var(--accent-line, rgba(59,91,219,.22));
  box-shadow: 0 2px 10px rgba(0,0,0,.05);
}
.class-card:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* 顶部 4px 身份色条：与卡片左缘贴合，随圆角一起裁掉尖角 */
.class-card__bar {
  position: absolute; left: 0; top: 0; bottom: 0; width: 4px;
  background: var(--accent);
}

.class-card__head {
  display: flex; align-items: center; gap: 7px;
}
.class-card__dot {
  flex-shrink: 0; width: 8px; height: 8px; border-radius: 50%;
  background: var(--accent);
}
.class-card__name {
  font-size: 14.5px; font-weight: 700; color: var(--text-1);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.class-card__badge {
  flex-shrink: 0; margin-left: auto; font-size: 11.5px; padding: 2px 8px;
  border-radius: var(--r-pill, 999px);
  color: var(--danger-ink); background: var(--danger-soft);
}
.class-card__badge.is-warn { color: var(--warn-ink); background: var(--warn-soft); }
.class-card__badge.is-ok { color: var(--success-ink); background: var(--ok-soft); }

.class-card__body { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; }
.class-card__num-wrap { display: flex; align-items: baseline; gap: 5px; min-width: 0; }
.class-card__num {
  font-size: 28px; font-weight: 800; color: var(--text-1); line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.class-card__unit { font-size: 12.5px; color: var(--text-3); }
.class-card--empty .class-card__num { color: var(--text-mute); }

/* 40px 男女比圆环：外圈女占比品牌色，中孔透出卡片底色 */
.class-card__ring {
  flex-shrink: 0; width: 40px; height: 40px; border-radius: 50%;
  position: relative;
}
.class-card__ring::after {
  content: ''; position: absolute; inset: 8px; border-radius: 50%;
  background: var(--card, #fff);
}

.class-card__chips { display: flex; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
.class-card__chip {
  font-size: 11.5px; color: var(--text-2);
  background: var(--card-2); padding: 2px 9px;
  border-radius: var(--r-pill, 999px);
}
.class-card__chip.is-danger { color: var(--danger-ink); background: var(--danger-soft); }
.class-card__chip.is-warn { color: var(--warn-ink); background: var(--warn-soft); }
.class-card__chip.is-ok { color: var(--success-ink); background: var(--ok-soft); }
.class-card__chip.is-mute { color: var(--text-mute); }

.class-card__clue {
  margin-top: 8px; font-size: 12px; color: var(--text-2);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.class-card__clue.is-ok { color: var(--success-ink); }

.class-card__foot {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: 8px; font-size: 12px; color: var(--text-mute);
}
.class-card__teacher { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.class-card__tag {
  flex-shrink: 0; padding: 1px 7px; border-radius: var(--r-pill, 999px);
  color: var(--warn-ink); background: var(--warn-soft);
}
</style>
