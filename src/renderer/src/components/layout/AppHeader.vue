<template>
  <el-header class="app-header" height="56px">
    <div class="header-left">
      <el-breadcrumb separator="/">
        <el-breadcrumb-item :to="{ path: '/home' }">首页</el-breadcrumb-item>
        <el-breadcrumb-item v-if="currentPageLabel">{{ currentPageLabel }}</el-breadcrumb-item>
      </el-breadcrumb>
    </div>
    <div class="header-right">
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
 * 顶栏：面包屑 + 深浅模式切换。
 *
 * 从 App.vue 拆出来的。面包屑的当前页名从导航菜单里反查（getMenus），
 * 与侧边栏同一份数据源，所以路径改了不会出现两处对不上的情况。
 */
import { computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { getMenus } from '../../domains/registry'
import { applyPref, watchSystem, useDarkState } from '../../utils/theme'

const route = useRoute()

// 深色与否由 utils/theme.js 统一持有：设置页换主题、跟随系统自动切换，
// 走的都是同一份状态 —— 顶栏的图标和它的可访问名不会与界面脱节。
const isDark = useDarkState()

// 跟随系统模式的深浅切换统一由 utils/theme.js 处理，它自己会更新共享状态
let stopSystemWatch = null
onMounted(() => {
  stopSystemWatch = watchSystem()
})
onBeforeUnmount(() => stopSystemWatch?.())

/** 当前外观，用在切换按钮的可访问名里 —— 只有图标没有文字时必须说清现在是哪种 */
const themeLabel = computed(() => (isDark.value ? '深色模式' : '浅色模式'))

const currentPageLabel = computed(() => {
  for (const group of getMenus()) {
    for (const item of group.items) {
      if (item.path === route.path) return item.label
    }
  }
  return ''
})

function handleThemeChange(pref) {
  // applyPref 内部会把共享的深浅状态同步好，这里不需要再自己改
  applyPref(pref)
}
</script>
