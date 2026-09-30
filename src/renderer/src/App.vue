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
                :style="{ '--delay': `${(gi * 4 + ii) * 45}ms` }"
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
import { ref, computed, onMounted, h } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getMenus } from './domains/registry'
import { getAppVersion } from './utils/ebridge'
import { useAppStore } from './stores/appStore'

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
const isDark = ref(document.documentElement.classList.contains('dark'))
const currentTheme = ref(document.documentElement.getAttribute('data-theme') || 'coral')
const appVersion = ref('1.0.0')
const hoveredItem = ref('')
const logoPulse = ref(false)
const collapsedGroups = ref(new Set())

onMounted(async () => {
  appVersion.value = await getAppVersion()
  if (!store.dbReady) {
    await store.initStore()
  }
  setTimeout(() => { logoPulse.value = true }, 300)
  setTimeout(() => { logoPulse.value = false }, 1200)
})

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => store.saveNow())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') store.saveNow()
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
  const html = document.documentElement
  let dark = pref === 'dark'
  if (pref === 'system') dark = window.matchMedia('(prefers-color-scheme: dark)').matches
  html.classList.toggle('dark', dark)
  isDark.value = dark
  localStorage.setItem('edu-workbench:theme-pref', pref)
}

function handleColorChange(color) {
  document.documentElement.setAttribute('data-theme', color)
  currentTheme.value = color
  localStorage.setItem('edu-workbench:theme-color', color)
}

if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    const pref = localStorage.getItem('edu-workbench:theme-pref')
    if (pref === 'system') {
      document.documentElement.classList.toggle('dark', e.matches)
      isDark.value = e.matches
    }
  })
}
</script>

<style>
/* ===== 基础布局 ===== */
.app-container { height: 100vh; overflow: hidden; }

/* ===== 侧边栏 ===== */
.app-aside {
  background: var(--sidebar-bg, #fff);
  border-right: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  transition: width 0.35s cubic-bezier(.32,.72,0,1);
  overflow: hidden;
  position: relative;
}

/* 微妙顶部高光 */
.app-aside::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(255,255,255,0.04) 0%, transparent 35%);
  pointer-events: none;
  z-index: 0;
}
.app-aside > * { position: relative; z-index: 1; }

/* ===== Logo ===== */
.logo {
  display: flex; align-items: center; gap: 12px;
  padding: 18px 16px; cursor: pointer; flex-shrink: 0;
  transition: padding 0.35s cubic-bezier(.32,.72,0,1);
}
.collapsed .logo { padding: 18px 0; justify-content: center; }

.logo-mark {
  font-size: 28px; line-height: 1;
  transition: transform 0.5s cubic-bezier(.34,1.56,.64,1);
}
.logo-mark--pulse { animation: logo-pulse 0.8s cubic-bezier(.34,1.56,.64,1); }
@keyframes logo-pulse {
  0%   { transform: scale(1) rotate(0); }
  40%  { transform: scale(1.3) rotate(-8deg); }
  70%  { transform: scale(0.95) rotate(2deg); }
  100% { transform: scale(1) rotate(0); }
}
.logo:hover .logo-mark { transform: scale(1.12) rotate(-4deg); }

.logo-text-wrap { overflow: hidden; white-space: nowrap; }
.logo-text { font-size: 16px; font-weight: 700; color: var(--sidebar-text, var(--text-1)); }
.logo-sub  { font-size: 11px; color: var(--sidebar-text-3, var(--text-3)); margin-top: 2px; }

/* ===== 搜索框 ===== */
.nav-search { padding: 4px 12px 8px; flex-shrink: 0; position: relative; }
.nav-search-icon {
  position: absolute; left: 22px; top: 50%; transform: translateY(-50%);
  color: var(--sidebar-text-3); pointer-events: none; font-size: 14px;
}
.nav-search-input {
  width: 100%; padding: 7px 8px 7px 32px;
  border: 1px solid transparent; border-radius: var(--r-sm, 8px);
  background: rgba(255,255,255,.06); color: var(--sidebar-text, var(--text-1));
  font-size: 13px; outline: none;
  transition: all 0.3s cubic-bezier(.32,.72,0,1);
}
.nav-search-input::placeholder { color: var(--sidebar-text-3, var(--text-mute)); }
.nav-search-input:focus {
  border-color: var(--accent);
  background: rgba(255,255,255,.1);
  box-shadow: 0 0 0 3px var(--accent-soft);
  transform: translateY(-1px);
}

/* ===== 导航分组 ===== */
.nav-groups {
  flex: 1; overflow-y: auto; overflow-x: hidden; padding: 4px 8px;
}
.nav-groups::-webkit-scrollbar { width: 3px; }
.nav-groups::-webkit-scrollbar-track { background: transparent; }
.nav-groups::-webkit-scrollbar-thumb { background: var(--sidebar-text-3); border-radius: 99px; }

.nav-group-title {
  font-size: 11px; font-weight: 600;
  color: var(--sidebar-text-3, var(--text-3));
  text-transform: uppercase; letter-spacing: 0.8px;
  padding: 14px 10px 5px; cursor: pointer; user-select: none;
  display: flex; align-items: center; gap: 4px;
  transition: color 0.2s, letter-spacing 0.2s;
}
.nav-group-title:hover {
  color: var(--sidebar-text-2);
  letter-spacing: 1.2px;
}

.nav-group-arrow {
  display: inline-block; font-size: 14px; font-weight: 700;
  transition: transform 0.35s cubic-bezier(.34,1.56,.64,1);
  transform: rotate(90deg);
}
.nav-group-title--collapsed .nav-group-arrow { transform: rotate(0deg); }

.nav-group-items { overflow: hidden; }

/* ===== 导航项 ===== */
.nav-item {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 12px; border-radius: var(--r-sm, 8px);
  cursor: pointer; color: var(--sidebar-text-2, var(--text-2));
  font-size: 14px; white-space: nowrap; position: relative;
  transition:
    background 0.2s,
    color 0.2s,
    transform 0.3s cubic-bezier(.34,1.56,.64,1),
    box-shadow 0.25s;
}
.collapsed .nav-item { justify-content: center; padding: 9px 0; }

/* ---- 悬停 ---- */
.nav-item:hover {
  background: var(--sidebar-hover, rgba(255,255,255,.07));
  color: var(--sidebar-text, var(--text-1));
  transform: translateX(4px);
  box-shadow: 2px 0 12px rgba(0,0,0,.06);
}
.collapsed .nav-item:hover { transform: scale(1.06); box-shadow: none; }

/* ---- 活跃 ---- */
.nav-item.active {
  background: var(--sidebar-active, rgba(255,139,114,.12));
  color: var(--sidebar-active-text, var(--accent));
  font-weight: 600;
  transform: translateX(0);
}
.nav-item.active:hover { transform: translateX(2px); }
.collapsed .nav-item.active { transform: none; }
.collapsed .nav-item.active:hover { transform: scale(1.04); }

/* ---- 活跃指示条容器 ---- */
.nav-active-track {
  position: absolute; left: 0; top: 0; bottom: 0;
  width: 3px; overflow: hidden; border-radius: 0 2px 2px 0;
}

/* ---- 活跃指示条（带呼吸光晕） ---- */
.nav-active-bar {
  position: absolute; inset: 15% 0;
  border-radius: 0 3px 3px 0;
  background: var(--sidebar-active-bar, var(--accent));
  box-shadow: 0 0 10px var(--sidebar-active-bar, var(--accent));
  animation: active-bar-enter 0.35s cubic-bezier(.34,1.56,.64,1),
             active-bar-glow 2.5s ease-in-out infinite;
}
@keyframes active-bar-enter {
  0%   { transform: scaleY(0); opacity: 0; }
  60%  { transform: scaleY(1.15); }
  100% { transform: scaleY(1); opacity: 1; }
}
@keyframes active-bar-glow {
  0%, 100% { box-shadow: 0 0 6px var(--sidebar-active-bar, var(--accent)); opacity: 1; }
  50%      { box-shadow: 0 0 16px var(--sidebar-active-bar, var(--accent)); opacity: .85; }
}

/* ---- 图标 ---- */
.nav-icon-wrap {
  display: flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; flex-shrink: 0;
  transition: transform 0.35s cubic-bezier(.34,1.56,.64,1),
              color 0.2s;
}
.nav-item:hover .nav-icon-wrap { transform: scale(1.18); }
.nav-item.active .nav-icon-wrap {
  animation: icon-pop 0.4s cubic-bezier(.34,1.56,.64,1);
}
@keyframes icon-pop {
  0%   { transform: scale(1); }
  40%  { transform: scale(1.35) rotate(-6deg); }
  70%  { transform: scale(0.92) rotate(2deg); }
  100% { transform: scale(1); }
}

.nav-label { overflow: hidden; }

/* ---- 折叠态 tooltip ---- */
.nav-tooltip {
  position: absolute; left: calc(100% + 10px); top: 50%;
  transform: translateY(-50%);
  background: var(--card, #fff); color: var(--text-1);
  padding: 6px 12px; border-radius: var(--r-xs, 6px);
  font-size: 13px; font-weight: 500; white-space: nowrap;
  box-shadow: 0 4px 14px rgba(0,0,0,.15); z-index: 1000;
  pointer-events: none; border: 1px solid var(--line);
}
.nav-tooltip::before {
  content: ''; position: absolute; left: -5px; top: 50%;
  transform: translateY(-50%) rotate(45deg);
  width: 8px; height: 8px;
  background: var(--card, #fff);
  border-left: 1px solid var(--line); border-bottom: 1px solid var(--line);
}

/* ===== 底部 ===== */
.aside-footer {
  padding: 12px; border-top: 1px solid var(--line);
  display: flex; align-items: center; justify-content: space-between; flex-shrink: 0;
}
.collapsed .aside-footer { justify-content: center; }

.collapse-btn {
  display: flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; border: none; background: transparent;
  border-radius: var(--r-xs, 6px);
  color: var(--sidebar-text-3, var(--text-3)); cursor: pointer;
  transition: all 0.3s cubic-bezier(.34,1.56,.64,1);
}
.collapse-btn:hover {
  background: var(--sidebar-hover, rgba(255,255,255,.08));
  color: var(--sidebar-text);
  transform: scale(1.12);
}
/* 折叠态：箭头朝右 */
.collapse-btn--rotated { transform: rotate(180deg); }
.collapse-btn--rotated:hover { transform: rotate(180deg) scale(1.12); }

.version { font-size: 11px; color: var(--sidebar-text-3, var(--text-3)); }

/* ===== 主内容区 ===== */
.main-container { flex: 1; overflow: hidden; display: flex; flex-direction: column; }
.app-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 0 24px; background: var(--card, #fff);
  border-bottom: 1px solid var(--line, #e5e5e5); flex-shrink: 0;
}
.header-right { display: flex; align-items: center; gap: 4px; }
.header-icon-btn {
  width: 36px; height: 36px; border-radius: var(--r-xs, 6px);
  transition: all 0.2s;
}
.header-icon-btn:hover { background: var(--accent-soft); transform: scale(1.08); }
.app-main {
  flex: 1; overflow-y: auto; padding: 24px;
  background: var(--bg, #f5f5f5);
}

/* ===== 通用过渡 ===== */

/* 页面切换 */
.page-fade-enter-active { transition: all 0.3s cubic-bezier(.32,.72,0,1); }
.page-fade-leave-active { transition: all 0.12s ease; }
.page-fade-enter-from { opacity: 0; transform: translateY(14px) scale(0.99); }
.page-fade-leave-to   { opacity: 0; transform: translateY(-6px); }

/* 文本收起展开 */
.slide-fade-enter-active { transition: all 0.28s cubic-bezier(.32,.72,0,1); }
.slide-fade-leave-active { transition: all 0.15s ease; }
.slide-fade-enter-from { opacity: 0; transform: translateX(-8px); }
.slide-fade-leave-to   { opacity: 0; transform: translateX(-8px); }

/* Tooltip */
.tooltip-enter-active { transition: all 0.22s cubic-bezier(.34,1.56,.64,1); }
.tooltip-leave-active { transition: all 0.1s ease; }
.tooltip-enter-from { opacity: 0; transform: translateY(-50%) translateX(-6px) scale(0.92); }
.tooltip-leave-to   { opacity: 0; }

/* ===== 入场阶梯动画 ===== */
@keyframes nav-item-slide-in {
  0%   { opacity: 0; transform: translateX(-18px) scale(0.92); }
  60%  { opacity: 1; transform: translateX(2px) scale(1.02); }
  100% { opacity: 1; transform: translateX(0) scale(1); }
}
.nav-item--entering {
  animation: nav-item-slide-in 0.45s cubic-bezier(.34,1.56,.64,1) both;
  animation-delay: var(--delay, 0ms);
}

/* ===== 响应式：移动端自动折叠侧边栏 ===== */
@media (max-width: 768px) {
  .app-aside {
    position: fixed; left: 0; top: 0; bottom: 0;
    z-index: var(--z-overlay);
    box-shadow: 4px 0 24px rgba(0,0,0,.2);
  }
  .app-aside:not(.collapsed) {
    width: 240px !important;
  }
  .app-aside.collapsed {
    width: 0 !important;
    border-right: none;
  }
  .app-aside.collapsed > * { display: none; }
  .main-area { margin-left: 0 !important; }
}

@media (max-width: 480px) {
  .nav-search { display: none; }
}
</style>
