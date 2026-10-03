<template>
  <el-aside :width="sidebarCollapsed ? '68px' : '240px'" class="app-aside" :class="{ collapsed: sidebarCollapsed }">
    <!-- Logo -->
    <div
      class="logo"
      role="link"
      tabindex="0"
      aria-label="回到今日概览"
      @click="router.push('/home')"
      @keydown="activateOnKey"
    >
      <div class="logo-mark">📚</div>
      <transition name="slide-fade">
        <div v-show="!sidebarCollapsed" class="logo-text-wrap">
          <div class="logo-text">教育工作台</div>
          <div class="logo-sub">离线运行 · 数据在本机</div>
        </div>
      </transition>
    </div>

    <!-- 使用者信息 -->
    <div v-show="!sidebarCollapsed" class="user-brief">
      <div class="user-brief__avatar">{{ userNameInitial }}</div>
      <div class="user-brief__info">
        <div class="user-brief__name">{{ userName || '未设置姓名' }}</div>
        <div class="user-brief__meta">{{ [school, department].filter(Boolean).join(' · ') || '未设置学校/学院' }}</div>
        <div class="user-brief__classes">管理：{{ manageSummary || '未设置' }}</div>
      </div>
    </div>
    <div v-show="sidebarCollapsed" class="user-brief user-brief--mini" :title="userName || '未设置姓名'">
      <div class="user-brief__avatar">{{ userNameInitial }}</div>
    </div>

    <!-- 导航搜索 -->
    <transition name="slide-fade">
      <div v-show="!sidebarCollapsed" class="nav-search">
        <el-icon class="nav-search-icon" aria-hidden="true"><Search /></el-icon>
        <!-- placeholder 不算可访问名（输进去就没了，读屏也未必播报），所以另给 aria-label -->
        <input v-model="navQuery" class="nav-search-input" placeholder="搜索功能…" aria-label="搜索功能" />
      </div>
    </transition>

    <!-- 分组导航 -->
    <nav class="nav-groups">
      <template v-for="(group) in visibleGroups" :key="group.name">
        <!-- 分组标题（可折叠） -->
        <div
          v-show="!sidebarCollapsed"
          class="nav-group-title"
          :class="{ 'nav-group-title--collapsed': collapsedGroups.has(group.name) }"
          role="button"
          tabindex="0"
          :aria-expanded="!collapsedGroups.has(group.name)"
          @click="toggleGroup(group.name)"
          @keydown="activateOnKey"
        >
          <span class="nav-group-arrow">›</span>
          {{ group.name }}
        </div>

        <TransitionExpand>
          <div v-show="!collapsedGroups.has(group.name)" class="nav-group-items">
            <div
              v-for="(item) in group.items"
              :key="item.path"
              class="nav-item"
              :class="{
                active: route.path === item.path
              }"
              role="link"
              tabindex="0"
              :aria-label="item.label"
              :aria-current="route.path === item.path ? 'page' : undefined"
              :title="sidebarCollapsed ? item.label : ''"
              @click="router.push(item.path)"
              @keydown="activateOnKey"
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
      <button
        class="collapse-btn"
        :class="{ 'collapse-btn--rotated': sidebarCollapsed }"
        type="button"
        :aria-label="sidebarCollapsed ? '展开侧边栏' : '折叠侧边栏'"
        :aria-expanded="!sidebarCollapsed"
        :title="sidebarCollapsed ? '展开侧边栏' : '折叠侧边栏'"
        @click="toggleCollapse"
      >
        <el-icon :size="16" aria-hidden="true">
          <Fold />
        </el-icon>
      </button>
      <transition name="slide-fade">
        <div v-show="!sidebarCollapsed" class="version">v{{ appVersion }}</div>
      </transition>
    </div>
  </el-aside>
</template>

<script setup>
/**
 * 侧边栏：Logo、功能搜索、分组导航、折叠按钮。
 *
 * 从 App.vue 拆出来的。折叠态、搜索词、分组展开这些状态此前和顶栏主题、
 * 路由视图混在一个组件里，看不出谁归谁；现在侧边栏的状态全在这里，
 * App.vue 只剩一个壳。
 *
 * 样式不在这里：.app-aside / .nav-item / .collapsed .nav-item 这些是全局的，
 * 见 styles/layout.css 顶部关于"为什么不能 scoped"的说明。
 */
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getMenus } from '../../domains/registry'
import { getAppVersion } from '../../utils/ebridge'
import { APP_VERSION } from '../../utils/version'
import { useAppStore } from '../../stores/appStore'
import TransitionExpand from './TransitionExpand'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const sidebarCollapsed = ref(false)
const navQuery = ref('')
const collapsedGroups = ref(new Set())
const hoveredItem = ref('')
const appVersion = ref(APP_VERSION)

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
const userName = computed(() => store.settings?.userName || store.settings?.counselor || '')
const school = computed(() => store.settings?.school || '')
const department = computed(() => store.settings?.department || '')
const userNameInitial = computed(() => (userName.value || '?').slice(0, 1))
const manageSummary = computed(() => {
  const grades = toArr(store.settings?.grade)
  const classes = toArr(store.settings?.classes)
  const g = grades.length ? grades.join('、') : ''
  const c = classes.length ? `${classes.length} 个班` : ''
  return [g, c].filter(Boolean).join(' · ') || ''
})

const allGroups = computed(() => getMenus())

const visibleGroups = computed(() => {
  if (!navQuery.value) return allGroups.value
  const q = navQuery.value.toLowerCase()
  return allGroups.value
    .map(g => ({ ...g, items: g.items.filter(i => i.label.toLowerCase().includes(q)) }))
    .filter(g => g.items.length > 0)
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

/**
 * 让"其实是个按钮/链接的 div"能用键盘操作（C3）。
 *
 * 导航项、分组标题、Logo 都是 `<div @click>`：鼠标能用，键盘完全够不着 ——
 * 它们不在 tab 序列里，按 Tab 只能停在搜索框和折叠按钮上。
 *
 * 这里统一用 `e.currentTarget.click()` 转成一次点击，而不是把每个动作再写一遍：
 * 键盘和鼠标走**同一条**激活路径，日后改动作不会只改一半。
 * Space 要 `preventDefault`，否则页面会跟着滚动（浏览器对未聚焦元素的默认行为）。
 *
 * 只处理 Enter / Space 两个键，别的键原样放过（比如 Tab 要继续移动焦点）。
 */
function activateOnKey(e) {
  if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return
  e.preventDefault()
  e.currentTarget.click()
}
</script>
