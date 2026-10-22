<template>
  <aside class="score-class-nav">
    <div class="score-class-nav__head">
      <span>班级</span>
      <span>{{ items.length }}</span>
    </div>
    <button
      v-for="item in items"
      :key="item.name"
      type="button"
      class="score-class-nav__item"
      :class="{ 'is-active': !majorActive && item.name === selectedClass }"
      @click="$emit('select-class', item.name)"
    >
      <span class="score-class-nav__name">{{ item.name }}</span>
      <span class="score-class-nav__value">{{ item.primary }}</span>
      <span class="score-class-nav__meta">{{ item.secondary }}</span>
    </button>
    <button
      type="button"
      class="score-class-nav__item score-class-nav__major"
      :class="{ 'is-active': majorActive }"
      @click="$emit('select-major')"
    >
      <span class="score-class-nav__name">专业排名</span>
      <span class="score-class-nav__meta">同专业学生横向比较</span>
    </button>
  </aside>
</template>

<script setup>
defineOptions({ name: 'ScoreClassNav' })
defineProps({
  items: { type: Array, default: () => [] },
  selectedClass: { type: String, default: '' },
  majorActive: { type: Boolean, default: false }
})
defineEmits(['select-class', 'select-major'])
</script>

<style scoped>
.score-class-nav {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  max-height: 620px;
  overflow: auto;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
}
.score-class-nav__head {
  display: flex;
  justify-content: space-between;
  padding: 3px 7px 7px;
  color: var(--text-3);
  font-size: 11px;
}
.score-class-nav__item {
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 3px 8px;
  min-height: 48px;
  padding: 9px 10px;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--text-1);
  text-align: left;
  cursor: pointer;
  transition: border-color .16s, background .16s;
}
.score-class-nav__item:hover { border-color: var(--line); background: var(--card-2); }
.score-class-nav__item.is-active {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}
.score-class-nav__name { min-width: 0; font-size: 13px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.score-class-nav__value { color: var(--text-1); font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
.score-class-nav__meta { grid-column: 1 / -1; color: var(--text-3); font-size: 10.5px; line-height: 1.4; }
.score-class-nav__major { margin-top: 5px; border-top: 1px solid var(--line-2); border-radius: var(--r-sm); }
</style>
