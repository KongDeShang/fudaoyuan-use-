<template>
  <div class="settings-tabs" role="tablist" aria-label="设置分区" aria-orientation="horizontal">
    <span
      class="settings-tabs__indicator"
      aria-hidden="true"
      :style="{ transform: `translateX(${activeIndex * 100}%)` }"
    ></span>
    <button
      v-for="(tab, index) in tabs"
      :id="'settings-tab-btn-' + tab.key"
      :key="tab.key"
      type="button"
      role="tab"
      class="settings-tab"
      :class="{ 'is-active': active === tab.key }"
      :aria-selected="active === tab.key"
      :aria-controls="'settings-tab-' + tab.key"
      :tabindex="active === tab.key ? 0 : -1"
      @click="$emit('select', tab.key)"
      @keydown="onKeydown($event, index)"
    >
      <el-icon><component :is="tab.icon" /></el-icon>
      <span>{{ tab.label }}</span>
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  tabs: { type: Array, required: true },
  active: { type: String, required: true }
})
const emit = defineEmits(['select'])
const activeIndex = computed(() => Math.max(0, props.tabs.findIndex(tab => tab.key === props.active)))

function onKeydown(event, index) {
  const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
  if (!keys.includes(event.key)) return
  event.preventDefault()
  let next = index
  if (event.key === 'ArrowLeft') next = (index - 1 + props.tabs.length) % props.tabs.length
  if (event.key === 'ArrowRight') next = (index + 1) % props.tabs.length
  if (event.key === 'Home') next = 0
  if (event.key === 'End') next = props.tabs.length - 1
  const tab = props.tabs[next]
  emit('select', tab.key)
  requestAnimationFrame(() => document.getElementById('settings-tab-btn-' + tab.key)?.focus())
}
</script>

<style scoped>
.settings-tabs {
  position: sticky;
  top: 0;
  z-index: 12;
  display: grid;
  grid-template-columns: repeat(4, minmax(92px, 1fr));
  gap: 0;
  width: min(760px, 100%);
  margin: 0 auto 18px;
  padding: 4px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-pill);
  background: var(--bg-sunken);
  box-shadow: inset 0 1px 2px rgba(20, 32, 51, .025);
  overflow-x: auto;
  scrollbar-width: none;
}
.settings-tabs::-webkit-scrollbar { display: none; }
.settings-tabs__indicator {
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 4px;
  width: calc((100% - 8px) / 4);
  border-radius: var(--r-pill);
  background: var(--card);
  box-shadow: var(--sh-xs), 0 0 0 1px rgba(20, 32, 51, .025);
  transition: transform 180ms var(--ease);
  pointer-events: none;
}
.settings-tab {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 38px;
  padding: 8px 12px;
  border: 0;
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
}
.settings-tab:hover { color: var(--text-1); }
.settings-tab.is-active {
  color: var(--accent-ink);
  font-weight: var(--weight-sb);
}
.settings-tab .el-icon { font-size: 15px; flex: none; }
@media (max-width: 900px) {
  .settings-tabs { position: static; }
  .settings-tab { padding: 10px 11px; }
}
@media (prefers-reduced-motion: reduce) {
  .settings-tabs__indicator { transition: none; }
}
</style>
