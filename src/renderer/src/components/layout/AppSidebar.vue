<template>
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
import TransitionExpand from './TransitionExpand'

const route = useRoute()
const router = useRouter()

const sidebarCollapsed = ref(false)
const navQuery = ref('')
const collapsedGroups = ref(new Set())
const hoveredItem = ref('')
const logoPulse = ref(false)
const appVersion = ref(APP_VERSION)

onMounted(async () => {
  appVersion.value = await getAppVersion()
  // 冷启动时让 📚 弹一下，一次性的入场提示
  logoPulse.value = true
  setTimeout(() => { logoPulse.value = false }, 1200)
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
</script>
