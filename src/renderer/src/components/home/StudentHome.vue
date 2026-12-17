<script setup>
/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 普通学生（学号登录）首页（B2-4）。
 *
 * 五块：公开公告、我的待办、我的提交、快捷申请、活动报名（占位）。
 * 口径：普通同学登进来以**浏览**为主；可写的只有本人综测材料、任务提交与
 * 本人申请，且写操作同时由 mutation 层按「归属本人」兜底拦截。
 *
 * 这里只用角色能力与共享纯函数，不写产品判断；管理角色不走本组件
 * （`views/Home.vue` 按 viewerRole() 分流）。
 */
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../../stores/appStore'
import { viewerStudentNo } from '../../features/accessControl'
import { isAnnouncementVisibleTo } from '../../utils/announcements'
import {
  dueAtText,
  findActiveSubmission,
  isAssignedToStudent,
  isTaskClosed,
  submissionTimeText
} from '../../utils/taskCollect'
import { applicationStatusLabel, applicationTypeLabel } from '../../utils/applications'
import { formatBeijingDateTime } from '@shared/beijingTime.mjs'

const store = useAppStore()
const router = useRouter()
const studentNo = computed(() => String(viewerStudentNo() || ''))
const selfStudent = computed(() => {
  const no = studentNo.value
  if (!no) return null
  return (store.students || []).find((s) => String(s.studentNo || '') === no) || null
})
const studentName = computed(() => String(selfStudent.value?.name || '同学'))
const className = computed(() => String(selfStudent.value?.class || '本班'))

/** 已发布 + 全班公开的公告（与公告页同一份可见性口径）。 */
const announcements = computed(() => (store.announcements || [])
  .filter((row) => isAnnouncementVisibleTo(row, 'student'))
  .slice()
  .sort((a, b) => String(b.publishedAt || b.updatedAt || '').localeCompare(String(a.publishedAt || a.updatedAt || '')))
  .slice(0, 3))

/** 面向本人的收集任务。 */
const myTasks = computed(() => {
  const me = selfStudent.value
  if (!me) return []
  return (store.taskCollections || []).filter((task) => isAssignedToStudent(task, me, store.students || []))
})

/** 我的待办：面向本人、未截止、且还没有有效提交的任务。 */
const pendingTasks = computed(() => myTasks.value
  .filter((task) => !isTaskClosed(task) && !findActiveSubmission(store.taskSubmissions || [], task.id, studentNo.value))
  .slice()
  .sort((a, b) => String(a.dueAt || '').localeCompare(String(b.dueAt || '')))
  .slice(0, 5))

/** 我的提交：每个任务只取本人最新的一条有效提交。 */
const mySubmissions = computed(() => {
  if (!studentNo.value) return []
  const out = []
  for (const task of myTasks.value) {
    const submission = findActiveSubmission(store.taskSubmissions || [], task.id, studentNo.value)
    if (!submission) continue
    out.push({
      id: String(submission.id || task.id),
      title: String(task.title || '未命名任务'),
      at: String(submission.submittedAt || ''),
      late: submission.late === true
    })
  }
  return out.sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, 5)
})

/** 快捷申请：本人最近的申请与当前状态。 */
const myApplications = computed(() => (store.applications || [])
  .filter((row) => String(row.studentNo || '') === studentNo.value)
  .slice()
  .sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')))
  .slice(0, 3))

const entries = [
  { title: '我的综测材料', desc: '查看并提交本人的综测材料（唯一可写入口）', path: '/zongce-mine', icon: 'Document' },
  { title: '评优榜样', desc: '查看班级评优与荣誉记录', path: '/honor', icon: 'Trophy' },
  { title: '课表管理', desc: '查看本班课表安排', path: '/timetable', icon: 'Calendar' },
  { title: '政策智库', desc: '查阅学校与学院政策文件', path: '/policy', icon: 'Collection' },
  { title: '使用指南', desc: '查看公开功能的使用说明', path: '/help', icon: 'QuestionFilled' }
]

function go(path) {
  router.push(path)
}

/** @param {any} value */
function announcementTime(value) {
  return formatBeijingDateTime(value, { seconds: false })
}
</script>

<template>
  <div class="student-home">
    <section class="student-home__hero">
      <div class="student-home__hero-main">
        <p class="student-home__eyebrow">普通同学 · 浏览模式</p>
        <h1 class="student-home__title">你好，{{ studentName }}</h1>
        <p class="student-home__meta">学号 {{ studentNo || '—' }} · {{ className }}</p>
      </div>
      <el-tag type="info" effect="plain" size="large">仅浏览</el-tag>
    </section>

    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="当前为浏览模式"
      description="你可以查看公开信息，并在「我的综测材料」中提交或维护本人材料；任务提交与学生申请只针对本人，其他模块均不提供新增、编辑、删除入口。"
    />

    <section class="student-home__sections" aria-label="我的班级事务">
      <!-- ① 公开公告 -->
      <article class="student-block">
        <header class="student-block__head">
          <h2>公开公告</h2>
          <button type="button" class="student-block__more" @click="go('/announcements')">查看全部</button>
        </header>
        <ul v-if="announcements.length" class="student-block__list">
          <li v-for="row in announcements" :key="row.id" class="student-block__row">
            <span class="student-block__main">{{ row.title || '未命名公告' }}</span>
            <span class="student-block__meta">{{ announcementTime(row.publishedAt || row.updatedAt) }}</span>
          </li>
        </ul>
        <p v-else class="student-block__empty">暂时没有面向全班的公告。</p>
      </article>

      <!-- ② 我的待办 -->
      <article class="student-block">
        <header class="student-block__head">
          <h2>我的待办</h2>
          <button type="button" class="student-block__more" @click="go('/task-collect')">去提交</button>
        </header>
        <ul v-if="pendingTasks.length" class="student-block__list">
          <li v-for="task in pendingTasks" :key="task.id" class="student-block__row">
            <span class="student-block__main">{{ task.title || '未命名任务' }}</span>
            <span class="student-block__meta">{{ dueAtText(task.dueAt) }}</span>
          </li>
        </ul>
        <p v-else class="student-block__empty">没有待提交的任务。</p>
      </article>

      <!-- ③ 我的提交 -->
      <article class="student-block">
        <header class="student-block__head">
          <h2>我的提交</h2>
          <button type="button" class="student-block__more" @click="go('/task-collect')">查看全部</button>
        </header>
        <ul v-if="mySubmissions.length" class="student-block__list">
          <li v-for="item in mySubmissions" :key="item.id" class="student-block__row">
            <span class="student-block__main">{{ item.title }}</span>
            <span class="student-block__meta">
              {{ submissionTimeText(item.at) || '已提交' }}<template v-if="item.late"> · 迟交</template>
            </span>
          </li>
        </ul>
        <p v-else class="student-block__empty">还没有提交记录。</p>
      </article>

      <!-- ④ 快捷申请 -->
      <article class="student-block">
        <header class="student-block__head">
          <h2>快捷申请</h2>
          <button type="button" class="student-block__more" @click="go('/applications')">发起申请</button>
        </header>
        <ul v-if="myApplications.length" class="student-block__list">
          <li v-for="row in myApplications" :key="row.id" class="student-block__row">
            <span class="student-block__main">{{ applicationTypeLabel(row.type) }}</span>
            <span class="student-block__meta">{{ applicationStatusLabel(row.status) }}</span>
          </li>
        </ul>
        <p v-else class="student-block__empty">还没有提交过申请，点「发起申请」写清事由即可。</p>
      </article>

      <!-- ⑤ 活动报名（本阶段占位，不放假入口） -->
      <article class="student-block student-block--placeholder">
        <header class="student-block__head">
          <h2>活动报名</h2>
          <el-tag size="small" type="info" effect="plain">后续开放</el-tag>
        </header>
        <p class="student-block__empty">活动发布与报名将在后续版本开放；当前可先在「班级公告」查看活动通知。</p>
      </article>
    </section>

    <section class="student-home__grid" aria-label="更多公开入口">
      <button
        v-for="item in entries"
        :key="item.path"
        type="button"
        class="student-home__card u-lift"
        @click="go(item.path)"
      >
        <span class="student-home__card-icon">
          <el-icon><component :is="item.icon" /></el-icon>
        </span>
        <span class="student-home__card-body">
          <strong>{{ item.title }}</strong>
          <small>{{ item.desc }}</small>
        </span>
        <el-icon class="student-home__card-arrow"><ArrowRight /></el-icon>
      </button>
    </section>
  </div>
</template>

<style scoped>
.student-home {
  max-width: var(--content-max-wide, 1200px);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.student-home__hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 24px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}
.student-home__eyebrow {
  margin: 0 0 4px;
  font-size: 12px;
  color: var(--text-3);
  letter-spacing: 0.04em;
}
.student-home__title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: var(--text-1);
}
.student-home__meta {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--text-2);
}

.student-home__sections {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 12px;
}
.student-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 18px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}
.student-block--placeholder {
  background: var(--card-2);
  border-style: dashed;
}
.student-block__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.student-block__head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
  color: var(--text-1);
}
.student-block__more {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--accent-ink);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.student-block__more:hover { text-decoration: underline; }
.student-block__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.student-block__row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--card-2);
}
.student-block__main {
  min-width: 0;
  font-size: 13px;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.student-block__meta {
  flex: none;
  max-width: 55%;
  font-size: 12px;
  color: var(--text-3);
  text-align: right;
}
.student-block__empty {
  margin: 0;
  padding: 10px 0;
  font-size: 13px;
  color: var(--text-3);
  line-height: 1.6;
}

.student-home__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}
.student-home__card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  text-align: left;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  cursor: pointer;
  color: inherit;
}
.student-home__card:hover {
  border-color: var(--accent);
}
.student-home__card-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--accent-soft, rgba(107, 138, 255, 0.12));
  color: var(--accent);
  flex: none;
  font-size: 18px;
}
.student-home__card-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}
.student-home__card-body strong {
  font-size: 14px;
  color: var(--text-1);
}
.student-home__card-body small {
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.5;
}
.student-home__card-arrow {
  color: var(--text-mute, var(--text-3));
}
</style>
