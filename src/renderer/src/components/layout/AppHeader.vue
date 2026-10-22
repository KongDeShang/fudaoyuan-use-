/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-header class="app-header" height="56px">
    <div class="header-left">
      <!-- 窄屏菜单按钮：侧栏在 768px 下收成抽屉，只有这个入口能把它重新打开 -->
      <el-button
        v-if="isMobile"
        ref="menuBtn"
        link
        class="header-menu-btn"
        aria-label="打开导航菜单"
        aria-controls="app-sidebar"
        :aria-expanded="mobileNavOpen"
        title="打开导航菜单"
        @click="openMobileNav"
      >
        <el-icon :size="18" aria-hidden="true"><Menu /></el-icon>
      </el-button>
      <el-button
        v-if="previousPagePath"
        link
        class="header-back-btn"
        :aria-label="`返回${previousPageLabel || '上一页'}`"
        :title="`返回${previousPageLabel || '上一页'}`"
        @click="goBackPage"
      >
        <el-icon :size="16" aria-hidden="true"><ArrowLeft /></el-icon>
        <span>返回</span>
      </el-button>
      <BrandMark
        class="header-brand-mark"
        size="xs"
        tint="linear-gradient(145deg,#1F4F7A,#2B7F78)"
      />
      <el-breadcrumb separator="/">
        <el-breadcrumb-item :to="{ path: '/home' }">首页</el-breadcrumb-item>
        <el-breadcrumb-item v-if="currentPageLabel">{{ currentPageLabel }}</el-breadcrumb-item>
      </el-breadcrumb>
      <WorkspaceScope />
      <!-- 批次七 7E：这一页的模块在政策库里有对应分类时，才出现这个入口 -->
      <PolicyRefLink />
    </div>
    <div class="header-right">
      <button
        v-if="demoActive"
        type="button"
        class="demo-pill"
        aria-label="当前包含演示数据，前往管理"
        title="当前包含演示数据，前往管理"
        @click="goDemoWorkspace"
      >
        演示
      </button>
      <!-- 使用指南：任何页面都能打开；不占侧栏 -->
      <el-button
        link
        class="header-icon-btn"
        aria-label="使用指南"
        title="使用指南"
        @click="router.push('/help')"
      >
        <el-icon :size="18" aria-hidden="true"><QuestionFilled /></el-icon>
      </el-button>
      <!-- 试用徽标（1.2）：试用中显示剩余天数，点击可转正/提前结束 -->
      <TrialBadge />
      <!-- 通知铃铛（P8）：本地扫描预警/体检生成，点击查看 → 可跳对应栏目 -->
      <el-popover
        placement="bottom-end"
        :width="360"
        trigger="click"
        popper-class="notify-popover"
      >
        <template #reference>
          <el-badge :value="badgeCount" :hidden="badgeCount === 0" :max="99" class="notify-badge">
            <!-- aria-label 必须用 : 绑定：写成静态属性时 Vue 不插值，读屏会把
                 「通知（未读 {{ badgeCount }} 条）」原样念出来 -->
            <el-button link class="header-icon-btn" :aria-label="`通知（未读 ${badgeCount} 条）`" title="通知">
              <el-icon :size="18" aria-hidden="true"><Bell /></el-icon>
            </el-button>
          </el-badge>
        </template>
        <div class="notify-panel">
          <div class="notify-panel__head">
            <span>
              通知
              <span v-if="badgeCount" class="notify-panel__new"> · {{ badgeCount }} 条未读</span>
              <span v-if="pendingTotal" class="notify-panel__pending"> · {{ pendingTotal }} 条待处理</span>
            </span>
            <div class="notify-panel__actions">
              <el-button link size="small" @click="onlyUnread = !onlyUnread">
                {{ onlyUnread ? '看全部' : '只看未读' }}
              </el-button>
              <el-button link size="small" :disabled="!badgeCount" @click="onAckAll">全部已读</el-button>
              <el-button v-if="readTotal" link size="small" @click="onClearRead">清空已读</el-button>
            </div>
          </div>
          <div class="notify-panel__list">
            <template v-if="items.length">
              <div
                v-for="n in items"
                :key="n.id"
                class="notify-item"
                :class="{ 'notify-item--unread': isUnread(n), 'notify-item--resolved': n.resolvedAt }"
                v-activate @click="onOpen(n)"
              >
                <el-icon :size="16" class="notify-item__icon" aria-hidden="true">
                  <component :is="iconOf(n.type)" />
                </el-icon>
                <div class="notify-item__body">
                  <div class="notify-item__titleline">
                    <span class="notify-item__title">{{ n.title }}</span>
                    <span v-if="n.resolvedAt" class="notify-item__state">已处理</span>
                    <span v-else-if="n.readAt" class="notify-item__state">已读待处理</span>
                  </div>
                  <div class="notify-item__desc">{{ n.body }}</div>
                  <div class="notify-item__time">{{ relTime(n.at) }}</div>
                </div>
                <el-button
                  v-if="!n.resolvedAt"
                  link
                  size="small"
                  class="notify-item__resolve"
                  @click.stop="onResolve(n)"
                >标记已处理</el-button>
                <!-- 「这一条是这次打开才变新的」那枚圆点。
                     这里原来写的是 `<el-icon><CircleFilled /></el-icon>` —— 而
                     @element-plus/icons-vue 里**没有**叫 CircleFilled 的图标（只有
                     CircleCheckFilled / CircleCloseFilled 这些带内容的），于是整枚
                     el-icon 什么都没画出来，还不报错、只在控制台留一句
                     "Failed to resolve component"。用一个自己画的点，就不必再赌
                     图标名存在：任何名字写错都只会在控制台悄悄消失。 -->
                <span v-if="isUnread(n)" class="notify-item__dot" aria-hidden="true" />
              </div>
            </template>
            <div v-else class="notify-empty">{{ onlyUnread ? '没有未读通知' : '暂无通知' }}</div>
          </div>
        </div>
      </el-popover>

      <el-dropdown @command="handleThemeChange">
        <!-- 只有图标没有文字，读屏拿到的是一个"按钮"但没有名字 —— 给 aria-label。
             名字里带上当前模式，否则"深浅色切换"看不出现在处于哪一种。 -->
        <el-button link class="header-icon-btn" :aria-label="`外观：${themeLabel}，点击切换`" :title="`外观：${themeLabel}`">
          <el-icon :size="18" aria-hidden="true"><component :is="isDark ? 'Moon' : 'Sunny'" /></el-icon>
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="light">浅色模式</el-dropdown-item>
            <el-dropdown-item command="dark">深色模式</el-dropdown-item>
            <el-dropdown-item command="system">跟随系统</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </el-header>
</template>

<script setup>
/**
 * 顶栏：面包屑 + 通知铃铛 + 深浅模式切换。
 *
 * 通知铃铛由 utils/notifyCenter.js 驱动：应用启动时（App.vue）扫一次本机数据
 * 生成预警/体检通知，数据有变化时 App.vue 重新扫描；这里只负责展示与跳转。
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getMenus } from '../../domains/registry'
import { visibleByTier } from '../../features/useFeature'
import { applyPref, watchSystem, useDarkState } from '../../utils/theme'
import { useAppStore } from '../../stores/appStore'
import { hasDemoData } from '../../utils/demoState'
import {
  listNotifications, unreadCount, pendingCount, readCount,
  markAllRead, markRead, markResolved, clearRead, onNotifyChange
} from '../../utils/notifyCenter'
import { previousPagePath } from '../../utils/navigationHistory'
import PolicyRefLink from '../policy/PolicyRefLink.vue'
import BrandMark from '../startup/BrandMark.vue'
import TrialBadge from './TrialBadge.vue'
import WorkspaceScope from './WorkspaceScope.vue'
import { useResponsiveNav } from './useResponsiveNav'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const menuBtn = ref(null)
const { isMobile, mobileNavOpen, openMobileNav } = useResponsiveNav()

// 抽屉关闭后把焦点还给菜单按钮：键盘用户不会再被留在已经消失的侧栏上。
watch(mobileNavOpen, (open, wasOpen) => {
  if (!open && wasOpen) nextTick(() => menuBtn.value?.focus?.())
})

const isDark = useDarkState()
let stopSystemWatch = null
onMounted(() => {
  stopSystemWatch = watchSystem()
})
onBeforeUnmount(() => stopSystemWatch?.())

const themeLabel = computed(() => (isDark.value ? '深色模式' : '浅色模式'))
const demoActive = computed(() => hasDemoData(store))

function goDemoWorkspace() {
  router.push('/home')
}

function pageLabelOf(path) {
  for (const group of getMenus({ allow: visibleByTier })) {
    for (const item of group.items) {
      if (item.path === path) return item.label
    }
  }
  return ''
}

const currentPageLabel = computed(() => pageLabelOf(route.path))
const previousPageLabel = computed(() => pageLabelOf(previousPagePath.value))

function goBackPage() {
  if (previousPagePath.value && route.path !== previousPagePath.value) {
    router.push(previousPagePath.value)
  }
}

// —— 通知 ——
// notifyCenter 的通知数组是**模块级普通数组**，不是响应式源。tick 是它在本组件里的
// 响应式影子：订阅它的变更（新命中 / 已读）后 bump，两个 computed 都读 tick。
// 两个都必须读：少读一个的表现是"点全部已读后角标没了，列表里的未读圆点还在"；
// 而一个都不接订阅的表现是"会话中新命中的预警永远不冒出来"。
const tick = ref(0)
const onlyUnread = ref(false)
const items = computed(() => (tick.value, listNotifications({ onlyUnread: onlyUnread.value })))
const badgeCount = computed(() => (tick.value, unreadCount()))
const pendingTotal = computed(() => (tick.value, pendingCount()))
const readTotal = computed(() => (tick.value, readCount()))

let stopNotifyWatch = null
onMounted(() => { stopNotifyWatch = onNotifyChange(() => { tick.value++ }) })
onBeforeUnmount(() => stopNotifyWatch?.())

/** 未读 = 还没看过，且没有处理完。已读待处理仍会留在列表里。 */
function isUnread (n) {
  return !n.readAt && !n.resolvedAt
}

function iconOf (type) {
  if (type === 'alert') return 'Warning'
  if (type === 'health') return 'FirstAidKit'
  // 采集到的新条目（批次八 · 10c）。用 Download 而不是 Bell：它与侧边栏里
  // 「信息采集」那个图标是同一个，用户扫一眼就知道这条通知说的是哪件事。
  if (type === 'feeds') return 'Download'
  return 'Bell'
}

function relTime (iso) {
  const diff = Date.now() - new Date(iso).getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} 小时前`
  const d = Math.floor(hr / 24)
  if (d < 30) return `${d} 天前`
  return new Date(iso).toLocaleDateString('zh-CN')
}

function onOpen (n) {
  // 点开只算"看过"，不算"处理完"：预警仍在时，列表里继续保留"已读待处理"。
  if (markRead(n.id)) tick.value++
  if (n.route) router.push(n.route)
}

function onAckAll () {
  markAllRead()
  tick.value++
}

/**
 * v2.8：**打开面板不再自动全部已读**。
 *
 * 旧行为让角标在用户只是瞄一眼时就清零，之后很容易忘记还有预警没处理。
 * 现在只有明确的「全部已读」才清角标；每条点开也只标记已读，处理/解除要单独点。
 */
function onResolve (n) {
  if (markResolved(n.id)) tick.value++
}

function onClearRead () {
  clearRead()
  tick.value++
}

function handleThemeChange(pref) {
  // applyPref 内部会把共享的深浅状态同步好，这里不需要再自己改
  applyPref(pref)
}
</script>

<style scoped>
/* 面包屑和「政策依据」入口排在一行：el-breadcrumb 自己是块级，
   不加 flex 的话入口会被挤到下一行去 */
.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

/* 窄屏菜单按钮：触控目标至少 44px（DESIGN.md），只在抽屉布局下渲染 */
.header-menu-btn {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: var(--r-xs, 6px);
}
.header-menu-btn:hover {
  background: var(--accent-soft, rgba(59, 91, 219, 0.08));
}

.header-back-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  color: var(--text-2, #555);
}
.header-back-btn:hover {
  color: var(--el-color-primary);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.demo-pill {
  flex: 0 0 auto;
  height: 24px;
  padding: 0 9px;
  border: 1px solid var(--warn-line);
  border-radius: var(--r-pill);
  background: var(--warn-soft);
  color: var(--warn-ink);
  font-size: 12px;
  font-weight: 700;
  line-height: 22px;
  cursor: pointer;
  transition: background var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease);
}

.demo-pill:hover {
  border-color: var(--warn-ink);
  background: color-mix(in srgb, var(--warn-soft) 72%, var(--card));
}

.demo-pill:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.notify-badge :deep(.el-badge__content) {
  border: none;
}

.notify-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 2px 10px;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
}
.notify-panel__actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }

.notify-panel__list {
  max-height: 380px;
  overflow-y: auto;
}

/* 「· 3 条新」：角标已经清了，这里用一句小字说清"本次打开期间标出来的是哪几条"，
   字号与字重比标题轻，不再抢眼 */
.notify-panel__new {
  font-size: 12px;
  font-weight: 400;
  color: var(--el-color-primary);
}
.notify-panel__pending { font-size: 12px; font-weight: 400; color: var(--text-3, #8a8a8a); }

.notify-item {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 6px;
  border-radius: 10px;
  cursor: pointer;
  border-bottom: 1px solid var(--line-2, #f0f0f0);
}
.notify-item:hover {
  background: var(--card-2);
}
.notify-item--resolved { opacity: 0.66; }
.notify-item--unread .notify-item__title {
  font-weight: 600;
}
.notify-item__icon {
  margin-top: 2px;
  color: var(--text-3, #8a8a8a);
}
.notify-item--unread .notify-item__icon {
  color: var(--el-color-primary);
}
.notify-item__body {
  flex: 1;
  min-width: 0;
}
.notify-item__title {
  font-size: 13px;
  color: var(--text-1, #1a1a1a);
}
.notify-item__titleline { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.notify-item__state {
  flex: none; padding: 1px 5px; border-radius: 999px;
  font-size: 10px; line-height: 1.5; color: var(--text-3, #8a8a8a);
  background: var(--card-2);
}
.notify-item--unread .notify-item__state { color: var(--warn-ink); background: var(--warn-soft); }
.notify-item__resolve { flex: none; margin-top: 2px; font-size: 12px; }
.notify-item__desc {
  font-size: 12px;
  color: var(--text-3, #8a8a8a);
  margin-top: 2px;
  line-height: 1.45;
}
.notify-item__time {
  font-size: 11px;
  color: var(--text-mute);
  margin-top: 3px;
}
.notify-item__dot {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--el-color-primary);
  margin-top: 6px;
}
.notify-empty {
  padding: 32px 0;
  text-align: center;
  color: var(--text-3, #8a8a8a);
  font-size: 13px;
}
</style>
