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
      <CadreSyncChip />
      <CadreIdentityChip />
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
 * 顶栏：面包屑 + 帮助 + 试用徽标 + 深浅模式切换。
 *
 * v3.1.1：通知铃铛/通知弹层/桌面通知已移除；预警回首页工作台，
 * 数据体检回设置-数据，采集失败回信息采集页。
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getMenus } from '../../domains/registry'
import { canAccessDomain } from '../../features/accessControl'
import { visibleByTier } from '../../features/useFeature'
import { applyPref, watchSystem, useDarkState } from '../../utils/theme'
import { useAppStore } from '../../stores/appStore'
import { hasDemoData } from '../../utils/demoState'
import { previousPagePath } from '../../utils/navigationHistory'
import PolicyRefLink from '../policy/PolicyRefLink.vue'
import BrandMark from '../startup/BrandMark.vue'
import TrialBadge from './TrialBadge.vue'
import WorkspaceScope from './WorkspaceScope.vue'
import CadreSyncChip from './CadreSyncChip.vue'
import CadreIdentityChip from '../../apps/cadre/CadreIdentityChip.vue'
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
  for (const group of getMenus({ allow: visibleByTier, access: canAccessDomain })) {
    for (const item of group.items) {
      if (item.path === path) return item.label
    }
  }
  return ''
}

const currentPageLabel = computed(() => {
  if (route.name === 'StudentProfile') {
    const id = String(route.params.id || '')
    const student = (store.students || []).find(s => s.id === id)
    return student?.name ? `学生档案 / ${student.name}` : '学生档案'
  }
  return pageLabelOf(String(route.meta.activeMenu || route.path))
})
const previousPageLabel = computed(() => pageLabelOf(previousPagePath.value))

function goBackPage() {
  if (previousPagePath.value && route.path !== previousPagePath.value) {
    router.push(previousPagePath.value)
  }
}

// —— 通知 ——
// v3.1.1：顶栏不再有铃铛/通知弹层/桌面通知。预警回首页工作台，
// 数据体检回设置-数据，采集失败回信息采集页；这里不再维护未读/已读状态。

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
</style>
