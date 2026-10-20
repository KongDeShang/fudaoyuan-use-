<template>
  <div class="course-list" role="listbox" aria-label="课程列表">
    <button
      v-for="course in courses"
      :key="course.id"
      type="button"
      class="course-list__item"
      :class="{ 'is-active': course.id === selectedId, 'is-archived': course.status === 'archived' }"
      role="option"
      :aria-selected="course.id === selectedId"
      @click="$emit('select', course)"
    >
      <span class="course-list__top">
        <span class="course-list__name">{{ course.name }}</span>
        <span v-if="course.status === 'archived'" class="course-list__badge">已归档</span>
        <span v-else-if="course.needsReview" class="course-list__badge course-list__badge--warn">待审核</span>
      </span>
      <span class="course-list__meta">
        <span>{{ course.credit ? `${course.credit} 学分` : '学期待确认' }}</span>
        <span>{{ course.classNames.length }} 个班 · {{ course.students }} 人</span>
      </span>
      <span class="course-list__stats">
        <span>均分 {{ course.avg == null ? '—' : course.avg }}</span>
        <span :class="{ 'is-danger': course.failCount > 0 }">不及格 {{ course.failCount }} 人</span>
        <span v-if="course.missing" class="is-muted">待补分 {{ course.missing }} 人</span>
      </span>
    </button>
    <div v-if="!courses.length" class="course-list__empty">没有符合条件的课程</div>
  </div>
</template>

<script setup>
defineOptions({ name: 'CourseList' })
defineProps({
  courses: { type: Array, default: () => [] },
  selectedId: { type: String, default: '' }
})
defineEmits(['select'])
</script>

<style scoped>
.course-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
  padding-right: 4px;
  max-height: 620px;
  overflow: auto;
}
.course-list__item {
  width: 100%;
  border: 1px solid transparent;
  border-radius: 13px;
  background: var(--card-2);
  color: var(--text-1);
  padding: 11px 12px;
  text-align: left;
  cursor: pointer;
  transition: border-color .16s, background .16s, transform .16s;
}
.course-list__item:hover { border-color: var(--line-strong); background: var(--card); }
.course-list__item.is-active {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
  background: color-mix(in srgb, var(--accent) 7%, var(--card));
}
.course-list__item.is-archived { opacity: .62; }
.course-list__top,
.course-list__meta,
.course-list__stats { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.course-list__top { justify-content: space-between; }
.course-list__name { font-size: 14px; font-weight: 650; min-width: 0; }
.course-list__badge {
  font-size: 10px; color: var(--text-3); border: 1px solid var(--line);
  border-radius: 999px; padding: 1px 7px; white-space: nowrap;
}
.course-list__badge--warn { color: var(--warn-ink); border-color: color-mix(in srgb, var(--warn-ink) 30%, transparent); }
.course-list__meta,
.course-list__stats { margin-top: 6px; font-size: 11px; color: var(--text-3); }
.course-list__stats { gap: 10px; }
.is-danger { color: var(--danger-ink); }
.is-muted { color: var(--text-mute); }
.course-list__empty { padding: 40px 14px; text-align: center; color: var(--text-3); font-size: 13px; }
</style>
