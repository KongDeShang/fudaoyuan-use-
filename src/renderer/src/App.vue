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
 * 应用外壳。只做四件事：拼出「侧边栏 + 顶栏 + 路由视图」的布局、
 * 初始化数据仓库、在关窗/切后台时落盘、启动后预热本地模型。
 *
 * 侧边栏和顶栏各自的界面与状态在 components/layout/ 下；外壳样式在
 * styles/layout.css。这里保持薄，是为了让"应用级副作用"一眼可数。
 */
import { onMounted, onBeforeUnmount } from 'vue'
import { useAppStore } from './stores/appStore'
import AppSidebar from './components/layout/AppSidebar.vue'
import AppHeader from './components/layout/AppHeader.vue'
import { llmAvailable, llmLoad, llmListModels } from './utils/llmClient'
import { isNarrationEnabled } from './utils/ai/narrate'

const store = useAppStore()

/**
 * 启动预热：本地模型在后台加载，AI 助手首问零等待。
 *
 * 与徐工一致：延迟 800 ms（让窗口先画出来，别和首屏渲染抢 CPU），
 * 尊重润色开关，浏览器模式跳过，**失败不打扰** —— 引擎状态机自己会降级，
 * 用户下一次提问时 narrate.js 也会再试，没必要在启动时弹一个错误。
 *
 * 相对徐工多一道判断：**一个档位都没装就完全跳过**。
 * 在线包首启时 models 目录是空的，徐工这里会照常发起一次加载，
 * 白吃 6 秒 CPU 之后失败（界面上是"加载中 → 加载失败"的一次闪烁）。
 * `llmListModels` 只是一次 IPC + 扫两个目录，成本远低于那次注定失败的加载。
 */
function warmUpLocalModel() {
  if (!isNarrationEnabled() || !llmAvailable()) return
  setTimeout(async () => {
    try {
      const lm = await llmListModels()
      const installed = !!(lm && lm.ok && (lm.tiers || []).some(t => t.installed))
      if (!installed) return
      await llmLoad()
    } catch (_) {
      /* 预热失败不打扰：状态机降级，提问时按需再加载 */
    }
  }, 800)
}

onMounted(async () => {
  warmUpLocalModel()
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
