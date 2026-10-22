/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-drawer v-model="open" size="480px">
    <template #header>
      <div class="subject-drawer-head">
        <span class="subject-drawer-head__title">{{ subject }} · 历次成绩</span>
      </div>
    </template>

    <div v-if="rows.length" class="subject-timeline">
      <div v-for="r in rows" :key="r.id || `${r.examName}-${r.date}`" class="st-item">
        <div class="st-head">
          <el-tag size="small" :type="typeTag(r.examType)" effect="plain">{{ r.examType || '考试' }}</el-tag>
          <span class="st-exam">{{ r.examName || '' }}</span>
          <span class="st-date">{{ r.date || '' }}</span>
          <span v-if="r.credit" class="st-credit">{{ r.type || '' }}课 · {{ r.credit }} 学分</span>
        </div>
        <div class="st-score">
          <span v-if="r.score !== '' && r.score != null" class="st-score__num" :class="{ 'is-fail': isPassing(r) === false }">{{ r.score }}/{{ r.fullScore || 100 }}</span>
          <span v-else class="st-score__num st-score__num--none">未出成绩</span>
          <el-tag v-if="r.status" size="small" :type="statusTag(r.status)" effect="plain">{{ r.status }}</el-tag>
          <span class="st-gpa">绩点 {{ gpaOfScore(r.score) }}</span>
        </div>
      </div>
    </div>
    <EmptyState v-else icon="DataLine" title="该科目暂无成绩记录" />
  </el-drawer>
</template>

<script setup>
/**
 * 某个科目的历次成绩时间线（学生档案抽屉里的子抽屉）。
 *
 * 从 StudentProfileDrawer.vue 拆出来：它自带一个 el-drawer、一套时间线排版
 * 与三个小判定（考试类型/状态/绩点），和"编辑这个学生的档案"那条主线没关系。
 * 数据是**传进来的**（props.scores 是该学生的全部学业成绩），所以这里没有
 * 取数逻辑 —— 与档案页签用的是同一份 profile.academics.scores，两个视图
 * 不可能对不上。
 *
 * 及格判定走 scoreStats 的同一套得分率阈值，不在这里另写 60 分线。
 */
import { computed } from 'vue'
import { scoreToGpa, isPassing } from '../../utils/scoreStats'
import EmptyState from '../feedback/EmptyState.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 科目名（s.subject || s.course） */
  subject: { type: String, default: '' },
  /** 该学生的全部学业成绩记录 */
  scores: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue'])

const open = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

/** 同一科目按日期、再按考试名排 —— 补考/重修要排在首考之后 */
const rows = computed(() => {
  if (!props.subject) return []
  return props.scores
    .filter(s => (s.subject || s.course) === props.subject)
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.examName || '').localeCompare(b.examName || ''))
})

function typeTag(type) {
  return type === '补考' ? 'warning' : type === '重修' ? 'danger' : 'info'
}

function statusTag(status) {
  return status === '已通过' ? 'success' : status === '不及格' ? 'danger' : 'warning'
}

function gpaOfScore(score) {
  if (score === '' || score === null || score === undefined) return '-'
  return scoreToGpa(score)
}
</script>

<style scoped>
.subject-drawer-head__title { font-size: 16px; font-weight: 700; color: var(--text-1); }
.subject-timeline { position: relative; padding-left: 4px; display: flex; flex-direction: column; }
.st-item { position: relative; padding: 0 0 18px 16px; border-left: 2px solid var(--line-2); margin-left: 6px; }
.st-item:last-child { border-left-color: transparent; padding-bottom: 0; }
.st-item::before {
  content: ''; position: absolute; left: -5px; top: 4px;
  width: 8px; height: 8px; border-radius: 999px; background: var(--accent, #6B8AFF); border: 2px solid var(--card);
}
.st-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.st-exam { font-size: 13px; font-weight: 600; color: var(--text-1); }
.st-date { font-size: 12px; color: var(--text-mute); }
.st-credit { font-size: 11px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 1px 8px; border-radius: 999px; }
.st-score { display: flex; align-items: center; gap: 10px; margin-top: 6px; }
.st-score__num { font-size: 15px; font-weight: 700; color: var(--text-1); }
.st-score__num.is-fail { color: var(--danger-ink); }
.st-score__num--none { color: var(--text-mute); font-weight: 400; }
.st-gpa { font-size: 12px; color: var(--text-2); }
</style>
