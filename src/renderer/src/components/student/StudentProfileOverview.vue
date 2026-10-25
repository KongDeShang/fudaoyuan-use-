<template>
  <div class="stat-grid">
    <div class="stat-grid__item">
      <div class="stat-grid__value">{{ talkCount }}</div>
      <div class="stat-grid__label">谈心谈话</div>
    </div>
    <div class="stat-grid__item">
      <div class="stat-grid__value" :class="{ 'is-warn': absentCount > 0 }">{{ absentCount }}</div>
      <div class="stat-grid__label">缺勤次数</div>
    </div>
    <div class="stat-grid__item">
      <div class="stat-grid__value">{{ avgScoreText }}</div>
      <div class="stat-grid__label">平均分</div>
    </div>
    <div class="stat-grid__item">
      <div class="stat-grid__value" :class="{ 'is-warn': profile.counts.warnhelp > 0 }">
        {{ profile.counts.warnhelp }}
      </div>
      <div class="stat-grid__label">学业预警</div>
    </div>
    <div class="stat-grid__item">
      <div class="stat-grid__value">{{ profile.counts.honor }}</div>
      <div class="stat-grid__label">荣誉奖励</div>
    </div>
    <div class="stat-grid__item">
      <div class="stat-grid__value" :class="{ 'is-danger': profile.counts.discipline > 0 }">
        {{ profile.counts.discipline }}
      </div>
      <div class="stat-grid__label">处分记录</div>
    </div>
  </div>

  <h3 class="section-title">近期动态</h3>
  <div v-if="profile.timeline.length" class="timeline">
    <div v-for="(item, i) in profile.timeline" :key="i" class="timeline__item">
      <div class="timeline__date">{{ item.date }}</div>
      <div class="timeline__body">
        <span class="timeline__kind">{{ item.sectionLabel }}</span>
        <span class="timeline__title">{{ item.title }}</span>
        <span v-if="item.text" class="timeline__text">{{ item.text }}</span>
      </div>
    </div>
  </div>
  <EmptyState v-else icon="Clock" title="暂无带日期的记录" />
</template>

<script setup>
defineProps({
  talkCount: { type: Number, default: 0 },
  absentCount: { type: Number, default: 0 },
  avgScoreText: { type: String, default: '—' },
  profile: { type: Object, required: true }
})
</script>

<style scoped>
.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 10px;
  margin-bottom: 8px;
}
.stat-grid__item {
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 10px);
  background: var(--card, #fff);
  text-align: center;
}
.stat-grid__value { font-size: 20px; font-weight: 700; color: var(--text-1); }
.stat-grid__label { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.is-warn { color: var(--warn-ink, #8a5d0a); }
.is-danger { color: var(--danger-ink, #b33431); }
.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--text-1);
  font-size: 14px;
  font-weight: 600;
}
.timeline { display: flex; flex-direction: column; }
.timeline__item {
  display: flex;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--line-2);
}
.timeline__date { width: 88px; flex-shrink: 0; color: var(--text-3); font-size: 12px; }
.timeline__body { display: flex; gap: 8px; flex-wrap: wrap; align-items: baseline; }
.timeline__kind {
  padding: 0 8px;
  border-radius: var(--r-pill, 999px);
  background: var(--accent-soft, rgba(107,138,255,0.12));
  color: var(--text-2);
  font-size: 11px;
}
.timeline__title { color: var(--text-1); font-size: 13px; font-weight: 500; }
.timeline__text { color: var(--text-3); font-size: 12px; }
</style>
