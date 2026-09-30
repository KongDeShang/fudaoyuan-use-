<template>
  <el-container class="app-container">
    <!-- 侧边栏 -->
    <el-aside :width="sidebarCollapsed ? '68px' : '240px'" class="app-aside" :class="{ collapsed: sidebarCollapsed }">
      <!-- Logo -->
      <div class="logo" @click="router.push('/home')">
        <div class="logo-mark" :class="{ 'logo-mark--pulse': logoPulse }">📚</div>
        <transition name="slide-fade">
          <div v-show="!sidebarCollapsed" class="logo-text-wrap">
            <div class="logo-text">教育工作台</div>
            <div class="logo-sub">离线运行 · 数据在本机</div>
          </div>
        </transition>
      </div>

      <!-- 导航搜索 -->
      <transition name="slide-fade">
        <div v-show="!sidebarCollapsed" class="nav-search">
          <el-icon class="nav-search-icon"><Search /></el-icon>
          <input v-model="navQuery" class="nav-search-input" placeholder="搜索功能…" />
        </div>
      </transition>

      <!-- 分组导航 -->
      <nav class="nav-groups">
        <template v-for="(group, gi) in visibleGroups" :key="group.name">
          <!-- 分组标题（可折叠） -->
          <div
            v-show="!sidebarCollapsed"
            class="nav-group-title"
            :class="{ 'nav-group-title--collapsed': collapsedGroups.has(group.name) }"
            @click="toggleGroup(group.name)"
          >
            <span class="nav-group-arrow">›</span>
            {{ group.name }}
          </div>

          <TransitionExpand>
            <div v-show="!collapsedGroups.has(group.name)" class="nav-group-items">
              <div
                v-for="(item, ii) in group.items"
                :key="item.path"
                class="nav-item"
                :class="{
                  active: route.path === item.path,
                  'nav-item--entering': true
                }"
                :style="{ '--delay': `${Math.min((gi * 4 + ii) * 30, 300)}ms` }"
                :title="sidebarCollapsed ? item.label : ''"
                @click="router.push(item.path)"
                @mouseenter="hoveredItem = item.path"
                @mouseleave="hoveredItem = ''"
              >
                <!-- 活跃指示条 -->
                <div class="nav-active-track">
                  <div v-if="route.path === item.path" class="nav-active-bar" />
                </div>
                <div class="nav-icon-wrap">
                  <el-icon :size="18"><component :is="item.icon" /></el-icon>
                </div>
                <transition name="slide-fade">
                  <span v-show="!sidebarCollapsed" class="nav-label">{{ item.label }}</span>
                </transition>
                <!-- 折叠态 tooltip -->
                <transition name="tooltip">
                  <div v-if="sidebarCollapsed && hoveredItem === item.path" class="nav-tooltip">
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
        <button class="collapse-btn" :class="{ 'collapse-btn--rotated': sidebarCollapsed }" @click="toggleCollapse">
          <el-icon :size="16">
            <Fold />
          </el-icon>
        </button>
        <transition name="slide-fade">
          <div v-show="!sidebarCollapsed" class="version">v{{ appVersion }}</div>
        </transition>
      </div>
    </el-aside>

    <!-- 主内容区 -->
    <el-container class="main-container">
      <!-- 顶栏 -->
      <el-header class="app-header" height="56px">
        <div class="header-left">
          <el-breadcrumb separator="/">
            <el-breadcrumb-item :to="{ path: '/home' }">首页</el-breadcrumb-item>
            <el-breadcrumb-item v-if="currentPageLabel">{{ currentPageLabel }}</el-breadcrumb-item>
          </el-breadcrumb>
        </div>
        <div class="header-right">
          <el-dropdown @command="handleThemeChange">
            <el-button link class="header-icon-btn">
              <el-icon :size="18"><component :is="isDark ? 'Moon' : 'Sunny'" /></el-icon>
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="light">浅色模式</el-dropdown-item>
                <el-dropdown-item command="dark">深色模式</el-dropdown-item>
                <el-dropdown-item command="system">跟随系统</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-dropdown @command="handleColorChange">
            <el-button link class="header-icon-btn">
              <el-icon :size="18"><Brush /></el-icon>
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="glass">深空玻璃</el-dropdown-item>
                <el-dropdown-item command="sapphire">曜石蓝金</el-dropdown-item>
                <el-dropdown-item command="coral">暖色珊瑚</el-dropdown-item>
                <el-dropdown-item command="mint">薄荷绿</el-dropdown-item>
                <el-dropdown-item command="classic">经典紫</el-dropdown-item>
                <el-dropdown-item command="pure">纯白</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </el-header>

      <!-- 内容区 -->
      <el-main class="app-main">
        <router-view v-slot="{ Component }">
          <transition name="page-fade" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, h } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getMenus } from './domains/registry'
import { getAppVersion } from './utils/ebridge'
import { APP_VERSION } from './utils/version'
import { useAppStore } from './stores/appStore'
import { applyPref, applyColor, readColorMirror, isDarkMode, watchSystem } from './utils/theme'

// ---- 折叠过渡组件（纯 JS 实现高度动画） ----
const TransitionExpand = {
  name: 'TransitionExpand',
  setup(_, { slots }) {
    return () =>
      h(
        'TransitionGroup',
        {
          name: 'expand',
          tag: 'div',
          css: false,
          onBeforeEnter(el) {
            el.style.height = '0'
            el.style.opacity = '0'
            el.style.overflow = 'hidden'
          },
          onEnter(el, done) {
            el.style.transition = 'height 0.3s cubic-bezier(.32,.72,0,1), opacity 0.25s ease'
            requestAnimationFrame(() => {
              el.style.height = el.scrollHeight + 'px'
              el.style.opacity = '1'
            })
            setTimeout(done, 300)
          },
          onAfterEnter(el) {
            el.style.height = ''
            el.style.overflow = ''
          },
          onLeave(el, done) {
            el.style.height = el.scrollHeight + 'px'
            el.style.overflow = 'hidden'
            el.style.transition = 'height 0.25s cubic-bezier(.4,0,.2,1), opacity 0.2s ease'
            requestAnimationFrame(() => {
              el.style.height = '0'
              el.style.opacity = '0'
            })
            setTimeout(done, 250)
          },
          onAfterLeave(el) {
            el.style.height = ''
            el.style.overflow = ''
          }
        },
        slots.default
      )
  }
}

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const sidebarCollapsed = ref(false)
const navQuery = ref('')
const isDark = ref(isDarkMode())
const currentTheme = ref(readColorMirror())
const appVersion = ref(APP_VERSION)
const hoveredItem = ref('')
const logoPulse = ref(false)
const collapsedGroups = ref(new Set())

let stopSystemWatch = null

onMounted(async () => {
  appVersion.value = await getAppVersion()
  if (!store.dbReady) {
    await store.initStore()
  }
  logoPulse.value = true
  setTimeout(() => { logoPulse.value = false }, 1200)
})

if (typeof window !== 'undefined') {
  const onBeforeUnload = () => store.saveNow()
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') store.saveNow()
  }
  window.addEventListener('beforeunload', onBeforeUnload)
  document.addEventListener('visibilitychange', onVisibilityChange)
  // 跟随系统模式的深浅切换统一由 utils/theme.js 处理，这里只同步本地状态
  stopSystemWatch = watchSystem((dark) => { isDark.value = dark })

  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', onBeforeUnload)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    stopSystemWatch?.()
  })
}

const allGroups = computed(() => getMenus())

const visibleGroups = computed(() => {
  if (!navQuery.value) return allGroups.value
  const q = navQuery.value.toLowerCase()
  return allGroups.value
    .map(g => ({ ...g, items: g.items.filter(i => i.label.toLowerCase().includes(q)) }))
    .filter(g => g.items.length > 0)
})

const currentPageLabel = computed(() => {
  for (const group of allGroups.value) {
    for (const item of group.items) {
      if (item.path === route.path) return item.label
    }
  }
  return ''
})

function toggleGroup(name) {
  const s = new Set(collapsedGroups.value)
  if (s.has(name)) s.delete(name)
  else s.add(name)
  collapsedGroups.value = s
}

function toggleCollapse() {
  sidebarCollapsed.value = !sidebarCollapsed.value
}

function handleThemeChange(pref) {
  applyPref(pref)
  isDark.value = isDarkMode()
}

function handleColorChange(color) {
  applyColor(color)
  currentTheme.value = color
}
</script>

<!--
  外壳样式不在这里 —— 已移到 styles/layout.css（全局导入，不能改成 scoped：
  .nav-group-items / .collapsed .nav-item / .page-fade-* 都跨组件边界，
  详见该文件顶部的说明）。本组件现在只负责摆布局。
-->
