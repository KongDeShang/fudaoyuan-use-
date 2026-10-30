<!-- 评议时间线（B-11/B-12）：家庭困难与评优榜样共用同一条横向小卡片。 -->
<template>
  <div v-if="rounds.length" class="review-timeline" aria-label="评议时间线">
    <button
      type="button"
      class="review-timeline__all"
      :class="{ 'is-active': !selectedId }"
      @click="$emit('select', '')"
    >全部</button>
    <div class="review-timeline__scroll">
      <button
        v-for="round in rounds"
        :key="round.id"
        type="button"
        class="review-timeline__card"
        :class="{ 'is-active': selectedId === round.id }"
        @click="$emit('select', round.id)"
      >
        <span class="review-timeline__date">{{ round.reviewDate || '未填日期' }}</span>
        <strong class="review-timeline__title">{{ round.title || '未命名评议' }}</strong>
        <span class="review-timeline__meta">
          {{ round.className || '全部班级' }}<template v-if="round.term"> · {{ round.term }}</template>
        </span>
        <span class="review-timeline__bottom">
          <span>{{ round.linkedCount || 0 }} 人</span>
          <span v-if="round.status">{{ round.status }}</span>
        </span>
      </button>
    </div>
  </div>
</template>

<script setup>
defineProps({
  rounds: { type: Array, default: () => [] },
  selectedId: { type: String, default: '' }
})
defineEmits(['select'])
</script>

<style scoped>
.review-timeline {
  display: flex;
  align-items: stretch;
  gap: 10px;
  margin-bottom: 14px;
  min-width: 0;
}
.review-timeline__all {
  flex: 0 0 auto;
  align-self: center;
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  color: var(--text-2);
  font-size: var(--fs-2xs);
  cursor: pointer;
}
.review-timeline__all.is-active {
  border-color: var(--accent-line);
  background: var(--accent-soft);
  color: var(--accent-ink);
}
.review-timeline__scroll {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: thin;
}
.review-timeline__card {
  flex: 0 0 176px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card);
  text-align: left;
  cursor: pointer;
}
.review-timeline__card:hover { border-color: var(--accent-line); }
.review-timeline__card.is-active {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}
.review-timeline__date { color: var(--text-3); font-size: var(--fs-2xs); }
.review-timeline__title {
  overflow: hidden;
  color: var(--text-1);
  font-size: var(--fs-sm);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.review-timeline__meta {
  overflow: hidden;
  color: var(--text-3);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.review-timeline__bottom {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
  color: var(--text-2);
  font-size: var(--fs-2xs);
}
</style>
