/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <section v-if="visible" class="demo-tour" aria-label="演示数据演练清单">
    <header class="demo-tour__head">
      <div>
        <h2>2 分钟演练清单</h2>
        <p>按顺序点一遍，就能看到这套工作台的主要用处 · {{ progress.done }}/{{ progress.total }}</p>
      </div>
      <button
        type="button"
        class="demo-tour__close"
        aria-label="关闭演练清单"
        title="关闭演练清单"
        @click="close"
      >
        <el-icon><Close /></el-icon>
      </button>
    </header>

    <ol class="demo-tour__list">
      <li v-for="step in steps" :key="step.id">
        <button
          type="button"
          class="demo-tour__item"
          :class="{ 'is-done': isDone(step.id) }"
          @click="activate(step)"
        >
          <span class="demo-tour__check" aria-hidden="true">
            <el-icon v-if="isDone(step.id)"><Check /></el-icon>
          </span>
          <span class="demo-tour__icon" aria-hidden="true">
            <el-icon><component :is="step.icon" /></el-icon>
          </span>
          <span class="demo-tour__body">
            <span class="demo-tour__title">{{ step.title }}</span>
            <span class="demo-tour__desc">{{ step.desc }}</span>
          </span>
          <span class="demo-tour__go" aria-hidden="true">›</span>
        </button>
      </li>
    </ol>
  </section>
</template>

<script setup>
/**
 * 演示数据的首次演练路径。
 *
 * 只记录“用户点过哪一步”，不锁定任何功能；已完成的步骤仍可再次打开。
 * 关闭状态和步骤都放在 settings.demoGuide，清除演示数据时随整套沙箱一起删除。
 */
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../../stores/appStore'
import { hasDemoData } from '../../utils/demoState'
import {
  completeDemoGuideStep,
  demoGuideOf,
  demoGuideProgress,
  dismissDemoGuide,
  openDemoGuide
} from '../../utils/demoGuide'
import { clearDemoWorkspace } from '../../utils/demoWorkspaceFlow'

const DEMO_QUESTION = '本月哪些学生需要重点关注？'
const STEP_IDS = ['student', 'tasks', 'risk', 'ai', 'summary', 'clear']

const emit = defineEmits(['summary'])
const router = useRouter()
const store = useAppStore()

const guide = computed(() => demoGuideOf(store.settings))
const visible = computed(() => hasDemoData(store) && !guide.value.dismissed)
const progress = computed(() => demoGuideProgress(store.settings, STEP_IDS))
const studentId = computed(() =>
  store.students.find(s => s.source === 'demo')?.id || store.students[0]?.id || ''
)

const steps = computed(() => [
  {
    id: 'student',
    title: '查看一名学生的完整画像',
    desc: '成绩、考勤、谈话、宿舍和预警集中在同一抽屉里。',
    icon: 'User',
    run: () => router.push({ path: '/students', query: studentId.value ? { profile: studentId.value } : {} })
  },
  {
    id: 'tasks',
    title: '查看本周任务和学期安排',
    desc: '看看周历、月历，以及从学期事项模板生成的日程。',
    icon: 'Calendar',
    run: () => router.push({ path: '/tasks' })
  },
  {
    id: 'risk',
    title: '查看学业预警',
    desc: '系统会按本机数据自动汇总需要优先处理的风险。',
    icon: 'Warning',
    run: () => router.push({ path: '/warnhelp' })
  },
  {
    id: 'ai',
    title: '问 AI：本月哪些学生需要重点关注？',
    desc: '即使还没安装本地大模型，也会先用本机数据给出规则回答。',
    icon: 'ChatLineSquare',
    run: () => router.push({ path: '/ai', query: { ask: DEMO_QUESTION } })
  },
  {
    id: 'summary',
    title: '生成一份工作总结',
    desc: '打开首页工作总结面板，试用自动汇总。',
    icon: 'Document',
    run: () => emit('summary')
  },
  {
    id: 'clear',
    title: '看完后清除演示数据',
    desc: '只删除演示记录，并恢复内置学期事项模板。',
    icon: 'Delete',
    run: () => clearDemoWorkspace(store)
  }
])

function isDone(id) {
  return guide.value.steps[id] === true
}

function saveSettings(next) {
  store.settings = next
  store.markDirty('settings')
}

function complete(id) {
  saveSettings(completeDemoGuideStep(store.settings, id))
}

function activate(step) {
  if (!step || step.id === 'clear') {
    return step?.run?.()
  }
  complete(step.id)
  return step.run()
}

function open() {
  saveSettings(openDemoGuide(store.settings))
}

function close() {
  saveSettings(dismissDemoGuide(store.settings))
}

defineExpose({ open })
</script>

<style scoped>
.demo-tour {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
  box-shadow: var(--sh-xs);
}

.demo-tour__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.demo-tour__head h2 {
  margin: 0;
  font-size: 15px;
  color: var(--text-1);
}

.demo-tour__head p {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--text-3);
}

.demo-tour__close {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}

.demo-tour__close:hover {
  background: var(--card-2);
  color: var(--text-2);
}

.demo-tour__list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.demo-tour__item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 58px;
  padding: 9px 10px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card-2);
  color: var(--text-1);
  text-align: left;
  cursor: pointer;
}

.demo-tour__item:hover {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

.demo-tour__item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.demo-tour__check {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border: 1px solid var(--line);
  border-radius: 50%;
  color: var(--accent-ink);
}

.is-done .demo-tour__check {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.demo-tour__icon {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--r-sm);
  color: var(--accent-ink);
  background: var(--accent-soft);
}

.demo-tour__body {
  min-width: 0;
  display: grid;
  gap: 2px;
}

.demo-tour__title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-1);
}

.demo-tour__desc {
  font-size: 12px;
  line-height: 1.4;
  color: var(--text-3);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.demo-tour__go {
  flex: 0 0 auto;
  color: var(--text-3);
  font-size: 18px;
}

@media (max-width: 900px) {
  .demo-tour__list {
    grid-template-columns: 1fr;
  }
}
</style>
