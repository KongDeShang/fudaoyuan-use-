/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="home-view">
    <!-- 顶部：问候 + 大标题「工作台」+ 日期 + 示例数据入口 -->
    <div class="home-top">
      <div class="home-top__text">
        <p class="home-greet">{{ greeting }}</p>
        <h1 class="home-title">工作台</h1>
        <p class="home-date">{{ todayDateStr }}</p>
      </div>
      <div class="home-top__actions">
        <el-button size="small" round @click="generateDemo">
          <el-icon><MagicStick /></el-icon> 生成示例数据
        </el-button>
        <el-button v-if="demoActive" size="small" round plain @click="clearDemo">
          <el-icon><Delete /></el-icon> 清除示例数据
        </el-button>
      </div>
    </div>

    <!-- 演示数据常驻标识：提醒"屏幕上的信息里有一部分是编的"。 -->
    <el-alert
      v-if="demoActive"
      class="demo-banner"
      type="warning"
      :closable="false"
      show-icon
      title="当前包含示例数据"
    >
      <span class="demo-banner__text">
        生成示例数据时写入的记录都带 <code>source: demo</code> 标记，它们会和你的真实记录混在一起统计。
        清理只删除这些示例记录，你自己录入的不受影响。
      </span>
      <el-button link type="primary" size="small" @click="clearDemo">立即清除示例数据</el-button>
    </el-alert>

    <!-- 首次使用引导：还没有学生档案时的上手入口。 -->
    <div v-if="store.students.length === 0" class="onboard-banner">
      <div class="onboard-text">
        <div class="onboard-title">还没有学生档案，三步把名单搬进来 👋</div>
        <div class="onboard-desc">
          先把学校与班级填好，下载模板照着填，再一次性导入 —— 几百人也不用一条一条敲。
        </div>
      </div>
      <div class="onboard-actions">
        <el-button @click="$router.push('/settings')">
          <el-icon><Setting /></el-icon> ① 填学校与班级
        </el-button>
        <el-button @click="downloadStudentTemplate">
          <el-icon><Download /></el-icon> ② 下载模板
        </el-button>
        <el-button type="primary" @click="openImportGuide">
          <el-icon><Upload /></el-icon> ③ 导入名单
        </el-button>
      </div>
    </div>

    <!-- 工作台主视觉（概念A：玻璃拟态 AI 中枢）：
         左侧 AI 对话是绝对主角；右侧一条极简「今日状态」栏，信息以状态词呈现，不堆数字。 -->
    <section class="ws-hero">
      <div class="ws-hero__bg">
        <span class="wg wg1"></span><span class="wg wg2"></span><div class="wgrid"></div>
      </div>

      <div class="ws-chat">
        <div class="ws-chat__head">
          <div class="ws-chat__badge">
            <el-icon><MagicStick /></el-icon>
            <span>AI 助手</span>
          </div>
          <el-button link size="small" class="ws-chat__export" @click="exportConversation()">
            <el-icon><Download /></el-icon> 导出对话
          </el-button>
        </div>
        <div class="ws-chat__panel">
          <AiChatPanel />
        </div>
      </div>

      <aside class="ws-rail">
        <div class="ws-rail__title">今日状态</div>
        <button class="ws-cap" @click="$router.push('/tasks')">
          <span class="ws-cap__icon"><el-icon><List /></el-icon></span>
          <span class="ws-cap__body">
            <span class="ws-cap__label">今日待办</span>
            <span class="ws-cap__sub">{{ todoText }}</span>
          </span>
        </button>
        <button class="ws-cap" @click="$router.push('/warnhelp')">
          <span class="ws-cap__icon"><el-icon><Warning /></el-icon></span>
          <span class="ws-cap__body">
            <span class="ws-cap__label">AI 预警</span>
            <span class="ws-cap__sub">{{ alertText }}</span>
          </span>
        </button>
        <button class="ws-cap" @click="$router.push('/students')">
          <span class="ws-cap__icon"><el-icon><User /></el-icon></span>
          <span class="ws-cap__body">
            <span class="ws-cap__label">我的班级</span>
            <span class="ws-cap__sub">{{ classText }}</span>
          </span>
        </button>

        <div class="ws-rail__divider"></div>
        <div class="ws-rail__title">快速记录</div>
        <div class="ws-quick">
          <button class="ws-quick__btn" @click="$router.push('/tasks')">
            <el-icon><List /></el-icon>新建任务
          </button>
          <button class="ws-quick__btn" @click="$router.push('/talks')">
            <el-icon><ChatDotRound /></el-icon>记谈话
          </button>
          <button class="ws-quick__btn" @click="$router.push('/students')">
            <el-icon><User /></el-icon>新增学生
          </button>
          <button class="ws-quick__btn" @click="workSummaryVisible = true">
            <el-icon><Document /></el-icon>工作总结
          </button>
        </div>
      </aside>
    </section>

    <!-- 工作总结生成面板（1.3）：必须待在这个 .home-view **里面** ——
         路由视图须保持单根（tests/singleRootViews.test.js），它自己 teleport 到 body。 -->
    <WorkSummaryPanel v-model="workSummaryVisible" />
  </div>
</template>

<script setup>
/**
 * 工作台 —— AI 主视觉的简约数据大屏（概念 A：玻璃拟态 AI 中枢）。
 *
 * 设计口径（用户拍板）：
 *   · 不再用卡片墙 + 数字标签；信息全部以"状态词"呈现，数字只作为短句的一部分。
 *   · 左侧 AI 对话是绝对主角，右侧一条极简「今日状态」栏（待办/预警/班级）＋快速记录。
 * 所有统计口径仍在 composables/useDashboard.js（可单测），本组件只负责摆版面。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { generateDemoData, clearDemoData, hasDemoData } from '../utils/demo'
import { useDashboard } from '../utils/useDashboard'
import { managedClasses } from '../utils/classList'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import WorkSummaryPanel from '../components/work/WorkSummaryPanel.vue'
import AiChatPanel from '../components/ai/AiChatPanel.vue'
import { exportConversation } from '../utils/ai/chatSession'

const store = useAppStore()
const router = useRouter()
const workSummaryVisible = ref(false)

/** 库里还有示例数据 → 显示常驻标识与「清除示例数据」入口（见 utils/demo.js 的标记约定） */
const demoActive = computed(() => hasDemoData(store))

/** 我的班级：设置里登记的 ∪ 学生表里出现过的（见 utils/classList.js） */
const myClasses = computed(() => managedClasses(store).map(c => ({ className: c.className, total: c.total })))

/** 空库引导第 ② 步：把学生名单模板存到下载目录。 */
function downloadStudentTemplate() {
  if (downloadSheetTemplate(DATA_SHEETS.students)) ElMessage.success('模板已下载，照表头填好后再回来导入')
}

/** 空库引导第 ③ 步：去学生名单页并把导入对话框直接打开（那边消费 ?import=1） */
function openImportGuide() {
  router.push({ path: '/students', query: { import: '1' } })
}

async function generateDemo() {
  try {
    await ElMessageBox.confirm(
      '将清空现有数据并生成 240 名学生、8 个班级的演示数据，确定继续吗？',
      '生成示例数据',
      { type: 'warning', confirmButtonText: '确定生成', cancelButtonText: '取消' }
    )
    const result = generateDemoData(store, { studentCount: 240 })
    const v = result.validation || {}
    const stats = v.stats || {}
    const base = `已生成 ${result.students} 名学生（8 个班级）、${result.scores} 条成绩`
    if (v.problems && v.problems.length) {
      ElMessage.warning(`${base}；自检发现 ${v.problems.length} 处异常，详见控制台`)
    } else {
      ElMessage.success(`${base} · 宿舍满员率 ${stats.dormFullRate ?? '-'}% · 混宿 ${stats.mixedDorms ?? 0} 间 · 多轮考试科目 ${stats.multiExamSubjects ?? 0} 门`)
    }
  } catch (_) {}
}

async function clearDemo() {
  try {
    await ElMessageBox.confirm(
      '将删除所有标记为「示例」的记录（学生档案及其关联记录），你自己录入的数据不会受影响。确定继续吗？',
      '清除示例数据',
      { type: 'warning', confirmButtonText: '确定清除', cancelButtonText: '取消' }
    )
    const { total } = clearDemoData(store)
    if (!total) {
      ElMessage.info('没有找到示例数据（可能已经清理过了）')
      return
    }
    ElMessage.success(`已清除 ${total} 条示例记录`)
  } catch (_) {}
}

const {
  greeting,
  todayDateStr,
  alerts,
  criticalCount,
  overdueCount,
  todayTasks
} = useDashboard(store)

/** 今日待办的状态词：无待办 / N 项逾期 / N 项·无逾期 */
const todoText = computed(() => {
  if (!todayTasks.value.length) return '今日无待办'
  return overdueCount.value > 0
    ? `${overdueCount.value} 项逾期需处理`
    : `${todayTasks.value.length} 项 · 无逾期`
})

/** AI 预警的状态词：暂无 / N 条·高 M 条 */
const alertText = computed(() => {
  if (!alerts.value.length) return '暂无预警'
  return criticalCount.value > 0
    ? `${alerts.value.length} 条 · 高 ${criticalCount.value}`
    : `${alerts.value.length} 条`
})

/** 班级的状态词 */
const classText = computed(() => (
  myClasses.value.length ? `${myClasses.value.length} 个班` : '尚未登记班级'
))

// App.vue 的外壳已经在 onMounted 里初始化过一次，这里必须带同样的守卫。
onMounted(() => {
  if (!store.dbReady) store.initStore()
})
</script>

<style scoped>
.home-view {
  max-width: 1400px;
  margin: 0 auto;
}

/* ===== 顶部 ===== */
.home-top {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 18px;
}
.home-greet {
  font-size: 13px;
  color: var(--text-3);
  margin: 0 0 2px;
}
.home-title {
  font-size: 28px;
  font-weight: 800;
  letter-spacing: 1px;
  margin: 0 0 4px;
  color: var(--text-1);
  background: linear-gradient(120deg, var(--accent, #6B8AFF), #38bdf8);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  width: fit-content;
}
.home-date {
  font-size: 13px;
  color: var(--text-3);
  margin: 0;
}
.home-top__actions {
  display: flex;
  gap: 8px;
}

.demo-banner { margin: 12px 0 0; }
.demo-banner__text { margin-right: 8px; }

/* 首次使用引导 */
.onboard-banner {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  flex-wrap: wrap;
  padding: 14px 20px; margin-bottom: 18px;
  background: linear-gradient(135deg, var(--accent-soft, rgba(107,138,255,0.12)), rgba(34,211,238,0.08));
  border: 1px solid var(--accent-line);
  border-radius: var(--r-sm, 10px);
}
.onboard-title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.onboard-desc { font-size: 13px; color: var(--text-3); margin-top: 4px; }
.onboard-actions { display: flex; gap: 8px; flex-wrap: wrap; }

/* ===== 主视觉：玻璃拟态 AI 中枢（概念 A） ===== */
.ws-hero {
  position: relative;
  display: flex;
  gap: 18px;
  margin-bottom: 20px;
  padding: 22px;
  border-radius: var(--r-lg, 22px);
  overflow: hidden;
  background: linear-gradient(
    165deg,
    color-mix(in srgb, var(--accent-soft) 55%, var(--bg)),
    var(--bg) 82%
  );
  border: 1px solid color-mix(in srgb, var(--line-2) 80%, transparent);
  box-shadow: 0 18px 50px rgba(16, 88, 180, 0.10);
}
.ws-hero__bg { position: absolute; inset: 0; pointer-events: none; }
.wg { position: absolute; border-radius: 50%; filter: blur(60px); opacity: .45; }
.wg1 { width: 420px; height: 420px; left: -6%; top: -12%; background: radial-gradient(circle, rgba(56,189,248,.5), transparent 70%); }
.wg2 { width: 500px; height: 500px; right: -4%; bottom: -18%; background: radial-gradient(circle, rgba(22,119,255,.4), transparent 70%); }
.wgrid {
  position: absolute; inset: 0; opacity: .5;
  background-image:
    linear-gradient(rgba(22,119,255,.06) 1px, transparent 1px),
    linear-gradient(90deg, rgba(22,119,255,.06) 1px, transparent 1px);
  background-size: 46px 46px;
  -webkit-mask-image: radial-gradient(75% 70% at 50% 40%, #000, transparent 86%);
  mask-image: radial-gradient(75% 70% at 50% 40%, #000, transparent 86%);
}

/* 左侧：AI 对话主视觉 */
.ws-chat {
  position: relative;
  z-index: 1;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.ws-chat__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.ws-chat__badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 700;
  color: var(--accent, #6B8AFF);
  background: color-mix(in srgb, var(--accent-soft) 70%, transparent);
  padding: 5px 12px;
  border-radius: 999px;
}
.ws-chat__export { font-size: 12.5px; }
/* 对话面板高度灵动：会话短时保持一块舒服的视窗（min），长了撑到上限就不再拉长
   （max），消息区在里面自己滚。写死一个值两头都不对 —— 短对话显空、长对话占屏。 */
.ws-chat__panel {
  min-height: 420px;
  max-height: calc(100vh - 300px);
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  overflow: hidden;
  background: color-mix(in srgb, var(--card) 88%, transparent);
  backdrop-filter: blur(16px);
  border: 1px solid color-mix(in srgb, var(--line-2) 70%, transparent);
  box-shadow: 0 16px 44px rgba(16, 88, 180, 0.14);
}
.ws-chat__panel :deep(.ai-panel) {
  flex: 1;
  min-height: 0;
}

/* 右侧：今日状态栏 */
.ws-rail {
  position: relative;
  z-index: 1;
  width: 250px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ws-rail__title {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 1px;
  color: var(--text-mute, #9ca3af);
  padding: 2px 4px;
}
.ws-cap {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 14px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--card) 86%, transparent);
  border: 1px solid color-mix(in srgb, var(--line-2) 75%, transparent);
  backdrop-filter: blur(12px);
  cursor: pointer;
  text-align: left;
  transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease;
}
.ws-cap:hover {
  transform: translateY(-2px);
  border-color: var(--accent-line, rgba(107,138,255,.5));
  box-shadow: 0 12px 28px rgba(16, 88, 180, 0.14);
}
.ws-cap__icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent-soft) 65%, transparent);
  color: var(--accent, #6B8AFF);
  font-size: 18px;
  flex-shrink: 0;
}
.ws-cap__body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.ws-cap__label {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text-1);
}
.ws-cap__sub {
  font-size: 12px;
  color: var(--text-3);
}
.ws-rail__divider {
  height: 1px;
  background: color-mix(in srgb, var(--line-2) 70%, transparent);
  margin: 4px 0;
}

/* 快速记录 */
.ws-quick {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.ws-quick__btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px 6px;
  border-radius: 11px;
  background: color-mix(in srgb, var(--card-2) 80%, transparent);
  border: 1px solid color-mix(in srgb, var(--line-2) 70%, transparent);
  color: var(--text-2);
  font-size: 12.5px;
  cursor: pointer;
  transition: color .16s ease, border-color .16s ease, background .16s ease;
}
.ws-quick__btn:hover {
  color: var(--accent, #6B8AFF);
  border-color: var(--accent-line, rgba(107,138,255,.5));
  background: color-mix(in srgb, var(--accent-soft) 60%, transparent);
}
</style>
