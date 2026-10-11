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
    <div class="class-card__head">
      <span class="class-card__name">{{ name }}</span>
      <span v-if="badge" class="class-card__badge" :class="'is-' + badgeTone">{{ badge }}</span>
    </div>

    <div class="class-card__body">
      <span class="class-card__num">{{ count }}</span>
      <span class="class-card__unit">{{ countLabel }}</span>
    </div>

    <!-- 男女 / 重点关注：**由组件统一算**，不给每个页面自己拼的机会。
         原来这行在 12 个页面各写一份，于是同一张卡片出现了三套圆角、两套列宽。 -->
    <div v-if="chips.length" class="class-card__chips">
      <span
        v-for="c in chips"
        :key="c.text"
        class="class-card__chip"
        :class="c.tone ? 'is-' + c.tone : ''"
      >{{ c.text }}</span>
    </div>

    <!-- 一条线索：默认不占位（没有线索就不留空行，免得整排卡片高矮不齐还看不出为什么） -->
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
 * 原先这张卡片在 12 个页面各有一份（Students / Discipline / Warnhelp / Scores
 * 是 A 族，Psych / Finance / Honor / Comp / Meeting / Party / Org / Alumni 是 B 族），
 * 抄出来的差异全是无意的：圆角 12/14/18px 三套、列宽 220/230px 两套、hover 两套，
 * 与 `styles/layout.css` 里那条全局卡片 hover 又是第三套。真正该不同的只有
 * 「这个栏目给哪几个数」——那部分用 chips 传。
 *
 * **纯展示组件，不认识 store**：班级人数 / 男女 / 关注由调用方从
 * `utils/classList.js` 的 `classStats()` 取好传进来。这样组件能在任何数据源下
 * 复用（有的页面按记录分组、有的按学生分组），也免得"卡片自己去查 store"
 * 变成一处看不见的耦合。
 *
 * 单根 div（`tests/singleRootViews.test.js` 的规矩，也是全站 <transition
 * mode="out-in"> 的前提）；`@click` 是**声明过的**自定义事件，所以调用方写在
 * <ClassCard> 上的 @click 不会同时落成根元素上的原生监听 —— 否则一次点击会
 * 触发两遍。
 */
import { computed } from 'vue'

const props = defineProps({
  /** 班名 */
  name: { type: String, required: true },
  /** 大数字（一般是人数；有的栏目是记录条数，用 countLabel 说明） */
  count: { type: Number, default: 0 },
  /** 大数字的单位 */
  countLabel: { type: String, default: '人' },
  male: { type: Number, default: 0 },
  female: { type: Number, default: 0 },
  /** 重点关注人数（有学业/心理风险的学生数） */
  focus: { type: Number, default: 0 },
  /** 栏目自己的数（如「不及格 12 人次」「加权均分 78.4」） */
  extraChips: { type: Array, default: () => [] },
  /** 右上角胶囊，如「重点 2 人」「红 3」 */
  badge: { type: String, default: '' },
  /** 胶囊配色：danger（默认，红）| warn（黄）| ok（绿） */
  badgeTone: { type: String, default: 'danger' },
  /** 底部一条线索，如「学业预警 3 人」；留空则看 okText */
  clue: { type: String, default: '' },
  /** 没有线索时显示的兜底文案（如「一切正常」）；留空则整行不出现 */
  okText: { type: String, default: '' },
  headTeacher: { type: String, default: '' },
  /** 这个班在设置里登记过没：true/false 会显示「未登记」标签，null 表示不关心 */
  registered: { type: Boolean, default: null }
})

defineEmits(['click'])

/** 标准那几个数在前，栏目自己的数在后 —— 顺序一致，扫一排卡片时不用重新找 */
const chips = computed(() => {
  const out = []
  if (props.male) out.push({ text: `男 ${props.male}` })
  if (props.female) out.push({ text: `女 ${props.female}` })
  if (props.focus) out.push({ text: `关注 ${props.focus}`, tone: 'danger' })
  return [...out, ...props.extraChips.filter(Boolean)]
})

/** 读屏听到的是完整一句话，不是"42 人 男 20 女 22"这种碎片 */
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
/* 只用 tokens.css 里已有的令牌（tests/themeTokens.test.js 要求每个 var(--x)
   都解析得到）。圆角取 --r-md（16px）：此前三套值里 12px 太方、18px 太圆，
   16px 与设置页的卡片同一档。 */
.class-card {
  padding: 14px 16px;
  background: var(--card, #fff);
  border: 1px solid var(--line, #e5e3de);
  border-radius: var(--r-md, 16px);
  cursor: pointer;
  transition: transform var(--dur, .2s) var(--ease, cubic-bezier(.32,.72,0,1)),
              box-shadow var(--dur, .2s) var(--ease, cubic-bezier(.32,.72,0,1)),
              border-color var(--dur, .2s) var(--ease, cubic-bezier(.32,.72,0,1));
}
.class-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--sh-lg, 0 4px 16px rgba(0,0,0,.12));
  border-color: var(--accent, #6B8AFF);
}
.class-card:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.class-card__head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.class-card__name {
  font-size: var(--fs-sm, 13.5px); font-weight: var(--weight-bd, 700);
  color: var(--text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.class-card__badge {
  flex-shrink: 0; font-size: var(--fs-2xs, 11.5px); padding: 2px 8px;
  border-radius: var(--r-pill, 999px);
  color: var(--danger-ink, #b33431); background: var(--danger-soft, rgba(217,48,48,.08));
}
.class-card__badge.is-warn { color: var(--warn-ink, #8a5d0a); background: var(--warn-soft, rgba(251,191,36,.1)); }
.class-card__badge.is-ok { color: var(--success-ink, #2d7a5a); background: var(--ok-soft, rgba(52,211,153,.1)); }

/* 人数是本页的主信息，给到能一眼比出大小的字号 */
.class-card__body { display: flex; align-items: baseline; gap: 4px; margin-top: 6px; }
.class-card__num {
  font-size: var(--fs-h1, 24px); font-weight: var(--weight-bd, 700);
  color: var(--text-1); line-height: var(--lh-tight, 1.3);
}
.class-card__unit { font-size: var(--fs-xs, 12.5px); color: var(--text-3, #777); }
.class-card--empty .class-card__num { color: var(--text-mute, #999); }

.class-card__chips { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
.class-card__chip {
  font-size: var(--fs-2xs, 11.5px); color: var(--text-2, #444);
  background: var(--card-2, #f6f5f2); padding: 2px 9px;
  border-radius: var(--r-pill, 999px);
}
.class-card__chip.is-danger { color: var(--danger-ink, #b33431); background: var(--danger-soft, rgba(217,48,48,.08)); }
.class-card__chip.is-warn { color: var(--warn-ink, #8a5d0a); background: var(--warn-soft, rgba(251,191,36,.1)); }
.class-card__chip.is-ok { color: var(--success-ink, #2d7a5a); background: var(--ok-soft, rgba(52,211,153,.1)); }
.class-card__chip.is-mute { color: var(--text-mute, #999); }

.class-card__clue {
  margin-top: 8px; font-size: var(--fs-2xs, 11.5px); color: var(--text-2, #444);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.class-card__clue.is-ok { color: var(--success-ink, #2d7a5a); }

.class-card__foot {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: 6px; font-size: var(--fs-2xs, 11.5px); color: var(--text-mute, #999);
}
.class-card__teacher { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.class-card__tag {
  flex-shrink: 0; padding: 1px 7px; border-radius: var(--r-pill, 999px);
  color: var(--warn-ink, #8a5d0a); background: var(--warn-soft, rgba(251,191,36,.1));
}
</style>
