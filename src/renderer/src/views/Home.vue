/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="home-view">
    <!-- 晨间卡片（2.3.4）：问候 + 每日名言 + 日期合一。
         左 accent 大日期色块，右边问候与名言；不再单独放大标题和引用号。 -->
    <div class="home-top">
      <div class="home-top__date">
        <span class="home-top__date-day">{{ dateParts.day }}</span>
        <span class="home-top__date-meta">{{ dateParts.meta }}</span>
      </div>
      <div class="home-top__main">
        <p class="home-greet">{{ greeting }}</p>
        <p class="home-quote__text">{{ dailyQuote.text }}</p>
        <p class="home-quote__by">—— {{ dailyQuote.by }}</p>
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

    <!-- 豆包式双栏工作台：
         左栏 = 会话列表（条状常驻，新对话 / 搜索 / 切换 / 删除）；
         右栏 = 两态：默认「今日状态」概览（紧凑），点会话或 AI 入口才切到大聊天窗。 -->
    <section class="ws-body">
      <!-- 左栏：会话列表（豆包式条状） -->
      <aside class="conv-rail">
        <button class="conv-new" @click="openChat()">
          <el-icon><Plus /></el-icon>
          <span>新对话</span>
        </button>

        <el-input
          v-model="sessionQuery"
          class="conv-search"
          size="small"
          placeholder="搜索会话…"
          clearable
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>

        <div class="conv-list">
          <button
            v-for="c in convItems"
            :key="c.id"
            class="conv-item"
            :class="{ 'is-active': c.id === activeSessionId }"
            @click="openChat(c.id)"
          >
            <span class="conv-item__title">{{ c.title }}</span>
            <span class="conv-item__preview">{{ c.preview }}</span>
            <span class="conv-item__meta">
              <span class="conv-item__time">{{ fmtTime(c.updatedAt) }}</span>
              <span v-if="c.count" class="conv-item__count">{{ c.count }} 条</span>
            </span>
            <span class="conv-item__del" v-activate @click.stop="confirmDelete(c)">
              <el-icon><Delete /></el-icon>
            </span>
          </button>

          <div v-if="!convItems.length" class="conv-empty">
            {{ sessionQuery.trim() ? '没有匹配的会话' : '还没有对话，点「新对话」开始' }}
          </div>
        </div>
      </aside>

      <!-- 右栏：概览态 / 聊天态 -->
      <div class="ws-main">
        <!-- 聊天态：豆包式聊天窗撑满右栏 -->
        <template v-if="chatOpen">
          <div class="ws-chat-top">
            <button class="ws-back" @click="chatOpen = false">
              <el-icon><ArrowLeft /></el-icon> 工作台
            </button>
            <span class="ws-chat-title">{{ activeTitle }}</span>
            <button class="ws-export" @click="exportConversation()">
              <el-icon><Download /></el-icon> 导出对话
            </button>
          </div>
          <div class="ws-chat-panel">
            <AiChatPanel />
          </div>
        </template>

        <!-- 概览态：数据大屏（状态卡 + 图表网格 + 快速记录） -->
        <template v-else>
          <div class="ws-overview">
            <div class="ws-overview__head">
              <span class="ws-overview__title">工作台</span>
              <button class="ws-ai-entry" @click="openChat()">
                <el-icon><MagicStick /></el-icon> AI 助手
              </button>
            </div>

            <!-- 一横条 AI 输入框（K3）：首页只留这一条，提交即在右侧抽屉里问答 -->
            <AiPromptBar />

            <div class="ws-cards">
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
                  <span class="ws-cap__label">预警</span>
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
            </div>

            <BigScreenGrid
              :trend="trend"
              :rose="rose"
              :rose-focus-total="roseFocusTotal"
              :alert-dist="alertDist"
              :alert-total="alertTotal"
              :alert-critical-total="alertCriticalTotal"
              :closure="closure"
              :has-any-data="hasAnyData"
            />

            <div class="ws-quick-row">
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
          </div>
        </template>
      </div>
    </section>

    <!-- 工作总结生成面板（1.3）：必须待在这个 .home-view **里面** ——
         路由视图须保持单根（tests/singleRootViews.test.js），它自己 teleport 到 body。 -->
    <WorkSummaryPanel v-model="workSummaryVisible" />
  </div>
</template>

<script setup>
/**
 * 工作台 —— 豆包式双栏首页（用户拍板方向）。
 *
 * 设计口径：
 *   · 左栏 = 会话列表（条状常驻）：新对话 / 搜索 / 切换 / 删除，数据来自 chatSession
 *     （sessionList 排序口径与聊天页一致，不会出现"列表和点进去对不上"）。
 *   · 右栏两态：默认「今日状态」概览（紧凑三卡 + 快速记录，信息以状态词呈现）；
 *     点会话 / 「AI 助手」入口才切到大聊天窗（聊天或查看历史记录时才变大）。
 * 所有统计口径仍在 composables/useDashboard.js（可单测），本组件只负责摆版面。
 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { generateDemoData, clearDemoData, hasDemoData } from '../utils/demo'
import { useDashboard } from '../utils/useDashboard'
import { useBigScreen } from '../utils/useBigScreen'
import { quoteOf } from '../utils/quotes'
import { tickDependency } from '../utils/nowTick'
import { managedClasses } from '../utils/classList'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import WorkSummaryPanel from '../components/work/WorkSummaryPanel.vue'
import AiChatPanel from '../components/ai/AiChatPanel.vue'
import AiPromptBar from '../components/home/AiPromptBar.vue'
import BigScreenGrid from '../components/home/BigScreenGrid.vue'
import { exportConversation } from '../utils/ai/chatSession'
import {
  sessionList, activeSessionId, newSession, openSession, deleteSession,
  searchSessions, activeTitle
} from '../utils/ai/chatSession'

const store = useAppStore()
const router = useRouter()
const workSummaryVisible = ref(false)

/** 右栏形态：false = 今日状态概览；true = 大聊天窗 */
const chatOpen = ref(false)
/** 左栏会话搜索关键词 */
const sessionQuery = ref('')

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
  riskAlerts,
  gapAlerts,
  overdueCount,
  todayTasks
} = useDashboard(store)

/** 每日一句（2.3.2）：按日期轮换，同一天固定同一句（见 utils/quotes.js） */
const dailyQuote = computed(() => {
  tickDependency()
  return quoteOf()
})

/** 晨间卡片日期：左色块大日期（日）+ 元信息（年月 · 星期） */
const dateParts = computed(() => {
  tickDependency()
  const d = new Date()
  const weekdays = ['日', '一', '二', '三', '四', '五', '六']
  return {
    day: String(d.getDate()).padStart(2, '0'),
    meta: `${d.getFullYear()}年${d.getMonth() + 1}月 · 星期${weekdays[d.getDay()]}`
  }
})

/** 数据大屏图表数据（趋势/玫瑰/预警来源/闭环三环，口径见 utils/useBigScreen） */
const {
  trend,
  rose,
  roseFocusTotal,
  alertDist,
  alertTotal,
  alertCriticalTotal,
  closure,
  hasAnyData
} = useBigScreen(store)

/** 今日待办的状态词：无待办 / N 项逾期 / N 项·无逾期 */
const todoText = computed(() => {
  if (!todayTasks.value.length) return '今日无待办'
  return overdueCount.value > 0
    ? `${overdueCount.value} 项逾期需处理`
    : `${todayTasks.value.length} 项 · 无逾期`
})

/**
 * 预警状态词（J3）：风险与数据缺口分开 —— 名单刚导入、什么都没录时，
 * 旧写法会显示"240 条·高 N 条"（那全是"还没有记录"的数据缺口），
 * 看起来像 240 个学生出了问题。现在拆成「风险 N · 高 M · 缺口 K」。
 */
const alertText = computed(() => {
  const risk = riskAlerts.value
  const gap = gapAlerts.value.length
  if (!risk.length && !gap) return '暂无预警'
  const critical = risk.filter(a => a.severity === 'critical').length
  const parts = []
  if (risk.length) parts.push(`风险 ${risk.length}${critical > 0 ? ` · 高 ${critical}` : ''}`)
  if (gap) parts.push(`缺口 ${gap}`)
  return parts.join(' · ')
})

/** 班级的状态词 */
const classText = computed(() => (
  myClasses.value.length ? `${myClasses.value.length} 个班` : '尚未登记班级'
))

/** 摘要截断（列表第二行，不读全文） */
function clipPreview(text, max = 30) {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

/** 条状列表：会话元信息（排序口径与 sessionList 一致）+ 最后一条**用户**消息摘要
    （AI 回答常是结构化对象，不适合当摘要；取最后一条 user 消息最像豆包的列表行） */
const convItems = computed(() => {
  const list = sessionQuery.value.trim()
    ? searchSessions(sessionQuery.value.trim())
    : sessionList.value
  const raw = Array.isArray(store.conversations) ? store.conversations : []
  return list.map(m => {
    const s = raw.find(x => x && String(x.id) === String(m.id))
    const msgs = s && Array.isArray(s.messages) ? s.messages : []
    const lastUser = [...msgs].reverse().find(x => x && x.role === 'user')
    const lastText = lastUser && typeof lastUser.content === 'string' ? lastUser.content : ''
    return {
      ...m,
      preview: lastText.trim() ? `问 ${clipPreview(lastText)}` : '新对话，说点什么开始'
    }
  })
})

/** 时间：今天显示时分，昨天显示「昨天」，更早显示日期 */
function fmtTime(t) {
  if (!t) return ''
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (d.toDateString() === now.toDateString()) return hm
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return '昨天'
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
}

/** 进入聊天态：无 id = 新建会话；有 id = 打开历史会话（查看聊天记录） */
function openChat(id) {
  chatOpen.value = true
  if (!id) newSession()
  else openSession(id)
}

/** 删除会话（含二次确认） */
async function confirmDelete(c) {
  try {
    await ElMessageBox.confirm(
      `确定删除对话「${c.title}」吗？删除后不可恢复。`,
      '删除对话',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
    deleteSession(c.id)
  } catch (_) {}
}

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
  align-items: center;
  gap: 16px;
  padding: 16px 20px;
  margin-bottom: 18px;
  background: linear-gradient(135deg, var(--card, #ffffff), var(--card-2, #fafafa));
  border: 1px solid var(--line-2);
  border-radius: 16px;
  box-shadow: 0 4px 18px rgba(30, 41, 59, 0.05);
  flex-wrap: wrap;
}
/* 左 accent 大日期色块 */
.home-top__date {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 72px;
  padding: 10px 14px;
  border-radius: 14px;
  background: linear-gradient(160deg, var(--accent, #6B8AFF), #38bdf8);
  color: #fff;
  line-height: 1.1;
}
.home-top__date-day {
  font-size: 30px;
  font-weight: 800;
  letter-spacing: 1px;
}
.home-top__date-meta {
  margin-top: 4px;
  font-size: 11px;
  opacity: 0.92;
  white-space: nowrap;
}
/* 右边：问候 + 每日名言 */
.home-top__main {
  flex: 1 1 320px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.home-greet {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  margin: 0;
}
.home-quote__text {
  font-size: 14px;
  color: var(--text-2);
  margin: 0;
  line-height: 1.6;
}
.home-quote__by {
  font-size: 12px;
  color: var(--text-3);
  margin: 0;
  white-space: nowrap;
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

/* ===== 豆包式双栏 ===== */
.ws-body {
  display: flex;
  gap: 16px;
  min-height: calc(100vh - 300px);
  align-items: stretch;
}

/* ---- 左栏：会话列表 ---- */
.conv-rail {
  width: 258px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: var(--r-lg, 20px);
  background: color-mix(in srgb, var(--card) 92%, transparent);
  border: 1px solid color-mix(in srgb, var(--line-2) 75%, transparent);
  backdrop-filter: blur(14px);
  box-shadow: 0 14px 40px rgba(16, 88, 180, 0.08);
}
.conv-new {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  padding: 10px 12px;
  border: none;
  border-radius: 12px;
  cursor: pointer;
  font-size: 13.5px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(120deg, var(--accent, #6B8AFF), #38bdf8);
  box-shadow: 0 8px 20px rgba(22, 119, 255, 0.28);
  transition: transform .16s ease, box-shadow .16s ease, filter .16s ease;
}
.conv-new:hover {
  transform: translateY(-1px);
  filter: brightness(1.06);
  box-shadow: 0 10px 24px rgba(22, 119, 255, 0.34);
}
.conv-search :deep(.el-input__wrapper) {
  border-radius: 10px;
  background: color-mix(in srgb, var(--bg) 70%, transparent);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--line-2) 70%, transparent) inset;
}
.conv-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-right: 2px;
}
.conv-item {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 10px 12px;
  border: none;
  border-radius: 11px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background .15s ease;
}
.conv-item:hover {
  background: color-mix(in srgb, var(--accent-soft) 40%, transparent);
}
.conv-item.is-active {
  background: color-mix(in srgb, var(--accent-soft) 62%, transparent);
  box-shadow: inset 3px 0 0 var(--accent, #6B8AFF);
}
.conv-item__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding-right: 18px;
}
.conv-item__preview {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.conv-item__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}
.conv-item__time {
  font-size: 11px;
  color: var(--text-mute, #9ca3af);
}
.conv-item__count {
  font-size: 11px;
  color: var(--text-mute, #9ca3af);
}
.conv-item__del {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  color: var(--text-3);
  opacity: 0;
  transition: opacity .15s ease, background .15s ease, color .15s ease;
}
.conv-item:hover .conv-item__del { opacity: 1; }
.conv-item__del:hover {
  background: color-mix(in srgb, #f56c6c 16%, transparent);
  color: #f56c6c;
}
.conv-empty {
  padding: 26px 10px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-3);
  line-height: 1.7;
}

/* ---- 右栏 ---- */
.ws-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  border-radius: var(--r-lg, 20px);
  background: linear-gradient(
    165deg,
    color-mix(in srgb, var(--accent-soft) 40%, var(--bg)),
    var(--bg) 82%
  );
  border: 1px solid color-mix(in srgb, var(--line-2) 80%, transparent);
  box-shadow: 0 18px 50px rgba(16, 88, 180, 0.10);
  padding: 20px;
}

/* 聊天态 */
.ws-chat-top {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.ws-export {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  border: 1px solid color-mix(in srgb, var(--line-2) 75%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--card) 85%, transparent);
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: color .15s ease, border-color .15s ease;
}
.ws-export:hover {
  color: var(--accent, #6B8AFF);
  border-color: var(--accent-line, rgba(107,138,255,.5));
}
.ws-back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  border: 1px solid color-mix(in srgb, var(--line-2) 75%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--card) 85%, transparent);
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: color .15s ease, border-color .15s ease;
}
.ws-back:hover {
  color: var(--accent, #6B8AFF);
  border-color: var(--accent-line, rgba(107,138,255,.5));
}
.ws-chat-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.ws-chat-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  overflow: hidden;
  background: color-mix(in srgb, var(--card) 88%, transparent);
  backdrop-filter: blur(16px);
  border: 1px solid color-mix(in srgb, var(--line-2) 70%, transparent);
  box-shadow: 0 16px 44px rgba(16, 88, 180, 0.14);
}
.ws-chat-panel :deep(.ai-panel) {
  flex: 1;
  min-height: 0;
}

/* 概览态（数据大屏） */
.ws-overview {
  display: flex;
  flex-direction: column;
  gap: 14px;
  height: 100%;
  overflow-y: auto;
  padding-right: 2px;
}
.ws-overview__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
}
.ws-overview__title {
  font-size: 15px;
  font-weight: 800;
  letter-spacing: .5px;
  color: var(--text-1);
}
.ws-ai-entry {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border: none;
  border-radius: 999px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 700;
  color: var(--accent, #6B8AFF);
  background: color-mix(in srgb, var(--accent-soft) 70%, transparent);
  border: 1px solid var(--accent-line, rgba(107,138,255,.4));
  transition: transform .16s ease, box-shadow .16s ease, filter .16s ease;
}
.ws-ai-entry:hover {
  transform: translateY(-1px);
  filter: brightness(1.04);
  box-shadow: 0 10px 22px rgba(22, 119, 255, 0.20);
}
.ws-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  flex-shrink: 0;
}
.ws-cap {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 14px;
  border-radius: 14px;
  /* 渐变描边：双背景，border-box 画蓝青渐变边框 */
  border: 1px solid transparent;
  background:
    linear-gradient(160deg, rgba(255,255,255,.92), rgba(240,249,255,.86)) padding-box,
    linear-gradient(135deg, rgba(79,140,255,.55), rgba(34,211,238,.4)) border-box;
  backdrop-filter: blur(12px);
  cursor: pointer;
  text-align: left;
  transition: transform .18s ease, box-shadow .18s ease, filter .18s ease;
}
.ws-cap:hover {
  transform: translateY(-2px);
  filter: brightness(1.02);
  box-shadow: 0 14px 30px -8px rgba(37, 99, 235, 0.32);
}
.ws-cap__icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(150deg, rgba(79,140,255,.16), rgba(34,211,238,.14));
  color: var(--accent, #4F8CFF);
  font-size: 18px;
  flex-shrink: 0;
  transition: transform .22s ease, box-shadow .22s ease;
}
.ws-cap:hover .ws-cap__icon {
  transform: scale(1.14) rotate(-4deg);
  box-shadow: 0 0 16px rgba(79, 140, 255, 0.35);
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

/* 快速记录 */
.ws-quick-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  flex-shrink: 0;
}
.ws-quick__btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 12px 6px;
  border-radius: 12px;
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
