/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="tlv">
    <!-- 类型筛选 chip -->
    <div v-if="types.length" class="tlv-chips">
      <button
        v-for="t in types"
        :key="t"
        class="tlv-chip"
        :class="{ 'tlv-chip--on': active.includes(t) }"
        type="button"
        @click="toggle(t)"
      >
        {{ TYPE_LABELS[t] || t }}
      </button>
      <button class="tlv-chip tlv-chip--clear" type="button" @click="active = []">全部</button>
    </div>

    <div v-if="groups.length" class="tlv-groups">
      <div v-for="g in groups" :key="g.year" class="tlv-year">
        <div class="tlv-year__head">{{ g.year }}</div>
        <div class="tlv-year__body">
          <div
            v-for="(ev, i) in g.events"
            :key="i"
            v-activate
            class="tlv-event"
            :title="`跳到「${ev.section}」页签`"
            @click="$emit('jump', { section: ev.section, recordId: ev.recordId || '' })"
          >
            <div class="tlv-event__date">{{ ev.time }}</div>
            <div class="tlv-event__body">
              <span class="tlv-event__kind" :class="'tlv-event__kind--' + ev.type">{{ TYPE_LABELS[ev.type] || ev.type }}</span>
              <span class="tlv-event__title">{{ ev.title }}</span>
              <span v-if="ev.desc" class="tlv-event__desc">{{ ev.desc }}</span>
            </div>
            <span class="tlv-event__go">查看</span>
          </div>
        </div>
      </div>
    </div>
    <EmptyState v-else icon="Clock" :title="emptyTitle" />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import EmptyState from '../feedback/EmptyState.vue'
import { TYPE_LABELS, groupByYear, filterByTypes } from '../../utils/timelineAgg'

const props = defineProps({
  events: { type: Array, default: () => [] }
})
defineEmits(['jump'])

const active = ref([])

const types = computed(() => [...new Set(props.events.map((e) => e.type))])
const groups = computed(() => groupByYear(filterByTypes(props.events, active.value)))
const emptyTitle = computed(() =>
  props.events.length ? '当前筛选下没有轨迹记录' : '暂无轨迹记录'
)

function toggle(t) {
  active.value = active.value.includes(t)
    ? active.value.filter((x) => x !== t)
    : [...active.value, t]
}

// 切换学生时清空筛选
watch(() => props.events, () => { active.value = [] })
</script>

<style scoped>
.tlv-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.tlv-chip {
  border: 1px solid var(--line, #e5e7eb);
  background: var(--card, #fff);
  color: var(--text-2, #444);
  border-radius: 999px;
  padding: 4px 12px;
  font-size: 12px;
  cursor: pointer;
  transition: all .15s;
}
.tlv-chip:hover { border-color: var(--accent); color: var(--accent); }
.tlv-chip--on { background: var(--accent); border-color: var(--accent); color: var(--accent-contrast); }
.tlv-chip--clear { color: var(--text-3, #777); }
.tlv-year { margin-bottom: 18px; }
.tlv-year__head {
  font-size: 13px; font-weight: 600; color: var(--text-2, #555);
  padding-bottom: 6px; margin-bottom: 8px;
  border-bottom: 1px dashed var(--line, #e5e7eb);
}
.tlv-event {
  display: flex; align-items: flex-start; gap: 10px;
  padding: 8px 10px; border-radius: 8px; cursor: pointer;
  transition: background .15s;
}
.tlv-event:hover { background: var(--sidebar-hover, rgba(0,0,0,.04)); }
.tlv-event__date {
  flex: none; width: 88px; font-size: 12px; color: var(--text-3, #777);
  font-variant-numeric: tabular-nums; padding-top: 2px;
}
.tlv-event__body { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.tlv-event__kind {
  flex: none; font-size: 11px; padding: 1px 8px; border-radius: 4px;
  background: var(--ok-soft, rgba(52,211,153,.1)); color: var(--success-ink, #0b7a51);
}
.tlv-event__kind--scores { background: var(--accent-soft, rgba(64,128,255,.1)); color: var(--accent-ink, #2f6fe4); }
.tlv-event__kind--warnhelp, .tlv-event__kind--focus, .tlv-event__kind--discipline {
  background: var(--warn-soft, rgba(250,173,20,.12)); color: var(--warn-ink, #b76e00);
}
.tlv-event__title { font-size: 13px; color: var(--text-1, #1a1a1a); }
.tlv-event__desc { width: 100%; font-size: 12px; color: var(--text-3, #777); }
.tlv-event__go { flex: none; font-size: 12px; color: var(--accent); opacity: 0; transition: opacity .15s; }
.tlv-event:hover .tlv-event__go { opacity: 1; }
</style>
