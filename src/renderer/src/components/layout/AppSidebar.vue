/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-aside id="app-sidebar" :width="width" class="app-aside" :class="{ collapsed: collapsed }">
    <!-- 使用者信息（侧边栏第一块；点它进设置改自己的信息）
         这里原先是一块程序名 logo，已整块删掉——完整理由见 styles/layout.css 里那段注释。
         回首页不用单独补按钮：侧边栏第一组「工作台」里就有「今日概览」。 -->
    <div v-show="!collapsed" class="user-brief">
      <div
        class="user-brief__main"
        role="link"
        aria-label="我的信息（在设置里修改）"
        title="在设置里修改我的信息"
        v-activate
        @click="go('/settings')"
      >
        <div class="user-brief__avatar">{{ userNameInitial }}</div>
        <div class="user-brief__info">
          <div class="user-brief__name">{{ displayName }}</div>
          <div v-if="identityMeta" class="user-brief__meta">{{ identityMeta }}</div>
          <div v-if="contextSummary" class="user-brief__classes">{{ contextSummary }}</div>
        </div>
      </div>
    </div>
    <div v-show="collapsed" class="user-brief user-brief--mini" :title="displayName">
      <div
        class="user-brief__avatar"
        role="link"
        aria-label="我的信息（在设置里修改）"
        v-activate
        @click="go('/settings')"
      >{{ userNameInitial }}</div>
    </div>

    <!-- 导航搜索 -->
    <transition name="slide-fade">
      <div v-show="!collapsed" class="nav-search">
        <el-icon class="nav-search-icon" aria-hidden="true"><Search /></el-icon>
        <!-- placeholder 不算可访问名（输进去就没了，读屏也未必播报），所以另给 aria-label。
             T-8：这里只过滤菜单；全局内容搜索在 Ctrl+K（命令面板），文案分开避免混用。 -->
        <input v-model="navQuery" class="nav-search-input" placeholder="筛选菜单…" aria-label="筛选菜单" title="筛选左侧菜单；全局内容搜索请按 Ctrl+K" />
      </div>
    </transition>

    <!-- 分组导航 -->
    <nav ref="navGroupsRef" class="nav-groups">
      <!-- 滑动选中指示：一个 pill 跟着当前项走，而不是每项各闪一下背景 -->
      <div
        v-if="activePill"
        class="nav-active-pill"
        :style="{ transform: `translateY(${activePill.top}px)`, height: `${activePill.height}px` }"
        aria-hidden="true"
      />
      <template v-for="(group) in visibleGroups" :key="group.name">
        <!-- 分组标题（可折叠） -->
        <div
          v-show="!collapsed"
          class="nav-group-title"
          :class="[
            groupTone(group.name),
            { 'nav-group-title--collapsed': collapsedGroups.has(group.name) }
          ]"
          role="button"
          :aria-expanded="!collapsedGroups.has(group.name)"
           :aria-controls="groupId(group.name)"
          v-activate
          @click="toggleGroup(group.name)"
        >
          <span class="nav-group-arrow">›</span>
          {{ group.name }}
        </div>

        <TransitionExpand>
          <div :id="groupId(group.name)" v-show="!collapsedGroups.has(group.name)" class="nav-group-items">
            <div
              v-for="(item) in group.items"
              :key="item.path"
              class="nav-item"
              :class="{
                active: activeMenuPath === item.path
              }"
              role="link"
              :aria-label="item.label"
              :aria-current="activeMenuPath === item.path ? 'page' : undefined"
              :title="collapsed ? item.label : ''"
              v-activate
              @click="go(item.path)"
              @mouseenter="onItemEnter(item.path)"
              @focus="prefetch(item.path)"
              @mouseleave="hoveredItem = ''"
            >
              <!-- 活跃指示条已抽成 nav-groups 顶部的滑动 pill -->
              <div class="nav-icon-wrap">
                <el-icon :size="18"><component :is="item.icon" /></el-icon>
              </div>
              <transition name="slide-fade">
                <span v-show="!collapsed" class="nav-label">{{ item.label }}</span>
              </transition>
              <button
                v-if="!collapsed"
                class="nav-pin-btn"
                :class="{ 'is-pinned': item.pin }"
                type="button"
                :aria-label="item.pin ? `取消置顶${item.label}` : `置顶${item.label}`"
                :title="item.pin ? '取消置顶' : '置顶'"
                @click.stop.prevent="togglePinned(item)"
                @keydown.stop
              >
                <el-icon :size="14" aria-hidden="true">
                  <component :is="item.pin ? 'StarFilled' : 'Star'" />
                </el-icon>
              </button>
              <!-- 折叠态 tooltip -->
              <transition name="tooltip">
                <div v-if="collapsed && hoveredItem === item.path" class="nav-tooltip">
                  {{ item.label }}
                </div>
              </transition>
            </div>
          </div>
        </TransitionExpand>
      </template>
    </nav>

    <!-- 侧边栏底部 -->
    <div class="aside-footer">
      <button
        class="aside-tool-btn"
        :class="{ 'is-active': activeMenuPath === '/settings' }"
        type="button"
        aria-label="设置"
        title="设置（模型、备份、外观）"
        @click="go('/settings')"
      >
        <el-icon :size="18" aria-hidden="true"><Setting /></el-icon>
      </button>
      <button
        class="collapse-btn"
        :class="{ 'collapse-btn--rotated': collapsed }"
        type="button"
        :aria-label="isMobile ? '关闭导航菜单' : collapsed ? '展开侧边栏' : '折叠侧边栏'"
        :aria-expanded="!collapsed"
        :title="isMobile ? '关闭导航菜单' : collapsed ? '展开侧边栏' : '折叠侧边栏'"
        @click="toggleCollapse"
      >
        <el-icon :size="16" aria-hidden="true">
          <Fold />
        </el-icon>
      </button>
      <transition name="slide-fade">
        <div v-show="!collapsed" class="version" data-visual-mask>v{{ appVersion }}</div>
      </transition>
    </div>
  </el-aside>
</template>

<script setup>
/**
 * 侧边栏：使用者信息、功能搜索、分组导航、折叠按钮。
 *
 * 从 App.vue 拆出来的。折叠态、搜索词、分组展开这些状态此前和顶栏主题、
 * 路由视图混在一个组件里，看不出谁归谁；现在侧边栏的状态全在这里，
 * App.vue 只剩一个壳。
 *
 * 样式不在这里：.app-aside / .nav-item / .collapsed .nav-item 这些是全局的，
 * 见 styles/layout.css 顶部关于"为什么不能 scoped"的说明。
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getMenus } from '../../domains/registry'
import { canAccessDomain } from '../../features/accessControl'
import { visibleByTier } from '../../features/useFeature'
import { getAppVersion } from '../../utils/ebridge'
import { APP_VERSION } from '../../utils/version'
import { useAppStore } from '../../stores/appStore'
import { groupMenusForSidebar, setNavigationPinned } from '../../utils/navigationPrefs'
import { useViewState } from '../../utils/useViewState'
import {
  ensureGroupExpanded,
  pruneCollapsedGroups,
  toggleCollapsedGroup
} from '../../utils/sidebarGroupState'
import { cadreWorkspaceClassName, useWorkspaceCapabilities } from '../../utils/workspaceContext'
import TransitionExpand from './TransitionExpand'
import { useResponsiveNav } from './useResponsiveNav'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const activeMenuPath = computed(() => String(route.meta.activeMenu || route.path || ''))

const { collapsed, width, isMobile, mobileNavOpen, toggleCollapse, closeMobileNav } = useResponsiveNav()
const navQuery = ref('')
// 分组折叠是用户的长期浏览偏好，跟设置一起持久化；移动抽屉开关仍在 useResponsiveNav。
const sidebarView = useViewState('appSidebar', { collapsedGroups: [] })
const hoveredItem = ref('')
const appVersion = ref(APP_VERSION)
const navGroupsRef = ref(null)
/** 当前活动项的滑动指示：top/height 相对 .nav-groups 内容区 */
const activePill = ref(null)
let pillRaf = 0
let pillTimer = null

function syncActivePill() {
  const nav = navGroupsRef.value
  if (!nav) {
    activePill.value = null
    return
  }
  const active = nav.querySelector('.nav-item.active')
  if (!active || !active.offsetHeight) {
    activePill.value = null
    return
  }
  const navRect = nav.getBoundingClientRect()
  const rect = active.getBoundingClientRect()
  activePill.value = {
    top: Math.round(rect.top - navRect.top + nav.scrollTop),
    height: Math.round(rect.height)
  }
}

function schedulePill() {
  if (typeof window === 'undefined') return
  if (typeof requestAnimationFrame !== 'function') {
    syncActivePill()
    return
  }
  cancelAnimationFrame(pillRaf)
  pillRaf = requestAnimationFrame(() => {
    syncActivePill()
    // TransitionExpand 高度动画约 200ms；结束后再量一次，避免 pill 停在中间
    clearTimeout(pillTimer)
    pillTimer = setTimeout(syncActivePill, 220)
  })
}

onMounted(() => {
  schedulePill()
  window.addEventListener('resize', schedulePill)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(pillRaf)
  clearTimeout(pillTimer)
  window.removeEventListener('resize', schedulePill)
})

onMounted(async () => {
  appVersion.value = await getAppVersion()
})

// 使用者信息（设置页"身份信息"同步而来）
// 兼容旧版逗号字符串与新版数组
function toArr(v) {
  if (Array.isArray(v)) return v
  if (!v) return []
  return String(v).split(/[,，]/).map(x => x.trim()).filter(Boolean)
}
const singleClassCap = useWorkspaceCapabilities()
const cadreProfile = computed(() => store.settings?.cadreWorkspace?.profile || {})
const userName = computed(() => (
  singleClassCap.singleClass
    ? cadreProfile.value.name || store.settings?.userName
    : store.settings?.userName
) || store.settings?.counselor || '')
const school = computed(() => store.settings?.school || '')
const department = computed(() => store.settings?.department || '')
const displayName = computed(() => userName.value || singleClassCap.identityFallback)
const identityMeta = computed(() => [school.value, department.value].filter(Boolean).join(' · '))
const userNameInitial = computed(() => (displayName.value || '?').slice(0, 1))
// 班委端是单班工作区：摘要只写当前班，不出现「N 个班」这类多班内容。
const manageSummary = computed(() => {
  if (singleClassCap.singleClass) {
    const name = cadreWorkspaceClassName(store.settings)
    return name ? `当前班：${name}` : '未绑定班级'
  }
  const grades = toArr(store.settings?.grade)
  const classes = toArr(store.settings?.classes)
  const g = grades.length ? grades.join('、') : ''
  const c = classes.length ? `${classes.length} 个班` : ''
  return [g, c].filter(Boolean).join(' · ') || ''
})
const contextSummary = computed(() => {
  if (!singleClassCap.singleClass) return manageSummary.value ? `管理：${manageSummary.value}` : ''
  const className = cadreWorkspaceClassName(store.settings)
  const position = String(cadreProfile.value.position || '').trim()
  return [className, position].filter(Boolean).join(' · ')
})

// 档位不够的入口不出现在导航里（评审 0.8）：守卫会拦路由，但「点了又被弹回来」更困惑。
// 判定注入进来，registry 保持不认识档位 store。
const allGroups = computed(() =>
  groupMenusForSidebar(getMenus({ allow: visibleByTier, access: canAccessDomain }), store.settings)
)
const visibleGroupNames = computed(() => allGroups.value.map(group => group.name))
const collapsedGroups = computed(() =>
  new Set(pruneCollapsedGroups(sidebarView.collapsedGroups, visibleGroupNames.value))
)

const visibleGroups = computed(() => {
  if (!navQuery.value) return allGroups.value
  const q = navQuery.value.toLowerCase()
  return allGroups.value
    .map(g => ({ ...g, items: g.items.filter(i => i.label.toLowerCase().includes(q)) }))
    .filter(g => g.items.length > 0)
})

function toggleGroup(name) {
  sidebarView.collapsedGroups = toggleCollapsedGroup(sidebarView.collapsedGroups, name)
}

const GROUP_TONES = ['is-tone-blue', 'is-tone-teal', 'is-tone-sand', 'is-tone-lavender', 'is-tone-slate']
function groupTone(name) {
  const index = allGroups.value.findIndex(group => group.name === name)
  return GROUP_TONES[(index < 0 ? 0 : index) % GROUP_TONES.length]
}

/** 分组标题与内容区域的稳定 id（去除非文字字符，中文保留） */
function groupId(name) {
  return `nav-group-${String(name).replace(/[^\w\u4e00-\u9fa5-]/g, '-')}`
}

/** 跳转并收拢窄屏抽屉（桌面端 closeMobileNav 是 no-op，不影响常驻侧栏） */
function go(path) {
  router.push(path)
  closeMobileNav()
}

// 悬停/聚焦时预取目标路由的异步 chunk：点击后不再等 chunk 下载，
// 这是"切换灵敏"最直接的一半（另一半是缩短 page-fade）。
const prefetched = new Set()
function prefetch(path) {
  if (!path || prefetched.has(path)) return
  prefetched.add(path)
  try {
    const resolved = router.resolve(path)
    for (const record of resolved.matched) {
      const comp = record.components?.default
      if (typeof comp === 'function') {
        Promise.resolve(comp()).catch(() => prefetched.delete(path))
      }
    }
  } catch (_) {
    prefetched.delete(path)
  }
}

function onItemEnter(path) {
  hoveredItem.value = path
  prefetch(path)
}

function togglePinned(item) {
  setNavigationPinned(store, item.path, !item.pin)
}

// 从 Ctrl+K、通知或快捷键跳到折叠分组里的页面时，把当前所在组展开。
// 只在路径真正变化后触发：首次进入保留用户上次的折叠状态，不强制展开。
watch(() => route.path, (path) => {
  const currentGroup = allGroups.value.find(group => group.items.some(item => item.path === path))
  if (!currentGroup) return
  sidebarView.collapsedGroups = ensureGroupExpanded(sidebarView.collapsedGroups, currentGroup.name)
})

// 路由/搜索/折叠/分组展开都会改变活动项位置；量一次 pill，动画交给 CSS。
watch(
  () => [route.path, navQuery.value, collapsed.value, sidebarView.collapsedGroups],
  schedulePill,
  { deep: true }
)

// 分组可能随档位或注册变化而消失；持久化里留下旧名字会让设置越来越脏。
watch(visibleGroupNames, (names) => {
  sidebarView.collapsedGroups = pruneCollapsedGroups(sidebarView.collapsedGroups, names)
}, { immediate: true })

// 抽屉打开后把焦点放进侧栏：键盘打开的人下一步就是 Tab 或搜索。
// 关闭后焦点回到顶栏菜单按钮的职责在 AppHeader 里对称地做。
watch(mobileNavOpen, (open) => {
  if (!open) return
  nextTick(() => {
    const target = document.querySelector('.app-aside .nav-search-input') || document.querySelector('.app-aside .nav-item')
    target?.focus?.()
  })
})

// 键盘可达性（C3 起，第 5 批改为统一走全局指令）：使用者信息、分组标题、导航项
// 都是 `<div @click>`，键盘够不着。原先这里有一个局部的 `activateOnKey`，
// 现在全项目五十多个可点元素共用 `v-activate`（utils/a11y.js）——
// 元素自己保留 `role="link"` 这类语义属性，指令只负责 tabindex 与 Enter/Space。
</script>
