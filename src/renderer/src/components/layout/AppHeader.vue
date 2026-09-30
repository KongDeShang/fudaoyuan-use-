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
</template>

<script setup>
/**
 * 顶栏：面包屑 + 深浅模式切换 + 配色切换。
 *
 * 从 App.vue 拆出来的。面包屑的当前页名从导航菜单里反查（getMenus），
 * 与侧边栏同一份数据源，所以路径改了不会出现两处对不上的情况。
 */
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { getMenus } from '../../domains/registry'
import { applyPref, applyColor, isDarkMode, watchSystem } from '../../utils/theme'

const route = useRoute()

const isDark = ref(isDarkMode())

// 跟随系统模式的深浅切换统一由 utils/theme.js 处理，这里只同步图标状态
let stopSystemWatch = null
onMounted(() => {
  stopSystemWatch = watchSystem((dark) => { isDark.value = dark })
})
onBeforeUnmount(() => stopSystemWatch?.())

const currentPageLabel = computed(() => {
  for (const group of getMenus()) {
    for (const item of group.items) {
      if (item.path === route.path) return item.label
    }
  }
  return ''
})

function handleThemeChange(pref) {
  applyPref(pref)
  isDark.value = isDarkMode()
}

function handleColorChange(color) {
  applyColor(color)
}
</script>
