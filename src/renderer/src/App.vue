<template>
  <el-container class="app-container">
    <AppSidebar />

    <!-- 主内容区 -->
    <el-container class="main-container">
      <AppHeader />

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
/**
 * 应用外壳。只做三件事：拼出「侧边栏 + 顶栏 + 路由视图」的布局、
 * 初始化数据仓库、在关窗/切后台时落盘。
 *
 * 侧边栏和顶栏各自的界面与状态在 components/layout/ 下；外壳样式在
 * styles/layout.css。这里保持薄，是为了让"应用级副作用"一眼可数。
 */
import { onMounted, onBeforeUnmount } from 'vue'
import { useAppStore } from './stores/appStore'
import AppSidebar from './components/layout/AppSidebar.vue'
import AppHeader from './components/layout/AppHeader.vue'

const store = useAppStore()

onMounted(async () => {
  if (!store.dbReady) {
    await store.initStore()
  }
})

// 关窗/切后台时立即落盘。平时写操作是防抖的，不补这一步会丢最后几秒的编辑。
const onBeforeUnload = () => store.saveNow()
const onVisibilityChange = () => {
  if (document.visibilityState === 'hidden') store.saveNow()
}
window.addEventListener('beforeunload', onBeforeUnload)
document.addEventListener('visibilitychange', onVisibilityChange)
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<!--
  外壳样式不在这里 —— 已在 styles/layout.css（全局导入，不能改成 scoped：
  .nav-group-items / .collapsed .nav-item / .page-fade-* 都跨组件边界，
  详见该文件顶部的说明）。
-->
