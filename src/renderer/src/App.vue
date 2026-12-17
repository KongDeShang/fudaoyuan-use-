/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-container class="app-container">
    <AppSidebar />
    <!-- 窄屏导航遮罩：抽屉打开时吃掉内容区点击，点击即关闭 -->
    <div v-if="isMobile && mobileNavOpen" class="mobile-nav-mask" aria-hidden="true" @click="closeMobileNav" />

    <!-- 主内容区 -->
    <el-container class="main-container">
      <AppHeader />

      <!-- 内容区 -->
      <el-main ref="mainRef" class="app-main">
        <LicenseNoticeBar />
        <!--
          存储状态提示条。
          这三种情况以前只写 console，界面上一个字都没有 —— 于是用户会以为
          "用得挺好的"，直到重启发现数据没了。它们都不会自己恢复，
          所以不做成可关闭的浮层，就常驻在这里。
        -->
        <div v-if="storageNotice" class="storage-alert-wrap">
          <el-alert
            class="storage-alert"
            :type="storageNotice.type"
            :title="storageNotice.title"
            :description="storageNotice.detail"
            show-icon
            :closable="false"
          />
          <!--
            数据结构迁移没跑成时给两个出口（批次五 · 7c）。
            只报警不给办法，用户能做的就只剩"继续用"和"去问人"，
            而这两条路都会让这份数据在旧结构上越走越远。
          -->
          <div v-if="store.migrationError" class="storage-alert__actions">
            <el-button size="small" :loading="migrationBusy" @click="retryMigration">重试迁移</el-button>
            <el-button size="small" plain :disabled="migrationBusy" @click="exportDataForSafety">
              导出数据留底
            </el-button>
          </div>
        </div>


        <!-- O2：升级后首次发现 studentId 缺口，给一次只读预检；不自动写库 -->
        <div v-if="studentIdPrompt && store.dbReady" class="student-id-prompt" role="status">
          <div class="student-id-prompt__text">
            <strong>学生关联可以再收紧一点</strong>
            <span>
              有 {{ studentIdPrompt.fixableTotal }} 条记录可按姓名补上关联，
              {{ studentIdPrompt.ambiguousTotal }} 条同名待确认，
              {{ studentIdPrompt.orphanTotal }} 条找不到学生。不会自动写入。
            </span>
          </div>
          <div class="student-id-prompt__actions">
            <el-button size="small" type="primary" plain @click="goStudentIdHealth">去体检</el-button>
            <el-button size="small" link @click="laterStudentIdPrompt">稍后</el-button>
          </div>
        </div>
        <!-- 数据就绪前的骨架（J5）：initStore 读 IndexedDB 的这段先画骨架，
             避免"空态一闪再填上数据"被误读成数据丢了。就绪（或装载失败）后走正常视图。 -->
        <CryptoUnlockOverlay v-if="store.cryptoLocked" />
        <div v-else-if="!store.dbReady && !store.dbError" class="app-skeleton">
          <div class="app-skeleton__rows" aria-hidden="true">
            <div v-for="i in 4" :key="i" class="app-skeleton__row"></div>
          </div>
          <p class="sr-only" role="status">正在加载本地数据…</p>
        </div>
        <CadreWorkspaceGate v-else>
          <router-view v-slot="{ Component }">
          <transition name="page-fade" mode="out-in">
            <!-- 只缓存列表页：筛选词、视图模式在来回切页后保留，
                 而详情/设置这类页每次都重新挂载。31 个视图全常驻内存代价太大，
                 所以用 include 白名单，加一个名字就多缓存一个。 -->
            <keep-alive :include="KEEP_ALIVE_VIEWS">
              <component :is="Component" />
            </keep-alive>
          </transition>
          </router-view>
        </CadreWorkspaceGate>
      </el-main>
    </el-container>
  </el-container>

  <!--
    全局命令面板（Ctrl+K）：导航 + 学生检索，学生结果在这里打开全息档案。
    快捷键监听留在常驻的 App 外壳里；面板本体首次呼出时才取 chunk。
    不能只 defineAsyncComponent 却常驻挂载：组件 setup 仍会在启动时执行，
    演示数据/备份等命令依赖还是会被首屏静态图拉进来。
  -->
  <CommandPalette
    v-if="commandPaletteMounted"
    v-model:visible="commandPaletteVisible"
    @open-student="openStudentProfile"
    @help="onCommandHelp"
    @closed="commandPaletteMounted = false"
  />
  <!-- P13：快捷键帮助（? / Ctrl+/ 呼出）；首次打开后保留到关闭动画结束再卸载 -->
  <ShortcutHelp
    v-if="shortcutHelpMounted"
    :visible="shortcutHelpVisible"
    @update:visible="shortcutHelpVisible = $event"
    @closed="shortcutHelpMounted = false"
  />
  <!-- 全局 AI 助手（Ctrl+J / Alt+K）：悬浮球 + 右侧抽屉，与 /ai 页共用同一场会话 -->
  <AiDock v-if="aiChatOk && canAccessDomain('ai')" />
  <!--
    批次二 · 2C：划中一段字 → 浮层 → 问 AI。
    挂在最外层、整页只此一份：它要在**任何**页面上都能用（学生列表里的名字、
    首页卡片上的数字），挂在某个视图里就会随路由卸载，而且 keep-alive 缓存下
    同一时刻可能有两份在听 mouseup，浮层会一次弹两个。
    关掉开关（基础版无此项）时**整个组件不挂载**，连带它那几个全局监听
    也一并没有 —— 这就是这一档"看不到也用不上"的完整含义，而不是把浮层画出来再藏起来。
  -->
  <AiSelectionMenu v-if="selectionAskOk" />
  <!-- 全局全息档案抽屉：命令面板、各栏目跳转共用同一入口 -->
  <StudentProfileDrawer
    v-if="globalProfileMounted"
    :model-value="globalProfileVisible"
    :student-id="globalProfileStudentId"
    @update:model-value="globalProfileVisible = $event"
    @edit="onGlobalEdit"
    @closed="globalProfileMounted = false"
  />
  <!--
    批次四 · 4B：出错时的反馈入口。
    只挂一次 —— 出错当下是唯一还记得"我刚才在点哪个按钮"的时刻。
    "每次会话最多弹一次"与设置里的「不再提示」由组件自己管。
  -->
  <ErrorFeedbackPrompt />
  <!--
    批次五 · 7d：全局更新弹窗。
    同样只挂一次、挂在最外层：更新的时机由主进程决定（启动检查、后台下载完成），
    那时用户可能在任何一个页面上；挂在设置页就会随路由卸载，
    结果"下好了"只有恰好停在设置页的人看得见。什么时候弹见组件头部。
  -->
  <UpdateDialog />

  <!--
    旧数据检测（批次六 · 8b）：数据装载完之后由下面的 onMounted 主动调 check()。
    只在「库是空的、但磁盘上还有本应用的备份文件」时才会弹出内容 ——
    库里有数据时连扫描都不发。文案与门槛见组件自身与 utils/recoveryFlow.js。
  -->
  <RecoveryPrompt ref="recoveryPrompt" :store="store" />
  <StartupHealthPrompt />
  <CadreBackgroundSync v-if="isCadreEdition && store.dbReady" />
  <!-- 阶段D · 启动门控：开机动画 → 界面锁 → 首次引导，最高层遮罩 -->
  <StartupGate />
</template>

<script setup>
/**
 * 应用外壳。只做四件事：拼出「侧边栏 + 顶栏 + 路由视图」的布局、
 * 初始化数据仓库、在关窗/切后台时落盘、启动后预热本地模型。
 *
 * 侧边栏和顶栏各自的界面与状态在 components/layout/ 下；外壳样式在
 * styles/layout.css。这里保持薄，是为了让"应用级副作用"一眼可数。
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, provide, defineAsyncComponent, h } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from './stores/appStore'
import { setExportMetaProvider } from './utils/exportGuard'
import { useTierStore } from './features/tierStore'
import { APP_VERSION } from './utils/version'
import { installDiagnostics } from './utils/diagnostics/client'
import AppSidebar from './components/layout/AppSidebar.vue'
import AppHeader from './components/layout/AppHeader.vue'
import LicenseNoticeBar from './components/layout/LicenseNoticeBar.vue'
import { useResponsiveNav } from './components/layout/useResponsiveNav'
// 这三类都不是首屏可读内容：命令面板/帮助/档案抽屉分别等快捷键或显式打开。
// v-if 配合异步组件，才能确保其 setup 与重依赖不在启动时执行。
// 本地 chunk 通常很快，但低端磁盘上首次打开会有一段空白，chunk 缺失或 CSP 拦截
// 又会完全静默 —— 所以统一给 loading / error 兜底，并让 loader 失败时自动重试。
const ASYNC_LOADING = { name: 'AsyncLoading', render: () => h(AsyncLayer, { state: 'loading' }) }
const ASYNC_ERROR = { name: 'AsyncError', render: () => h(AsyncLayer, { state: 'error' }) }

/** 动态 import 失败自动重试 retries 次（共 retries + 1 次），最终失败才交给 error 兜底 */
function withAutoRetry(loader, retries = 2) {
  return () => loader().catch((err) => {
    if (retries <= 0) throw err
    return withAutoRetry(loader, retries - 1)()
  })
}

const CommandPalette = defineAsyncComponent({
  loader: withAutoRetry(() => import('./components/CommandPalette.vue')),
  loadingComponent: ASYNC_LOADING,
  errorComponent: ASYNC_ERROR,
  delay: 120
})
const ShortcutHelp = defineAsyncComponent({
  loader: withAutoRetry(() => import('./components/ShortcutHelp.vue')),
  loadingComponent: ASYNC_LOADING,
  errorComponent: ASYNC_ERROR,
  delay: 120
})
const StudentProfileDrawer = defineAsyncComponent({
  loader: withAutoRetry(() => import('./components/student/StudentProfileDrawer.vue')),
  loadingComponent: ASYNC_LOADING,
  errorComponent: ASYNC_ERROR,
  delay: 120
})
const CadreBackgroundSync = defineAsyncComponent(() => import('./apps/cadre/CadreBackgroundSync.vue'))
import AiDock from './components/ai/AiDock.vue'
import { canAccessDomain } from './features/accessControl'
import AiSelectionMenu from './components/ai/AiSelectionMenu.vue'
import ErrorFeedbackPrompt from './components/feedback/ErrorFeedbackPrompt.vue'
import UpdateDialog from './components/update/UpdateDialog.vue'
import RecoveryPrompt from './components/RecoveryPrompt.vue'
import StartupHealthPrompt from './components/StartupHealthPrompt.vue'
import StartupGate from './components/startup/StartupGate.vue'
import CryptoUnlockOverlay from './components/startup/CryptoUnlockOverlay.vue'
import CadreWorkspaceGate from './apps/cadre/CadreWorkspaceGate.vue'
import { startUpdateWatch } from './utils/updaterClient'
import { startNowTick, stopNowTick, today as todayTick } from './utils/nowTick'
import { markBoot } from './utils/bootTiming'
import { cleanupDeletedAttachments } from './utils/attachments/cleanup'
import { useFeature, visibleByTier } from './features/useFeature'
import { PRODUCT_CAPABILITIES } from './features/productContext'
import { getMenus } from './domains/registry'
import { menuPathSet, navigationShortcutItems, recordNavigationVisit } from './utils/navigationPrefs'
import { recordPageNavigation } from './utils/navigationHistory'
import { rememberScrollPosition, scrollPositionFor } from './utils/scrollMemory'
import AsyncLayer from './components/AsyncLayer.vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { autoBackupFlow, exportArchiveFlow } from './utils/backupFlow'
import { createFeedAutoCheck } from './utils/feeds/autoCheck'
import { refreshNetState, startNetWatch, netEnabled, ensureNet } from './utils/netAccess'
import { FAIL_ALERT_STREAK, failAdvice } from './utils/feeds/runCheck'
import { snapshotAlertTrend } from './utils/alertTrend'
import { initPhotos, migratePhotoAssets } from './utils/photoStore'
import { runAutomatedHealth } from './utils/dataHealthAutomation'
import { toDateStr } from './utils/dates'
import { KEEP_ALIVE_VIEWS } from './utils/keepAliveBudget'
import { planStudentIdBackfill } from './utils/studentDataHealth'
import { dismissStudentIdPrompt, studentIdPromptDecision } from './utils/studentIdMigrationPrompt'

const store = useAppStore()
const tierStore = useTierStore()
const route = useRoute()
const router = useRouter()
const isCadreEdition = PRODUCT_CAPABILITIES.isCadre
const cadreIsMonitor = computed(() => store.settings?.cadreWorkspace?.isMonitor === true)
const { isMobile, mobileNavOpen, closeMobileNav } = useResponsiveNav()
/** 旧数据检测的弹窗（批次六 · 8b）：装载完之后由 onMounted 调它的 check() */
const recoveryPrompt = ref(null)
let stopDiagnostics = null

/**
 * 批次二 · 2C：选中文本问 AI 的开关（标准版+，降级策略 hide）。
 *
 * 这里把 `ok` 单独解出来，而不是留着整个对象去写 `selectionAsk.ok`：
 * 模板只会自动解包**顶层**的 ref，`selectionAsk.ok` 取到的是 ComputedRef
 * 这个对象本身 —— 永远是真，门控等于没写，而且是"看着有、实际不生效"的那种错。
 */
const { ok: selectionAskOk } = useFeature('ai.selectionAsk')
const { ok: aiChatOk } = useFeature('ai.chat')

/**
 * 自动采集的心跳（批次八 · 10b）。
 *
 * ── 为什么按 level 判，不按 ok 判 ─────────────────────────────────────
 * `policy.autoFetch` 在基础版的降级策略是 `manual`：`ok` **仍然是 true**
 * （手动检查确实可用），只有 `level` 才说得出"自动这一半没给你"。
 * 按 ok 判的话，基础版也会把主进程的钟武装起来，然后每 60 秒推一次心跳 ——
 * 界面上一片正常，学校公告却悄悄不再被检查。这正是这个功能最坏的一种坏法。
 *
 * ── 为什么在这里，不在「信息采集」页 ────────────────────────────────
 * 因为这个钟必须在**别的页也开着**的时候走。挂在 Feeds.vue 上等于
 * "用户离开采集页就停止检查"，而"每天检查一次"的用户根本不会开着那一页。
 */
const { level: autoFetchLevel } = useFeature('policy.autoFetch')

const feedAutoCheck = createFeedAutoCheck({
  store,
  canAutoFetch: () => autoFetchLevel.value === 'full',
  // 「连接外部网络」开关（批次八 · 8B）。两条路必须分开：
  //   · 后台（心跳 / 刚武装）只读 netEnabled()，关着就**跳过、不弹窗、不消费放行**
  //     —— 一个没人看着的定时器弹出模态框是最糟的一种打扰；
  //   · 用户点「立即检查」走 ensureNet('feed')，该问就问。
  netEnabled,
  ensureNet,
  /**
   * 自动跑完那一轮的收尾。
   *
   * 手动点的那次（reason==='manual'）直接返回：信息采集页当场就把结果显示出来了，
   * 这里再弹一条等于同一件事说两遍。**铃铛那条也一起跳过** —— 铃铛是给"没人看着时
   * 发生的事"用的；人自己按的那一下，结果就在他眼前（提示条 + 列表当场变），
   * 再往铃铛里堆一条只是把刚才那件事重讲一遍，还会把真正要紧的那条挤下去。
   *
   * 人**已经站在**「信息采集」页上时也返回（刚保存完一条源就是这种情况，会自动
   * 先跑一轮）。那条提示写的是"可到「信息采集」页查看"，而人就在这一页 ——
   * 条目列表就在他眼前更新了。同理，连续失败也交给页面说：源那一行自己会写
   * 「已连续 N 次抓不到，请重新测试规则」，这一页上什么事都不缺。
   *
   * 没有新条目时**什么都不说**：这正是计划里那句「新增条目才提醒」。
   * 每 6 小时弹一条"检查完成，没有新条目"会把提示变成背景噪音，
   * 用户很快就会条件反射地关掉它。反之抓失败必须出声 —— 但只在**连续**失败
   * 到阈值时才出声（单次失败太常见），连续失败说明规则多半已经过期了。
   */
  onSummary(summary, reason) {
    if (reason === 'manual') return

    if (route.path === '/feeds') return
    if (summary.added > 0) {
      ElMessage.success(`信息采集：发现 ${summary.added} 条新条目，可到「信息采集」页查看`)
    }
    const worst = (summary.failed || []).filter(f => (f.streak || 1) >= FAIL_ALERT_STREAK)[0]
    if (worst) {
      // 建议按类给（10e）：这里以前写死"多半是对方的页面改版了"，而被反爬
      // 挡下来的源改规则一点用都没有。判据只有一处（failAdvice）。
      ElMessage.warning({
        message: `信息采集：${worst.name || '采集源'} 已连续 ${worst.streak} 次抓不到（${worst.error}）。` +
          `${failAdvice(worst.kind)}。`,
        duration: 8000
      })
    }
  },
  onError(err) {
    // 走到这里说明是 runDueChecks 之外的错。不吞：吞掉的话"自动检查再也没跑过"
    // 就是一个没有任何痕迹的事实，而用户以为它每天在查。
    console.warn('[信息采集] 自动检查异常：', err)
  }
})
// 给「信息采集」页用：那儿的「立即检查」要调同一条路（同一份重入守卫、同一份写库逻辑），
// 而不是在页面里再走一遍 runDueChecks —— 两份实现迟早会给出两个不同的答案。
provide('feedAutoCheck', feedAutoCheck)

/**
 * 网络开关的订阅退订函数（批次八 · 8A）。
 *
 * 先在模块作用域放一个空函数再在 onMounted 里换上真的：`onBeforeUnmount`
 * 里要调它，而组件可能在挂载完成之前就被卸载（热更新），那时它还没被赋值过。
 */
let stopNetWatch = () => {}

/**
 * 存储状态提示。
 *
 * 优先级：装载失败 > 迁移未完成 > 保存失败 > 降级副本停用。
 * 前两者意味着"数据可能只在内存里"，是 error；后者主库正常，只是那份
 * 备份没跟上，是 warning。
 */
const storageNotice = computed(() => {
  if (store.dbError) {
    return {
      type: 'error',
      title: '本地数据装载失败',
      detail: `${store.dbError} —— 本次显示的可能是空数据，请勿在此状态下录入，并检查浏览器存储权限后重启应用。`
    }
  }
  if (store.migrationError) {
    return {
      type: 'error',
      title: '数据结构升级未完成',
      // 三句话各对应一件用户此刻最需要知道的事：
      // 数据没坏、为什么没升成、现在该干什么。
      detail: `${store.migrationError} 您的数据没有被改动，仍按原来的结构在使用，可以正常查看和导出；`
        + '但新版本的改动还没落到数据上，请不要在这个状态下大量录入。先点「导出数据留底」，再「重试迁移」；'
        + '仍不行请联系技术支持。'
    }
  }
  if (store.saveError) {
    return {
      type: 'error',
      title: '数据未能保存',
      detail: `${store.saveError} —— 最近的改动可能没有写入磁盘，请检查磁盘空间后重试。`
    }
  }
  if (store.storageDegraded) {
    return {
      type: 'warning',
      title: '降级副本已停用',
      detail: `${store.storageDegraded}。主数据（IndexedDB）不受影响，但少了一份备份；建议在「设置」里导出一次备份。`
    }
  }
  return null
})

// ===== 迁移失败的两个出口（批次五 · 7c）=====
const migrationBusy = ref(false)
/** O2：首次升级的 studentId 预检（只读提醒，不自动写库） */
const studentIdPrompt = ref(null)

function checkStudentIdPrompt() {
  try {
    const plan = planStudentIdBackfill(store)
    studentIdPrompt.value = studentIdPromptDecision(plan, store.settings)
  } catch (_) {
    studentIdPrompt.value = null
  }
}

function goStudentIdHealth() {
  studentIdPrompt.value = null
  router.push('/health')
}

function laterStudentIdPrompt() {
  if (studentIdPrompt.value) dismissStudentIdPrompt(store, studentIdPrompt.value.signature)
  studentIdPrompt.value = null
}

/**
 * 重试迁移。`initStore` 内部吞掉异常（走 dbError / migrationError 两条通道），
 * 所以这里不 try/catch 结果，而是**回去读状态**：迁移成功与否写在
 * `store.migrationError` 上，界面与提示都以它为准，不另立一个判断。
 */
async function retryMigration() {
  migrationBusy.value = true
  try {
    await store.retryMigration()
    if (store.migrationError) ElMessage.error('迁移仍未完成，原因见上方提示条')
    else ElMessage.success('数据已按新版本的结构升级完成')
  } finally {
    migrationBusy.value = false
  }
}

/** 导出数据留底：复用设置页那条导出链路（含加密、落盘等待、失败提示） */
function exportDataForSafety() {
  return exportArchiveFlow(store)
}

window.addEventListener('keydown', onGlobalKeydown)
onBeforeUnmount(() => window.removeEventListener('keydown', onGlobalKeydown))

// 全局全息档案抽屉：命令面板 / 各栏目都可打开，provider 让任意组件一键调用
const globalProfileVisible = ref(false)
const globalProfileMounted = ref(false)
const globalProfileStudentId = ref('')
function openStudentProfile(id) {
  if (isCadreEdition) {
    const target = String(id || '').trim()
    if (target) router.push(`/students/${encodeURIComponent(target)}`)
    return
  }
  globalProfileStudentId.value = id
  globalProfileVisible.value = true
  // 先保留挂载态，关闭时由抽屉的 closed 事件再卸载，避免退出动画被 v-if 剪断。
  globalProfileMounted.value = true
}
provide('openStudentProfile', openStudentProfile)

// 各栏目点击学生姓名 → store.openGlobalProfile(id) → 顶层统一打开全局档案抽屉。
// watch 在此层而非 Students.vue，规避 keep-alive 缓存下页内 watch 消费时序失效的问题。
watch(
  () => store.globalProfileId,
  (id) => {
    if (id) {
      openStudentProfile(id)
      store.globalProfileId = ''
    }
  },
  { immediate: true }
)

function onGlobalEdit(student) {
  // 编辑资料回到学生档案页操作；组件等抽屉关闭动画结束后由 @closed 卸载。
  globalProfileVisible.value = false
  router.push({ path: '/students', query: student ? { edit: student.id } : {} })
}

// keep-alive 白名单（按 <script setup> 里 defineOptions 的组件名匹配）。
// 单一事实源与内存预算都在 utils/keepAliveBudget.js：只缓存"数据量大、状态多、
// 回来不想重算"的列表页，Settings/Detail 类每次重挂载。往白名单加名字 = 多常驻
// 一个列表页的内存，必须同时想清楚预算是否还兜得住。

const mainRef = ref(null)

function rememberNavigationPath(path = route.path) {
  const visiblePaths = menuPathSet(getMenus({ allow: visibleByTier, access: canAccessDomain }))
  recordNavigationVisit(store, path, visiblePaths)
  recordPageNavigation(path, visiblePaths)
}

/**
 * 切页时把内容区滚回顶部。
 *
 * 不能靠 vue-router 的 `scrollBehavior` —— 它的默认实现滚的是 window，而本应用
 * 的滚动发生在 `.app-main` 这个 div 上（styles/layout.css 里 `overflow-y:auto`），
 * window 从头到尾没滚动过，所以 `{ top: 0 }` 在这里是个空操作。实测过：
 * 从 1365px 深的列表切到设置页，scrollTop 仍是 224。
 *
 * `el-main` 的模板 ref 拿到的是组件实例，DOM 元素在 `$el` 上。
 */
watch(() => route.fullPath, (to, from) => {
  const el = mainRef.value?.$el
  if (el && from?.path) rememberScrollPosition(from.path, el.scrollTop)
  nextTick(() => {
    const target = mainRef.value?.$el
    if (target) target.scrollTop = scrollPositionFor(to.path)
  })
})

watch(() => route.path, (path) => {
  if (store.dbReady) rememberNavigationPath(path)
})

/**
 * 1.2 试用：到期/节点通知与前台检查。
 * refreshLicense 内部已做 ensureTrial + checkTrialNow，这里只消费返回值：
 *   · 剩 7/3/1 天 → 弹一次提醒（每天一次，localStorage 记键）
 *   · 到期当天 → 弹窗（一天一次），含「输入激活码立即恢复」
 * 另外挂 window focus + 每 10 分钟一次前台检查，时间快进/回拨都能及时落档。
 */
const TRIAL_NOTICE_KEY = 'edu-workbench:trial-notice'
function trialNoticeToday() {
  if (typeof localStorage === 'undefined') return ''
  try { return localStorage.getItem(TRIAL_NOTICE_KEY) || '' } catch (_) { return '' }
}
function markTrialNotice(key) {
  if (typeof localStorage === 'undefined') return
  try { localStorage.setItem(TRIAL_NOTICE_KEY, key) } catch (_) { /* 隐私模式：当天可能重复提醒 */ }
}
function trialNotify(r) {
  if (!r || typeof r !== 'object' || !r.notice) return
  const today = toDateStr(new Date())
  if (r.notice === 'device-changed') {
    // 换机作废只解释**一次**，不带日期：这不是每天都会变的状态，
    // 天天弹同一句"这不是原来那台机器"只会变成噪音（而且用户什么也做不了）
    if (trialNoticeToday() === 'device-changed') return
    markTrialNotice('device-changed')
    ElMessageBox.alert(
      `${r.noticeText || '这与试用开始时不是同一台设备'}。30 天试用不随设备迁移，`
      + '本机不继承剩余的试用天数；已录入的数据全部保留，输入激活码即可恢复对应档位。',
      '试用不在此设备',
      { confirmButtonText: '知道了', type: 'warning' }
    ).catch(() => {})
    return
  }
  if (r.notice === 'expired-today') {
    if (trialNoticeToday() === 'expired-today:' + today) return
    markTrialNotice('expired-today:' + today)
    // tab 落到设置页的「关于」那一栏（批次六前这个参数是死链：设置页不读它）
    ElMessageBox.confirm(
      '30 天体验版试用已到期，功能已回落到基础版（你的数据全部保留）。输入激活码可立即恢复对应档位。',
      '试用到期',
      { confirmButtonText: '输入激活码', cancelButtonText: '知道了', type: 'warning' }
    ).then(() => router.push({ path: '/settings', query: { tab: 'support', section: 'sec-update' } })).catch(() => {})
    return
  }
}
let trialWatchTimer = null
function startTrialWatch() {
  window.addEventListener('focus', onTrialFocus)
  trialWatchTimer = setInterval(() => {
    try { trialNotify(tierStore.checkTrialNow()) } catch (_) { /* 检查失败不影响使用 */ }
  }, 10 * 60 * 1000)
}
function onTrialFocus() {
  try { trialNotify(tierStore.checkTrialNow()) } catch (_) { /* 检查失败不影响使用 */ }
}
function stopTrialWatch() {
  window.removeEventListener('focus', onTrialFocus)
  if (trialWatchTimer) { clearInterval(trialWatchTimer); trialWatchTimer = null }
}

onMounted(async () => {
  // 导出水印（B1-2）：只取班级名称 + 辅导员名称，跟着当前 settings 实时变化。
  setExportMetaProvider(() => {
    const s = store.settings || {}
    return {
      className: s.workspaceClass || s.workspace?.className || s.className || '',
      counselorName: s.counselorName || s.counselor || s.userName || ''
    }
  })
  // 诊断事件只做转发；脱敏和落盘都在主进程。浏览器模式下客户端自己退化为内存环。
  stopDiagnostics = installDiagnostics({
    getRoute: () => route.fullPath,
    getVersion: () => APP_VERSION
  })
  // 首屏打点（J6）：挂载完成时刻
  markBoot('vueMounted')
  // 时间轮询（J3）：日期 / 问候 / 逾期 / 预警的"按天"结论靠它跨天刷新
  startNowTick()
  // 本地模型预热已搬走（J4）：改为首次打开 AI 时才预热（utils/ai/warmup.js）——
  // 不用 AI 的人不再为 4B/8B 常驻内存买单，启动路径也少一次几秒的加载。
  // 授权状态（1.1+1.2）：主进程验签结果刷新 tierStore + 试用记录/到期检查 ——
  // 放在最前面、不 await。未打包/浏览器模式返回 no-electron，函数内部收敛。
  try { const r = await tierStore.refreshLicense(); trialNotify(r) } catch (_) { /* 授权刷新失败不阻塞启动 */ }
  startTrialWatch()
  // 自动更新（批次五 · 7d）：订阅状态 + 主动取一次全量。
  // 放在**最前面**、且不 await 它的结果：主进程可能在界面起来之前就已经查过了，
  // 而那段结果只存在于主进程那边的状态里 —— 晚问一秒，界面就多一秒显示"尚未检查"。
  // 失败（浏览器模式等）不用管：函数内部会收敛，界面自然什么都不弹。
  startUpdateWatch()
  if (!store.dbReady) {
    await store.initStore()
  }
  // 班委端入站接线必须活在外壳层：离开协作页仍需接收推送和附件落档。
  if (isCadreEdition && store.dbReady) {
    const { ensureSyncIncoming } = await import('./apps/cadre/syncIncomingService')
    ensureSyncIncoming({ store, isMonitor: cadreIsMonitor })
  }
  // 数据可用时刻（J6）：dbReady 往往才是"看起来卡住"的那一段
  markBoot('dbReady')
  // 记录材料 30 天清理：只处理已软删除到期的附件；不 await 启动。
  void cleanupDeletedAttachments(store)
  checkStudentIdPrompt()
  rememberNavigationPath(route.path)
  try {
    // A-5：先把照片桶从 IndexedDB 装进内存缓存，再跑内联照片迁移。
    await initPhotos()
    // 写不进桶时（配额满）**不清主记录里的照片**，但这件事必须说出来 ——
    // 否则用户看到的是「照片某天自己没了」（评审 0.3）。
    const pr = migratePhotoAssets(store)
    if (pr && pr.ok === false) ElMessage.warning(pr.error || '照片整理失败，照片仍留在档案里')
  } catch (_) { /* 迁移失败不阻塞启动；写不进去的情况已由上面那条提示覆盖 */ }
  // B1-1：启动自动体检（防抖，别和启动其它动作抢 CPU）；只在**新增**高优先级问题时提示。
  // 签名记在 localStorage（UI 状态），首次只记基线、不打扰。
  setTimeout(() => {
    try {
      const health = runAutomatedHealth(
        store,
        typeof localStorage !== 'undefined' ? localStorage : null
      )
      if (health.notify) {
        ElMessage.info(`数据体检发现 ${health.summary.high} 类高优先级问题，可在「设置-数据质量」查看和处理`)
      }
    } catch (_) { /* 体检失败不阻塞启动 */ }
  }, 1200)
  // 旧数据检测（批次六 · 8b）：必须在 initStore **之后**、且不 await 它的结果 ——
  // 它要判的就是"装载完的库里有没有东西"。库里有数据时它什么都不做（连扫描都不发）。
  recoveryPrompt.value?.check()
  maybeAutoBackup()
  // 连接外部网络的开关（批次八 · 8A）：先取一次真实状态 —— 它决定资讯页那句
  // 说明、以及下面自动采集要不要真的抓。**要 await**：不等的话自动采集会在
  // "还没问到开关"时就先跑一轮，而那时的默认值不是主进程的真实值。
  await refreshNetState()
  stopNetWatch = startNetWatch()
  // 自动采集（批次八 · 10b）：必须在 initStore **之后** —— 至少要先知道
  // 有没有开着自动检查的源，才知道该不该把主进程那个钟武装起来。
  feedAutoCheck.start()
  // P8：启动快照一次预警趋势（首页“较上月”用）；通知铃铛已在 v3.1.1 移除
  try {
    snapshotAlertTrend(store)
  } catch (_) { /* 快照失败不阻塞启动 */ }
})

// P13：全局快捷键 —— ? 或 Ctrl+/ 打开快捷键帮助
const shortcutHelpVisible = ref(false)
const shortcutHelpMounted = ref(false)
function openShortcutHelp () {
  shortcutHelpVisible.value = true
  shortcutHelpMounted.value = true
}

function onCommandHelp() {
  // 命令面板是模态层；打开帮助时先收掉它，避免两个浮层叠在一起、Esc 语义混乱。
  commandPaletteVisible.value = false
  openShortcutHelp()
}

// Ctrl+K 由常驻外壳接管：面板未挂载时负责挂载；已打开时负责关闭。
const commandPaletteVisible = ref(false)
const commandPaletteMounted = ref(false)
function toggleCommandPalette() {
  commandPaletteVisible.value = !commandPaletteVisible.value
  if (commandPaletteVisible.value) commandPaletteMounted.value = true
}

/**
 * 正在打字的地方（输入框 / 文本域 / 下拉 / 可编辑区域）不该被快捷键截胡。
 *
 * 「?」是所有快捷键里唯一一个**本身就是字符**的：老师写谈话记录时打一个英文问号，
 * 旧写法会 preventDefault 把它吃掉并弹出帮助面板 —— 那个问号永远打不出来，
 * 而且面板盖住正在写的表单。Ctrl+/ 与 Alt+数字不产生字符，但同样不该在打字时抢焦点。
 */
function isTypingTarget (el) {
  if (!el || !el.tagName) return false
  const tag = el.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select'
    || el.isContentEditable === true
}

function isVisibleElement(el) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return false
  const rect = el.getBoundingClientRect()
  const style = window.getComputedStyle(el)
  return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden'
}

function focusPageSearch() {
  const candidates = document.querySelectorAll(
    '.app-main input[placeholder*="搜索"], .app-main input[aria-label*="搜索"], .app-main textarea[placeholder*="搜索"], .app-main [role="searchbox"]'
  )
  for (const el of candidates) {
    if (!isVisibleElement(el) || el.disabled) continue
    el.focus()
    if (typeof el.select === 'function') el.select()
    return true
  }
  return false
}

function triggerPageNewAction() {
  const candidates = document.querySelectorAll('.app-main button, .app-main [role="button"]')
  for (const el of candidates) {
    const text = String(el.textContent || '').trim()
    const disabled = el.disabled || el.getAttribute('aria-disabled') === 'true' || el.classList?.contains('is-disabled')
    if (disabled || !isVisibleElement(el)) continue
    if (!/^(新增|新建|添加|登记|录入)/.test(text)) continue
    el.click()
    return true
  }
  return false
}

function onGlobalKeydown (e) {
  // Ctrl+K 是组合键，即使焦点在输入框中也应可用；因此要放在输入态保护之前。
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault()
    toggleCommandPalette()
    return
  }

  // 窄屏导航抽屉：Esc 关闭（放在输入态保护之前——侧栏打开时焦点已移进侧栏）
  if (isMobile.value && mobileNavOpen.value && e.key === 'Escape') {
    e.preventDefault()
    closeMobileNav()
    return
  }

  if (isTypingTarget(e.target)) return
  if (e.key === '?' || ((e.ctrlKey || e.metaKey) && (e.key === '/'))) {
    e.preventDefault()
    shortcutHelpVisible.value = !shortcutHelpVisible.value
    return
  }
  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/') {
    if (focusPageSearch()) e.preventDefault()
    return
  }
  if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'n' || e.key === 'N')) {
    if (triggerPageNewAction()) e.preventDefault()
    return
  }
  // Alt + 1..9：跳转当前导航前 9 项（置顶 / 最近访问优先，与 ShortcutHelp 动态展示一致）
  if (e.altKey && e.key >= '1' && e.key <= '9') {
    const target = navigationShortcutItems(getMenus({ allow: visibleByTier, access: canAccessDomain }), store.settings)[Number(e.key) - 1]?.path
    if (target && router.currentRoute.value.path !== target) {
      e.preventDefault()
      router.push(target)
    }
  }
}

// P8：业务数据变化后节流刷新预警趋势（学生/谈话/成绩/预警等任一集合变更都会触发）
//
// 盯的是 store 的 `dataRevision` 而不是 `store.$state`。原来的写法是
// `watch(() => store.$state, cb, { deep: true })`：deep 让 Vue 递归遍历
// **全部集合的每一个字段**来注册依赖（成绩 5000 条、心理近 2000 条……），
// 一次写入就要把几万条数据摸一遍，而回调里又是全量预警扫描 ×2。
//
// dataRevision 由 store 的 markDirty 递增，而 markDirty 是数据写入的唯一漏斗
// （见 appStore 里那段说明）。用它当信号，依赖注册是 O(1) 的一次数字读取，
// 触发时机与原来等价。
//
// v3.1.1：通知铃铛/桌面通知已移除，这里只保留趋势快照。
let rescanTimer = null
watch(
  () => store.dataRevision,
  () => {
    clearTimeout(rescanTimer)
    rescanTimer = setTimeout(() => {
      try {
        snapshotAlertTrend(store)
      } catch (_) { /* 同上 */ }
    }, 4000)
  }
)

// 跨天刷新（J3）：以"天"为单位的结论（逾期、超期未谈、"已 N 天无记录"、预警趋势快照）
// 要跟着新的一天走 —— 否则挂托盘过夜后，界面停在昨天的数字上（用户实测）。
watch(todayTick, () => {
  try {
    snapshotAlertTrend(store)
  } catch (_) { /* 与 dataRevision 那条同一纪律：失败不阻塞界面 */ }
})

// 自动备份：距上次成功备份超过 1 天（R2-2 每日）则静默备份一次，防误删/库损坏后无备份可用。
// 不弹对话框、不打扰；成功只出一条轻提示并更新首页「备份状态」。
//
// 失败必须**看得见**（F5）：以前这里是个空 catch，于是"自动备份停在某个只读盘上"
// 在界面上零痕迹 —— 用户以为一直在备份，直到真需要恢复时才发现最新一份是三个月前的。
// 一天最多提醒一次：备份失败通常是持续性的（盘没插、权限没了），
// 每次启动都弹会把它变成噪音，用户很快就会条件反射地关掉。
async function maybeAutoBackup() {
  try {
    const last = store.settings?.lastBackupAt
    const days = last ? (Date.now() - new Date(last).getTime()) / 86400000 : Infinity
    if (days < 1) return
    // 取调用前的失败时间：autoBackupFlow 失败时会把它刷成"现在"，
    // 事后再读就永远是今天，天天都判定成"刚提醒过"、一句话都不说。
    const lastNag = store.settings?.lastBackupFailedAt
    const r = await autoBackupFlow(store)
    if (r?.ok) {
      ElMessage.success(`已自动备份：${r.path}`)
      return
    }
    // 空库跳过（批次六 · 8b）：没有东西可备份，写出去只会覆盖掉可能还救得回来的那一份。
    // 这不是失败，不该报红字；也不能当成备份成功（lastBackupAt 保持原样，
    // 于是数据真的来了之后这一次备份不会被"7 天内"挡住）。
    if (r?.skipped) return
    if (r?.canceled) return
    if (lastNag && toDateStr(new Date(lastNag)) === toDateStr()) return
    ElMessage.warning({
      message: `自动备份失败：${r?.error || '未知原因'}。数据仍在，但没有新的备份文件。` +
        '可到「设置 → 数据与备份」换一个备份目录。',
      duration: 8000
    })
  } catch (e) {
    // 连 autoBackupFlow 自己都没接住的异常也要留痕。继续吞掉的话，
    // 表现与"备份一切正常"完全一样，而这正是一个备份功能最不该有的失败方式。
    console.warn('[备份] 自动备份异常：', e)
  }
}

// 关窗/切后台时立即落盘。平时写操作是防抖的，不补这一步会丢最后几秒的编辑。
const onBeforeUnload = () => store.saveNow()
const onVisibilityChange = () => {
  if (document.visibilityState === 'hidden') store.saveNow()
}
window.addEventListener('beforeunload', onBeforeUnload)
document.addEventListener('visibilitychange', onVisibilityChange)
onBeforeUnmount(() => {
  stopDiagnostics?.()
  stopDiagnostics = null
  stopTrialWatch()
  // 时间轮询（J3）：卸了就不该再转
  stopNowTick()
  window.removeEventListener('beforeunload', onBeforeUnload)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  // 采集的心跳也要退订（批次八 · 10b）。不退的话重新挂载一次会订阅第二遍，
  // 于是一个心跳下来跑两轮检查 —— 表现是"偶尔对同一个地址连发两次请求"，
  // 而它只在热更新/反复挂载时才出现，最难查。
  feedAutoCheck.stop()
  // 订阅本身也要退。与上面那条同理：不退的话重新挂载会订阅第二遍，
  // 一个 net:changed 下来处理两回。
  stopNetWatch()
})

/**
 * 源一变就重新算该不该有钟（批次八 · 10b）：新增 / 删除 / 拨开关 / 改频率 /
 * 改地址或选择器（最后两项会让一条"规则不完整"的源变成可跑的）。
 *
 * 签名字符串里带上 listUrl 与选择器，是因为 validateRule 会读它们 ——
 * 只盯 id/enabled/interval 的话，用户把一条开着但地址填错的源修好之后，
 * 钟不会武装，而界面看起来一切正常。
 *
 * 不用 deep watch 整个 feedSources：refresh() 是幂等的，签名不变就不会有事，
 * 而 deep watch 会在每次 lastChecked 写回时也触发一遍（见 autoCheck 的说明）。
 */
watch(
  () => (store.feedSources || [])
    .map(s => `${s.id}|${s.enabled ? 1 : 0}|${s.intervalDays}|${s.listUrl}|${JSON.stringify(s.selectors || {})}`)
    .join('~'),
  () => { feedAutoCheck.refresh() }
)
</script>

<!--
  外壳样式不在这里 —— 已在 styles/layout.css（全局导入，不能改成 scoped：
  .nav-group-items / .collapsed .nav-item / .page-fade-* 都跨组件边界，
  详见该文件顶部的说明）。
-->

<style scoped>
/* 数据就绪前的骨架（J5）——本组件私有，不进 layout.css */
 .app-skeleton { display: flex; flex-direction: column; gap: 16px; padding: 8px 4px; }
 .app-skeleton__rows { display: flex; flex-direction: column; gap: 16px; }
.app-skeleton__row {
  height: 72px; border-radius: 12px;
  background: linear-gradient(90deg, var(--card-2, #fafafa) 25%, var(--line-2, #f0f0f0) 37%, var(--card-2, #fafafa) 63%);
  background-size: 400% 100%;
  animation: app-skel 1.4s ease infinite;
}
@keyframes app-skel { 0% { background-position: 100% 50% } 100% { background-position: 0 50% } }
.student-id-prompt {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin: 0 0 12px; padding: 10px 14px;
  border: 1px solid var(--accent-line, var(--line)); border-radius: var(--r-sm);
  background: var(--accent-soft, var(--card-2));
}
.student-id-prompt__text { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: var(--text-2); }
.student-id-prompt__text strong { font-size: 13px; color: var(--text-1); }
.student-id-prompt__actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
@media (max-width: 720px) {
  .student-id-prompt { align-items: flex-start; flex-direction: column; }
}
</style>
