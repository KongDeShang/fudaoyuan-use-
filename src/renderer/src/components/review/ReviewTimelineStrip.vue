<!-- 评议时间线（B-11/B-12）：家庭困难与评优榜样共用同一条横向小卡片。 -->
<template>
  <HorizontalTimelineRail
    v-if="rounds.length"
    class="review-timeline"
    :items="timelineItems"
    :model-value="selectedId"
    aria-label="评议时间线"
    all-label="全部"
    @update:model-value="$emit('select', $event)"
  >
    <template #item="{ item }">
      <span class="review-timeline__date">{{ item.round.reviewDate || '未填日期' }}</span>
      <strong class="review-timeline__title">{{ item.round.title || '未命名评议' }}</strong>
      <span v-if="showClassColumns || item.round.term" class="review-timeline__meta">
        <template v-if="showClassColumns">{{ item.round.className || '全部班级' }}<template v-if="item.round.term"> · </template></template>
        <template v-if="item.round.term">{{ item.round.term }}</template>
      </span>
      <span class="review-timeline__bottom">
        <span>{{ item.round.linkedCount || 0 }} 人</span>
        <span v-if="item.round.status">{{ item.round.status }}</span>
      </span>
    </template>
  </HorizontalTimelineRail>
</template>

<script setup>
import { computed } from 'vue'
import { useWorkspaceCapabilities } from '../../utils/workspaceContext'
import HorizontalTimelineRail from '../common/HorizontalTimelineRail.vue'

const props = defineProps({
  rounds: { type: Array, default: () => [] },
  selectedId: { type: String, default: '' }
})
defineEmits(['select'])
const { showClassColumns } = useWorkspaceCapabilities()
const timelineItems = computed(() => props.rounds.map(round => ({
  key: String(round.id || ''),
  label: round.title || '未命名评议',
  round
})))
</script>

<style scoped>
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
  color: var(--text-2);
  font-size: var(--fs-2xs);
}
</style>
