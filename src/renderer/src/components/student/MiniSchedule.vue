/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!-- 学期元信息：学期名 + 第几周 + 本周日期范围（由设置里的开学日期推算） -->
  <p v-if="semester.label" class="mini-schedule__meta">
    {{ semester.label
    }}<template v-if="semester.week"> · 第 {{ semester.week }} 周</template
    ><template v-if="semester.range">（{{ rangeText }}）</template>
  </p>

  <div v-if="lessons.length" class="mini-schedule">
    <div class="mini-schedule__row mini-schedule__row--head">
      <span class="mini-schedule__cell">节次</span>
      <span v-for="d in DAYS" :key="d.value" class="mini-schedule__cell">{{ d.short }}</span>
    </div>
    <div v-for="p in PERIODS" :key="p.value" class="mini-schedule__row">
      <span class="mini-schedule__cell mini-schedule__cell--period">{{ p.value }}</span>
      <span
        v-for="d in DAYS"
        :key="`${p.value}-${d.value}`"
        class="mini-schedule__cell mini-schedule__cell--slot"
        :class="{ 'is-occupied': lesson(d.value, p.value) }"
        :title="lessonTitle(d.value, p.value)"
      >
        <span v-if="lesson(d.value, p.value)" class="mini-schedule__course">{{ lesson(d.value, p.value).course }}</span>
      </span>
    </div>
  </div>
  <p v-else class="mini-schedule__empty">
    暂无课表，可到「学业与资助 → 课表管理」为{{ className }}排课，这里会自动同步。
  </p>
</template>

<script setup>
/**
 * 学生档案抽屉里的"个人课表"：该班课表的只读小网格。
 *
 * 只做排版的理由与抽屉本身一样 —— 数据由 `utils/studentProfile.js` 之外的
 * 课表状态直接给出（store.timetable 按 className 过滤），学期周次由
 * `dates.js` 的 `semesterWeekInfo` 算。组件不做任何取数判断，
 * 空课表/没开学这两种"没内容"由这里显示成人话。
 *
 * 单独成文件是因为它自带 7 天 × 10 节的网格与一套样式（约 70 行），
 * 留在抽屉里会把"这个档案有什么、怎么编辑"的主线冲淡。
 */
import { computed } from 'vue'
import { DAYS, PERIODS } from '../../utils/schedule'

const props = defineProps({
  /** 该班的课表记录（已按 className 过滤好的） */
  lessons: { type: Array, default: () => [] },
  /** dates.js semesterWeekInfo 的结果：{ label, week, range } */
  semester: { type: Object, default: () => ({ label: '', week: null, range: null }) },
  /** 班级名，只用于空态文案 */
  className: { type: String, default: '' }
})

// 七天 / 十节的表在 utils/schedule.js（与课表管理、出勤同一份）。
// 这一格的列宽只有 40~56px，「周一」放不下，所以用 DAYS 的短写法（一 / 二 / …）。

/** "3月2日 ~ 3月8日" —— dates.js 那边给的是 YYYY-MM-DD */
const rangeText = computed(() => {
  const r = props.semester.range
  if (!r) return ''
  const fmt = (d) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d)
    return m ? `${Number(m[2])}月${Number(m[3])}日` : d
  }
  return `${fmt(r.start)} ~ ${fmt(r.end)}`
})

function lesson(day, period) {
  return props.lessons.find(t => t.dayOfWeek === day && t.period === period)
}

function lessonTitle(day, period) {
  const l = lesson(day, period)
  if (!l) return ''
  const extra = [
    l.location,
    l.teacher,
    l.credit ? `${l.credit} 学分` : '',
    l.weeks && l.weeks !== '每周' ? l.weeks : ''
  ].filter(Boolean).join(' · ')
  return extra ? `${l.course}（${extra}）` : l.course
}
</script>

<style scoped>
.mini-schedule__meta {
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--text-3);
}

/* 空态与抽屉正文里的其他"暂无…"提示同一副样子（那个样式是 scoped、
   够不到子组件内部，所以这里自带一份） */
.mini-schedule__empty {
  font-size: 12px;
  color: var(--text-mute);
  margin: 0;
}

.mini-schedule {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-x: auto;
}

.mini-schedule__row {
  display: grid;
  grid-template-columns: 40px repeat(7, minmax(56px, 1fr));
  gap: 2px;
}

.mini-schedule__row--head .mini-schedule__cell {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-2);
  background: var(--card-2, #f7f7f7);
}

.mini-schedule__cell {
  border: 1px solid var(--line);
  border-radius: var(--r-xs, 4px);
  min-height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  color: var(--text-3);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  box-sizing: border-box;
}

.mini-schedule__cell--period {
  background: var(--card-2, #f7f7f7);
  color: var(--text-2);
  font-weight: 600;
}

.mini-schedule__cell--slot { background: var(--card, #fff); }

.mini-schedule__cell--slot.is-occupied {
  background: var(--accent-soft, rgba(107,138,255,0.1));
  border-color: var(--accent-line, rgba(107,138,255,0.25));
}

.mini-schedule__course {
  font-size: 11px;
  color: var(--text-1);
  font-weight: 500;
  padding: 0 2px;
}
</style>
