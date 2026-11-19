/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!--
    全局 AI 入口：右下角一个悬浮球 + 一个抽屉。
    这一批之前，AI 助手只活在 `/ai` 这一个页面里 —— 用户在看学生档案时想知道
    "这个班成绩怎么样"，得先离开当前页面、走过去问、再走回来。而"一边看一边问"
    恰恰是这个功能唯一的用法。
  -->
  <div class="ai-dock">
    <transition name="ai-dock-fade">
      <!-- 抽屉开着时把球收起来：它就在抽屉底下（都在右下角），留着只会被盖住，
           还挡住抽屉的关闭按钮那一片。收起来还有个好处 —— 视觉上"球变成了面板"。 -->
      <el-button
        v-if="!onAiPage && !open"
        class="ai-dock__btn"
        type="primary"
        circle
        size="large"
        :aria-label="`打开 AI 助手（快捷键 ${HINT}）`"
        :title="`AI 助手（${HINT}）`"
        @click="open = true"
      >
        <el-icon><ChatDotRound /></el-icon>
      </el-button>
    </transition>

    <!-- ⚠️ `:modal="false"` 是这个功能成立的前提，不是样式偏好。
         "一边看一边问"是这个抽屉唯一的用法 —— 而默认的模态遮罩会把整页压暗，
         用户问"这页上的 403 是怎么算的"，抬头却读不清那页上的数字。
         Element Plus 在 modal=false 时仍会渲染一层拦截层（它挡点击，但不着色），
         所以这里再给它一个透明背景：**看得见、点不到**，不会误触页面上的按钮。 -->
    <el-drawer
      v-model="open"
      direction="rtl"
      :size="drawerSize"
      class="ai-drawer"
      :modal="false"
      modal-class="ai-drawer-mask"
      :append-to-body="true"
      destroy-on-close
      @opened="focusInput"
    >
      <template #header>
        <div class="ai-drawer__head">
          <!-- 「会话」和标题放一组（在左边），导出/清空/徽标在右边。
               它是个**导航**控件（换一场对话），不是对当前对话的操作 ——
               所以贴着标题走，视觉上也就分得开。
               附带好处：浮层从这儿**往右**展开（bottom-start）落在抽屉里；
               挂在右边那排工具上就只能往左展开，320/280 宽会伸出抽屉边界。 -->
          <div class="ai-drawer__left">
            <span class="ai-drawer__title">
              <el-icon><ChatDotRound /></el-icon> AI 助手
            </span>
            <AiSessionMenu compact placement="bottom-start" />
          </div>
          <!-- 与 `/ai` 页是**同一个会话**，所以这里也放导出/清空：
               换到抽屉里就少两个按钮，用户会以为"抽屉里的对话存不下来"。 -->
          <div class="ai-drawer__tools">
            <el-button v-if="messageCount" link size="small" @click="exportConversation">
              <el-icon><Download /></el-icon> 导出
            </el-button>
            <el-button v-if="messageCount" link size="small" @click="clearConversation">
              <el-icon><Delete /></el-icon> 清空
            </el-button>
            <el-tag :type="llmTag.type" size="small">{{ llmTag.text }}</el-tag>
          </div>
        </div>
      </template>

      <div
        class="ai-dock__resize"
        role="separator"
        aria-orientation="vertical"
        :aria-label="`调整 AI 助手宽度，当前 ${dockWidth} 像素`"
        :aria-valuemin="DOCK_MIN_WIDTH"
        :aria-valuemax="DOCK_MAX_WIDTH"
        :aria-valuenow="dockWidth"
        tabindex="0"
        title="拖动调整宽度，双击恢复默认"
        @pointerdown="startResize"
        @dblclick="resetWidth"
        @keydown="onResizeKeydown"
      ></div>
      <AiChatPanel v-if="sessionReady" compact />
      <div v-else-if="sessionState === 'loading'" class="ai-dock__state" role="status" aria-busy="true">
        <el-icon class="is-loading" aria-hidden="true"><Loading /></el-icon>
        <span>正在打开 AI 助手…</span>
      </div>
      <div v-else-if="sessionState === 'error'" class="ai-dock__state ai-dock__state--error" role="alert">
        <span class="ai-dock__state-title">AI 助手打开失败</span>
        <span class="ai-dock__state-desc">本地组件未能加载，可点击重新打开</span>
        <el-button size="small" type="primary" @click="retrySession">重新打开</el-button>
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
/**
 * 全局 AI 抽屉。
 *
 * ── 快捷键 ──────────────────────────────────────────────────────
 * `Ctrl+J` 与 `Alt+K` 都能开关。**不用 Ctrl+K**：那是命令面板的键，已经被占了
 * （见 components/CommandPalette.vue）。两个功能抢一个键，表现是"按下去随机开一个"，
 * 而且谁赢取决于监听器的注册顺序 —— 这类 bug 换台机器就复现不出来了。
 *
 * 只挂一个全局 keydown（不引第三方快捷键库）：本应用只有一个窗口，也只需要这一处。
 *
 * ── 与 `/ai` 页的关系 ───────────────────────────────────────────
 * 两边共用 chatSession 那一份状态，所以抽屉里问的话，切到 `/ai` 页还在（反之亦然）。
 * 已经在 `/ai` 页时按钮不显示、快捷键也不响应 —— 用户正看着整页的助手，
 * 再弹一个抽屉盖住右半边，纯属添乱。
 */
import { ref, computed, watch, watchEffect, nextTick, onMounted, onBeforeUnmount, defineAsyncComponent, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import { aiDockOpenRequest, aiDockPrefill } from '../../utils/ai/dockBus'
import {
  DOCK_DEFAULT_WIDTH,
  DOCK_MIN_WIDTH,
  DOCK_MAX_WIDTH,
  clampDockWidth,
  nextDockWidth,
  readDockWidth,
  writeDockWidth
} from '../../utils/dockWidth'

// 抽屉内部的会话列表/聊天面板依赖整套 chatSession；悬浮球本身不能把它们带进首屏。
const AiChatPanel = defineAsyncComponent(() => import('./AiChatPanel.vue'))
const AiSessionMenu = defineAsyncComponent(() => import('./AiSessionMenu.vue'))

const HINT = 'Ctrl+J'
const open = ref(false)
const sessionReady = ref(false)
const sessionModule = shallowRef(null)
const sessionState = ref('idle') // 'idle' | 'loading' | 'error'
const sessionError = ref('')
const messageCount = ref(0)
const llmTag = ref({ type: 'info', text: '' })
const dockWidth = ref(readDockWidth())
const viewportWidth = ref(typeof window === 'undefined' ? 1366 : window.innerWidth)
let stopSessionSync = () => {}
let resizeStartX = 0
let resizeStartWidth = DOCK_DEFAULT_WIDTH
let resizing = false
/** 待填进输入框的文本（「最后一厘米」3.1：首页一句话记谈话）；会话就绪前先存着。 */
let pendingPrefill = ''
const onViewportResize = () => { viewportWidth.value = window.innerWidth }
const route = useRoute()

const onAiPage = computed(() => route.path === '/ai')
const drawerSize = computed(() => {
  const width = clampDockWidth(dockWidth.value)
  if (viewportWidth.value < 760) {
    return `${Math.max(280, Math.min(Math.round(viewportWidth.value * 0.92), width))}px`
  }
  return `${width}px`
})

watch(dockWidth, (width) => {
  const safe = clampDockWidth(width)
  if (safe !== width) dockWidth.value = safe
  else writeDockWidth(safe)
})

// 走进 `/ai` 页时把抽屉收起来。不这么做的话，抽屉是 teleport 到 body 的，
// 换路由不会关它 —— 用户会在整页助手旁边再多一个左半边一样的抽屉，
// 同一场会话并排显示两遍。藏按钮只解决了"从 /ai 页点开"，解决不了"开着抽屉走到 /ai"。
watch(onAiPage, (v) => { if (v) open.value = false })

/**
 * 外部要把抽屉叫起来（目前只有一处：选中文本浮层点了按钮）。
 *
 * 走 `dockBus.aiDockOpenRequest` 这个计数器，而不是让调用方去够 `open` 这个
 * ref —— `open` 是本组件的**局部**状态，外面拿不到；而这个抽屉在 `/ai` 页是
 * **不挂**的（那一页已经是整页助手），所以调用方也不能假定它一定在。轻量 bus
 * 不依赖 chatSession，避免首屏为了一个整数把整套问答引擎拉进来。
 *
 * `onAiPage` 时不响应：那一页本来就摆着完整的面板，再滑出一个左半边一样的抽屉，
 * 同一条问答会并排出现两遍。此时 `askSelected` 已经填好输入框并发出去，
 * 用户在整页面板上直接就能看到 —— 不需要也不该再弹一层。
 */
async function ensureSession() {
  if (sessionModule.value) return sessionModule.value
  if (sessionState.value === 'loading') return null
  sessionState.value = 'loading'
  sessionError.value = ''
  try {
    const mod = await import('../../utils/ai/chatSession')
    // 抽屉先恢复上一次会话，再挂 AiChatPanel：只 import 不 init 的话，
    // 面板首次挂载前抽屉已经显示空态，用户会以为历史没了（记录其实在会话菜单里）。
    await mod.initSession?.()
    sessionModule.value = mod
    // 头部只需要两个轻量投影；避免在模板里直接触碰动态模块中的嵌套 ref。
    stopSessionSync()
    stopSessionSync = watchEffect(() => {
      messageCount.value = mod.messages.value.length
      llmTag.value = mod.llmTag.value
    })
    sessionReady.value = true
    sessionState.value = 'idle'
    return mod
  } catch (e) {
    // 界面给可读错误，具体原因只进控制台：chunk 名或底层堆栈对老师没有帮助。
    sessionState.value = 'error'
    sessionError.value = (e && e.message) || String(e)
    console.warn('[AI 抽屉] 会话模块加载失败：', e)
    return null
  }
}

function retrySession() {
  ensureSession()
}

// 首次加载完成后（而不是抽屉动画刚结束）再聚焦：此时输入框才真的渲染出来。
watch(sessionReady, (ready) => {
  if (ready) nextTick(() => { applyPendingPrefill(); focusInput() })
})

watch(open, (v) => { if (v) ensureSession() })
watch(aiDockOpenRequest, () => {
  pendingPrefill = String(aiDockPrefill.value || '')
  if (!onAiPage.value) {
    open.value = true
    ensureSession().then(() => { nextTick(applyPendingPrefill) })
  }
})

/** 抽屉头部操作同样等会话模块按需加载。 */
async function exportConversation() {
  const mod = await ensureSession()
  return mod?.exportConversation?.()
}

async function clearConversation() {
  const mod = await ensureSession()
  return mod?.clearConversation?.()
}

/**
 * 打开后把光标放进输入框。
 * 快捷键开场的人下一步一定是打字，不聚焦的话他得先点一下输入框 —— 而面板刚滑出
 * 那 300ms 里他会以为"按了没反应"，接着再按一次 Ctrl+J，把刚开的抽屉又关掉。
 */
function focusInput() {
  document.querySelector('.ai-drawer textarea')?.focus()
}

/**
 * 把 dockBus 的预填文本写进输入框（「最后一厘米」3.1：首页「记谈话」直达）。
 *
 * 会话模块是动态加载的：输入框可能还没渲染，此时**不清空** pendingPrefill，
 * 等 sessionReady 那一下再写（见上面的 watch）。inputText 由 chatSession 导出，
 * 这里是同一个 ref —— 用户看到光标在预填模板末尾，接着补名字即可。
 */
function applyPendingPrefill() {
  if (!pendingPrefill) return
  const mod = sessionModule.value
  if (!mod || !mod.inputText) return
  mod.inputText.value = pendingPrefill
  pendingPrefill = ''
  nextTick(() => focusInput())
}

function startResize (event) {
  if (event.button !== 0 || viewportWidth.value < 760) return
  event.preventDefault()
  resizing = true
  resizeStartX = event.clientX
  resizeStartWidth = dockWidth.value
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
  window.addEventListener('pointermove', onResizeMove)
  window.addEventListener('pointerup', stopResize, { once: true })
}

function onResizeMove (event) {
  if (!resizing) return
  dockWidth.value = clampDockWidth(resizeStartWidth + resizeStartX - event.clientX)
}

function stopResize () {
  resizing = false
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
  window.removeEventListener('pointermove', onResizeMove)
}

function resetWidth () {
  dockWidth.value = DOCK_DEFAULT_WIDTH
}

function onResizeKeydown (event) {
  const next = nextDockWidth(dockWidth.value, event.key)
  if (next === dockWidth.value && !['Home', 'End'].includes(event.key)) return
  event.preventDefault()
  dockWidth.value = next
}

function onKeydown(e) {
  const hit = ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'j' || e.key === 'J'))
    || (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'k' || e.key === 'K'))
  if (!hit) return
  // 命令面板开着时让路：它是个全屏浮层，此时再开抽屉会叠成两层模态
  if (document.querySelector('.command-palette')) return
  e.preventDefault()
  if (onAiPage.value) return
  open.value = !open.value
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onMounted(() => window.addEventListener('resize', onViewportResize))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', onViewportResize)
  stopResize()
  stopSessionSync()
})
</script>

<style scoped>
.ai-dock__btn {
  position: fixed; right: 24px; bottom: 24px; z-index: 1500;
  width: 52px; height: 52px; font-size: 22px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
}
.ai-dock__btn:hover { transform: translateY(-2px); }
.ai-dock-fade-enter-active, .ai-dock-fade-leave-active { transition: opacity 0.2s var(--ease), transform 0.2s var(--ease); }
.ai-dock-fade-enter-from, .ai-dock-fade-leave-to { opacity: 0; transform: scale(0.8); }

.ai-drawer__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; flex-wrap: wrap; }
.ai-drawer__left { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }
.ai-drawer__title { display: inline-flex; align-items: center; gap: 6px; font-size: 15px; font-weight: 600; color: var(--text-1); white-space: nowrap; }
/* 抽屉只有 440px，而右边这一排有三个东西（导出/清空/模型徽标）。
   默认 `nowrap` 时挤不下就直接顶出去（徽标被裁掉半截），所以让它换行，
   并靠右对齐 —— 换行后的第二行仍然贴着右边，看起来还是"这一组按钮"。 */
.ai-drawer__tools { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
.ai-dock__resize {
  position: absolute;
  z-index: 8;
  inset: 0 auto 0 0;
  width: 10px;
  cursor: col-resize;
  touch-action: none;
}
.ai-dock__resize::after {
  content: "";
  position: absolute;
  top: 18%;
  bottom: 18%;
  left: 3px;
  width: 2px;
  border-radius: var(--r-pill);
  background: var(--accent-line);
  opacity: 0;
  transition: opacity var(--dur-fast) var(--ease);
}
.ai-dock__resize:hover::after,
.ai-dock__resize:focus-visible::after {
  opacity: 1;
}
.ai-dock__resize:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.ai-dock__state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 32px 24px;
  font-size: 13.5px;
  color: var(--text-2, #555);
}
.ai-dock__state--error { color: var(--danger-ink, #b33431); }
.ai-dock__state-title { font-weight: 600; }
.ai-dock__state-desc { font-size: 12.5px; color: var(--text-3, #888); }
@media (max-width: 759px) {
  .ai-dock__resize { display: none; }
}
</style>

<style>
/* 抽屉把 body 的留白去掉，让面板自己撑满 —— scoped 到不了 el-drawer 的
   内部节点（它 append 到 body），所以这一段不加 scoped。选择器带上 .ai-drawer
   这个自有类名，避免殃及其它抽屉。 */
.ai-drawer .el-drawer__body { position: relative; padding: 0; display: flex; flex-direction: column; overflow: hidden; }
.ai-drawer .el-drawer__header { margin-bottom: 0; padding: 14px 16px; border-bottom: 1px solid var(--line); }

/* 透明拦截层：不着色（页面要能读），但仍然吃点击（页面按钮不该被误触）。
   学生档案抽屉走的是另一条路（pointer-events:none，点外面就关），
   那个抽屉是"专注看一个人"，关掉是自然的；这个抽屉是"边看边问"，
   一次误点就把问答窗口关了才叫烦。 */
.ai-drawer-mask { background: transparent; }
</style>
