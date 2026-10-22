/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="settings-view">
    <PageHeader title="设置" subtitle="管理个人资料、工作范围、数据安全与本机运行状态">
      <template #actions>
        <div class="settings-search">
          <el-input
            v-model="settingsQuery"
            clearable
            placeholder="搜索设置项，如：备份、模型、邮箱…"
            aria-label="搜索设置项"
            class="settings-search__input"
          >
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <div v-if="settingsQuery.trim()" class="settings-search__results">
            <button
              v-for="item in filteredSections"
              :key="item.key"
              type="button"
              class="settings-search__item"
              @click="goSection(item)"
            >
              <span class="settings-search__item-tab">{{ tabLabel(item.tab) }}</span>
              <span class="settings-search__item-sep" aria-hidden="true">›</span>
              <span class="settings-search__item-title">{{ item.title }}</span>
            </button>
            <div v-if="!filteredSections.length" class="settings-search__empty">没有匹配的设置项</div>
          </div>
        </div>
      </template>
    </PageHeader>

    <div class="settings-tabs" role="tablist" aria-label="设置分区">
      <button
        v-for="(tab, index) in SETTINGS_TABS"
        :id="'settings-tab-btn-' + tab.key"
        :key="tab.key"
        type="button"
        role="tab"
        class="settings-tab"
        :class="{ 'is-active': activeSettingsTab === tab.key }"
        :aria-selected="activeSettingsTab === tab.key"
        :aria-controls="'settings-tab-' + tab.key"
        :tabindex="activeSettingsTab === tab.key ? 0 : -1"
        @click="selectSettingsTab(tab.key)"
        @keydown="onTabKeydown($event, index)"
      >
        <el-icon><component :is="tab.icon" /></el-icon>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <div class="settings-stack">
      <div class="settings-content">
      <section v-show="activeSettingsTab === 'profile'" id="settings-tab-profile" role="tabpanel" :aria-labelledby="'settings-tab-btn-profile'" class="settings-pane settings-pane--profile">
        <div class="settings-section-heading">
          <h3>个人资料、班级与学期</h3>
          <span>决定首页问候、班级筛选和全站默认工作范围。</span>
        </div>
        <SettingsProfilePane :ctx="profilePaneCtx" section="profile" />
      </section>

      <section v-show="activeSettingsTab === 'security'" id="settings-tab-security" role="tabpanel" :aria-labelledby="'settings-tab-btn-security'" class="settings-pane">
        <div class="settings-section-heading">
          <h3>安全与隐私</h3>
          <span>界面锁只保护本机访问，不改变数据存储位置。</span>
        </div>
        <SettingsProfilePane :ctx="profilePaneCtx" section="lock" />
      </section>

      <section v-show="activeSettingsTab === 'ai'" id="settings-tab-ai" role="tabpanel" :aria-labelledby="'settings-tab-btn-ai'" class="settings-pane">
        <div class="settings-section-heading">
          <h3>AI 与模型</h3>
          <span>管理本地模型、联网权限和回答方式。</span>
        </div>
        <SettingsAiPane />
      </section>

      <section v-show="activeSettingsTab === 'data'" id="settings-tab-data" role="tabpanel" :aria-labelledby="'settings-tab-btn-data'" class="settings-pane">
        <div class="settings-section-heading">
          <h3>数据与备份</h3>
          <span>备份、恢复、导出和本机数据位置都集中在这里。</span>
        </div>
        <SettingsDataPane
          :ctx="dataPaneCtx"
          @update:demo-mode="demoMode = $event"
          @update:logs-retention-days="logsRetentionDays = $event"
        />
      </section>

      <section v-show="activeSettingsTab === 'support'" id="settings-tab-support" role="tabpanel" :aria-labelledby="'settings-tab-btn-support'" class="settings-pane">
        <div class="settings-section-heading">
          <h3>支持与关于本程序</h3>
          <span>数据体检、更新、授权、帮助反馈和开发者信息。</span>
        </div>
        <DataCheckPanel collapsed />
        <SettingsAboutPane :ctx="aboutPaneCtx" />
      </section>
      </div>
    </div>

    <!-- 意见反馈（批次四 · 4B）：正文拼装与校验都在 utils/feedback.js 里 -->
    <FeedbackDialog
      v-model:visible="feedbackVisible"
      :app-info="feedbackAppInfo"
      :email="feedbackEmail"
      :on-save-package="saveFeedbackPackage"
      @update:email="saveFeedbackEmail"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch, nextTick } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { isElectron, getAppVersion, getUserDataPath, getStorageInfo, chooseBackupDirNative, factoryResetElectron, factoryResetInfo, exportDiagnostics, openPath, getLockState, setLockPin, clearLockPin, setLockPolicy } from '../utils/ebridge'
import { formatBytes } from '../utils/formatBytes'
// 演示模式脱敏（第 6 期）：开关的判据只有 demoModeOn 一处，导出点也读它
import { demoModeOn } from '../utils/demoMask'
import { getRuntimeErrors } from '../utils/rendererErrors'
import { useRoute, useRouter } from 'vue-router'
import PageHeader from '../components/common/PageHeader.vue'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import { exportBackupFlow, importBackupFlow, validateBackupFlow, autoBackupFlow, exportMigrationBackupFlow } from '../utils/backupFlow'
import { listPreUpdateBackups, rollbackFromPreUpdate } from '../utils/preUpdateBackup'
import { backupStateOf } from '../utils/backup'
import { migrationBackupInfo, peekMigrationBackupInfo, clearMigrationBackup } from '../utils/migrationBackup'
import { runFactoryResetSteps } from '../utils/factoryReset'
import { readableIpcError } from '../utils/ipcError'
import { relativeTime, TERM_OPTIONS } from '../utils/dates'
import { termOptions } from '../utils/term'
import { APP_VERSION, LANDING_URL } from '../utils/version'
import { LOG_RETENTION_DEFAULT, pruneLogs } from '../utils/operationLog'
import { DEFAULT_FEEDBACK_EMAIL } from '../utils/feedback'
import { dataStatsOf, buildDiagnosticsPayload } from '../utils/diagnosticsExport'
import { exportDiagnosticPackage } from '../utils/ebridge'
import { useTierStore } from '../features/tierStore'
import FeedbackDialog from '../components/feedback/FeedbackDialog.vue'
import { managedClasses, classInfoOf, classInfoPatch, toClassNameList } from '../utils/classList'
// 批次六：「本地模型」「数据体检」从侧边栏搬进设置页（批次九并栏后分别在
// 第 2 栏「模型与联网」与第 3 栏「数据与备份」）。
// 搬的是**同一份组件**，不是复制一份内容 —— 单独那一页（/models、/health）
// 也还在（隐藏了侧边栏入口），两处渲染同一个东西，不会各自长歪。
// v2.5.7：AI 栏与「详细信息」各自独立成组件，Settings 只负责导航与状态。
import SettingsAiPane from '../components/settings/SettingsAiPane.vue'
import SettingsDataPane from '../components/settings/SettingsDataPane.vue'
import SettingsAboutPane from '../components/settings/SettingsAboutPane.vue'
import SettingsProfilePane from '../components/settings/SettingsProfilePane.vue'
import DataCheckPanel from '../components/settings/DataCheckPanel.vue'
import { ensureNet } from '../utils/netAccess'
import {
  updateState,
  updateStatusText,
  updateStatusType,
  canCheckNow,
  checkForUpdate,
  downloadUpdate,
  installUpdate,
  setUpdateStrategy,
  STRATEGY_LABELS
} from '../utils/updaterClient'

const store = useAppStore()
const route = useRoute()
const router = useRouter()

// ===== 设置页结构（批次六立 · 批次九并成 4 栏 · M 批收成 3 栏）=====
// 原先是一个 el-tabs（常用设置 / 系统管理），内容按"是哪一批加进来的"堆在
// 两个 pane 里 —— 结果"系统管理"那一屏塞了十来张卡，想找"备份"得先猜它在哪一屏。
// 批次六按类分了 7 栏，可栏分得太细：显示（一个三选一）、网络（一个开关）
// 这种**一控件的栏**各占一整页九成留白，而「数据与备份」一栏塞了四块内容。
// 找"改深色"要点进「显示」、找"改名字"要点进「个人信息」—— 用户得先猜栏名。
// 批次九按"用户想干什么"并成 4 栏，M 批继续收成「常用 / 数据 / 关于」3 栏。
// 模型与联网进常用；授权、更新、反馈进关于。
// 栏目键与文案只写在这里，模板按数组渲染：加一栏不用改两处。
const SETTINGS_TABS = [
  { key: 'profile', label: '个人资料与班级', icon: 'User' },
  { key: 'security', label: '安全与隐私', icon: 'Lock' },
  { key: 'ai', label: 'AI 与模型', icon: 'Cpu' },
  { key: 'data', label: '数据与备份', icon: 'FolderOpened' },
  { key: 'support', label: '支持与关于', icon: 'QuestionFilled' }
]
const SETTINGS_TAB_KEYS = SETTINGS_TABS.map(t => t.key)

// ===== 设置搜索（2.3.4）：栏内卡片定位。kw 是"用户会怎么叫它"的常见说法。 =====
const SETTINGS_SECTIONS = [
  { key: 'sec-profile', tab: 'profile', title: '基本信息', kw: '姓名 学校 学院 性别 年级 班级 身份' },
  { key: 'sec-class', tab: 'profile', title: '班级概览', kw: '班级 班级档案 名单 学生 人数' },
  { key: 'sec-semester', tab: 'profile', title: '学期与摸排', kw: '学期 摸排 心理 开学 日期 时间 周次' },
  { key: 'sec-lock', tab: 'security', title: '界面锁', kw: '界面锁 锁屏 PIN 密码 找回码 安全 启动密码 上锁' },
  { key: 'sec-models', tab: 'ai', title: '模型与联网', kw: '模型 本地模型 AI 联网 网络 下载 连接' },
  { key: 'sec-backup', tab: 'data', title: '换机与备份', kw: '备份 换机 导出 导入 恢复 存档' },
  { key: 'sec-export', tab: 'data', title: '导出与迁移', kw: '导出 加密 模板 演示模式 运行报告' },
  { key: 'sec-autobackup', tab: 'data', title: '自动备份', kw: '自动备份 目录 立即备份 备份目录' },
  { key: 'sec-maintenance', tab: 'data', title: '高级维护', kw: '恢复出厂 操作日志 保留 数据条数 维护 高级' },
  { key: 'sec-storage', tab: 'data', title: '存储位置', kw: '存储 空间 清理 数据 体积' },
  { key: 'sec-license', tab: 'support', title: '授权与升级', kw: '授权 档位 升级 会员 密钥 激活 挡位' },
  { key: 'sec-help', tab: 'support', title: '支持与诊断', kw: '帮助 反馈 意见 邮箱 诊断 环境 错误' },
  { key: 'sec-update', tab: 'support', title: '软件更新', kw: '关于 版本 更新 开发者 学校 学院 版权 详细信息 诊断' }
]
const settingsQuery = ref('')
const filteredSections = computed(() => {
  const q = String(settingsQuery.value || '').trim().toLowerCase()
  if (!q) return []
  return SETTINGS_SECTIONS.filter(s => {
    const hay = `${s.title} ${s.kw}`.toLowerCase()
    return q.split(/\s+/).every(part => hay.includes(part))
  })
})
function tabLabel(key) {
  return SETTINGS_TABS.find(t => t.key === key)?.label || key
}
function goSection(s) {
  settingsQuery.value = ''
  if (activeSettingsTab.value !== s.tab) activeSettingsTab.value = s.tab
  // 折叠项先展开再滚动；监听在 SettingsDataPane（settings:expand）。
  window.dispatchEvent(new CustomEvent('settings:expand', { detail: s.key }))
  nextTick(() => {
    const el = document.getElementById(s.key)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    el.classList.add('settings-card--flash')
    setTimeout(() => el.classList.remove('settings-card--flash'), 2000)
  })
}

// 支持 /settings?tab=models 这种直达：AI 面板的空态指路、试用徽章的「去设置」、
// 试用到期的提示都往这儿跳。老的栏目名留作别名 ——
//   class / display / common 仍在「个人与安全」；
//   models / net 现在落到独立的「AI 与模型」栏（不再是第一栏）；
//   sys / tier 都落在「关于本程序」。
// 认不出来的值一律回第一栏，而不是把页面留在一片空白上。
const LEGACY_TAB_ALIAS = {
  common: 'profile',
  class: 'profile',
  display: 'profile',
  models: 'ai',
  net: 'ai',
  about: 'support',
  sys: 'support',
  tier: 'support'
}
function normalizeTab(raw) {
  const t = LEGACY_TAB_ALIAS[raw] || raw
  return SETTINGS_TAB_KEYS.includes(t) ? t : 'profile'
}

const activeSettingsTab = ref(normalizeTab(route.query.tab))
function onTabKeydown(event, index) {
  const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
  if (!keys.includes(event.key)) return
  event.preventDefault()
  let next = index
  if (event.key === 'ArrowLeft') next = (index - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length
  if (event.key === 'ArrowRight') next = (index + 1) % SETTINGS_TABS.length
  if (event.key === 'Home') next = 0
  if (event.key === 'End') next = SETTINGS_TABS.length - 1
  const tab = SETTINGS_TABS[next]
  selectSettingsTab(tab.key)
  nextTick(() => document.getElementById('settings-tab-btn-' + tab.key)?.focus())
}

function selectSettingsTab(key) {
  const tab = normalizeTab(key)
  if (activeSettingsTab.value !== tab) activeSettingsTab.value = tab
  if (route.query.tab !== tab || route.query.section) {
    const query = { ...route.query, tab }
    delete query.section
    router.replace({ query })
  }
  nextTick(() => document.querySelector('.settings-content')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}
// 地址栏里的 tab 变了（含页内自己 push）就跟着切。
// 单列设置不再隐藏其他分区，地址栏只负责把页面滚到对应分区。
function scrollToSettingsTab(raw, behavior = 'smooth') {
  const tab = normalizeTab(raw)
  nextTick(() => {
    document.getElementById(`settings-tab-${tab}`)?.scrollIntoView({ behavior, block: 'start' })
  })
}
function focusSection(key) {
  const section = SETTINGS_SECTIONS.find(s => s.key === key)
  if (!section) return
  activeSettingsTab.value = normalizeTab(section.tab)
  nextTick(() => goSection(section))
}

watch(() => [route.query.tab, route.query.section], ([t, section]) => {
  activeSettingsTab.value = normalizeTab(t)
  if (section) focusSection(section)
  else if (t) scrollToSettingsTab(t)
}, { immediate: true })
onMounted(() => {
  if (route.query.section) focusSection(route.query.section)
  else if (route.query.tab) scrollToSettingsTab(route.query.tab, 'auto')
})

const profileFormOpen = ref([])
function toggleProfileForm() {
  profileFormOpen.value = profileFormOpen.value.includes('form') ? [] : ['form']
}

const appVersion = ref(APP_VERSION)
const isElectronMode = isElectron()
const tierStore = useTierStore()

// ===== 授权与升级（1.1；批次六压缩）=====
const licenseDialogVisible = ref(false)
const licenseCode = ref('')
const licenseError = ref('')
const licenseActivating = ref(false)

const tierLabel = computed(() => tierStore.tierLabel)
const licenseBadgeText = computed(() => {
  if (tierStore.activated) return `已激活 · ${tierStore.licenseInfo?.tier || ''}`
  if (tierStore.trial) return `试用中 · 剩 ${tierStore.trialDaysLeft} 天`
  // 降级提示：授权被吊销 / 已过期 / 绑定其他设备 都要说人话，而不是笼统的"基础版"
  if (tierStore.licenseNotice) return `已降级 · ${tierStore.licenseNotice}`
  return '基础版'
})
const licenseBadgeClass = computed(() => (tierStore.activated ? 'badge-ok' : ''))

// 卡面那一行小字。激活后是"编号 + 有效期"（主进程验签结果里的 lic / exp），
// 试用中是"还剩几天"，都没有时明说基础版差在哪 —— 留一片空白只会让人以为没读到。
const licenseLineMeta = computed(() => {
  if (tierStore.activated) {
    const info = tierStore.licenseInfo || {}
    const parts = []
    if (info.lic) parts.push(`编号 ${info.lic}`)
    if (info.exp) parts.push(`有效期至 ${String(info.exp) === '9999-12-31' ? '永久' : String(info.exp).slice(0, 10)}`)
    return parts.length ? parts.join(' · ') : '已激活'
  }
  if (tierStore.trial) return `全功能可用 · 还剩 ${tierStore.trialDaysLeft} 天`
  return '基础版：完整的班级运维工具，不含 AI 助手'
})
const licenseHint = computed(() => (
  tierStore.trial
    ? '试用期录入的数据永久保留；到期回落基础版（不含 AI），随时可输入激活码转正。'
    : '激活码离线验签，不联网、不上传任何数据。'
))

/**
 * 1.4：升级档位。
 * 点击后用系统浏览器打开产品推广页（GitHub Pages 上的 landing），内含档位对比、
 * 下载与升级引导。走 `window.open` 交给主进程的 openExternalGuarded ——
 * 「连接外部网络」关着时会先弹窗问一次（与其它外链同一套闸门）。
 * 应用内那份离线档位表（utils/tierDoc.js）保留给 AI 面板的「看档位对比」用。
 */
async function goUpgrade() {
  try {
    window.open(LANDING_URL, '_blank', 'noopener')
  } catch (e) {
    ElMessage.error(`打不开升级页：${(e && e.message) || e}`)
  }
}

async function submitLicense() {
  const code = (licenseCode.value || '').replace(/\s+/g, '')
  if (!code) { licenseError.value = '请先粘贴激活码'; return }
  licenseActivating.value = true
  licenseError.value = ''
  try {
    const r = await tierStore.activate(code)
    if (r && r.ok) {
      ElMessage.success(`激活成功：${tierStore.tierLabel}`)
      licenseDialogVisible.value = false
      licenseCode.value = ''
    } else {
      licenseError.value = (r && r.reason) || '激活失败，请检查激活码'
    }
  } catch (e) {
    licenseError.value = (e && e.message) || '激活失败'
  } finally {
    licenseActivating.value = false
  }
}

// ===== 软件更新（批次五 · 7d）=====
//
// 状态本体在 utils/updaterClient.js（模块级单例，与全局更新弹窗共用同一份）。
// 这一块只做两件事：把状态画出来、把用户动作转成调用 —— 不在这里再存一份状态，
// 否则弹窗升完级、设置页还显示旧状态，两边各说各话。
const updateS = computed(() => updateState.data)
const updateStatusLabel = computed(() => updateStatusText(updateS.value))
const canCheck = computed(() => canCheckNow(updateS.value))
const updatePrimaryLabel = computed(() => {
  if (updateS.value.status === 'downloaded') return '重启安装'
  if (updateS.value.status === 'available') return '立即下载'
  return '检查更新'
})
const updatePrimaryType = computed(() => (
  updateS.value.status === 'available' || updateS.value.status === 'downloaded' ? 'primary' : 'default'
))
const strategyHint = computed(
  () => (STRATEGY_LABELS.find(o => o.value === updateS.value.strategy) || {}).hint || ''
)
const updateBusy = ref(false)
const updateActionBusy = ref(false)
const strategyBusy = ref(false)
const updatePrimaryLoading = computed(() => (
  updateS.value.status === 'available' || updateS.value.status === 'downloaded'
    ? updateActionBusy.value
    : updateBusy.value
))
const updatePrimaryDisabled = computed(() => {
  if (updateS.value.status === 'available' || updateS.value.status === 'downloaded') return updateActionBusy.value
  return !canCheck.value || updateBusy.value
})
// 桥层面的失败（没有 electronAPI、ipc 断了）：主进程那边根本没收到，所以不会有
// state.error 可显示，只能在这儿接住。
const updateError = ref('')
const updateErrorText = computed(() => updateError.value || updateS.value.error)

async function checkUpdateNow() {
  // 「连接外部网络」关着时先问一句（批次八 · 8B）。问在 checkForUpdate **之前**，
  // 不留 `updateBusy` 挂着一秒钟的空转。
  if (!(await ensureNet('update'))) return
  updateBusy.value = true
  updateError.value = ''
  try {
    const r = await checkForUpdate()
    if (!r.ok) {
      if (r.reason === 'no-electron') updateError.value = r.error || '更新通道不可用'
      return
    }
    // 只有查到一个"结论"才弹提示。checkForUpdates 返回时事件可能还没派发完，
    // 这时状态还停在 checking —— 那就不说话，让上面的标签自己变。
    const st = updateState.data.status
    if (st === 'up-to-date' || st === 'available') ElMessage.success(updateStatusText(updateState.data))
  } finally {
    updateBusy.value = false
  }
}

async function downloadUpdateNow() {
  // 同上：查出来有更新之后用户可能顺手把开关关了，这条下载同样要过闸门。
  if (!(await ensureNet('update'))) return
  updateActionBusy.value = true
  try {
    const r = await downloadUpdate()
    if (!r.ok) ElMessage.error(r.error || '下载没能开始')
  } finally {
    updateActionBusy.value = false
  }
}

async function installUpdateNow() {
  updateActionBusy.value = true
  try {
    const r = await installUpdate()
    // 成功的话这个进程马上就要退出了，通常走不到下一行；走到这儿基本就是没起来
    if (!r.ok) ElMessage.error(r.error || '安装没能启动')
  } finally {
    updateActionBusy.value = false
  }
}

function runUpdatePrimary() {
  if (updateS.value.status === 'downloaded') return installUpdateNow()
  if (updateS.value.status === 'available') return downloadUpdateNow()
  return checkUpdateNow()
}

/**
 * 改更新方式。失败时按钮**自己会回到原值** —— radio-group 绑的是状态里的
 * strategy，而状态没变（主进程拒绝了）。这就是不绑本地 ref 的理由。
 */
async function changeStrategy(value) {
  strategyBusy.value = true
  updateError.value = ''
  try {
    const r = await setUpdateStrategy(value)
    if (!r.ok) ElMessage.error(r.error || '更新方式没改成')
    else ElMessage.success('更新方式已改为「' + ((STRATEGY_LABELS.find(o => o.value === value) || {}).label || value) + '」')
  } finally {
    strategyBusy.value = false
  }
}
/**
 * 数据统计（原备份页迁入数据管理）。
 *
 * 清单本体在 `utils/diagnosticsExport.js` 的 DATA_STAT_ITEMS —— 诊断包里的
 * data-stats.json 用的是同一份。界面上显示 22 项、包里只有 18 项的话，
 * 用户会以为导出漏了。
 */
const dataStats = computed(() => dataStatsOf(store))

/**
 * 操作日志保留天数（批次四 · 4A）。改完**立刻按新口径裁一遍**并把结果写回 ——
 * 只改设置不裁，用户把 180 天调成 30 天之后，那 150 天的旧日志还会一直躺在库里，
 * 界面上写着"超过 30 天自动清理"却什么都没发生。
 */
const logsRetentionDays = ref(LOG_RETENTION_DEFAULT)

function saveLogsRetention(days) {
  const merged = { ...store.settings, logsRetentionDays: Number(days) || LOG_RETENTION_DEFAULT }
  store.settings = merged
  const before = (store.logs || []).length
  store.logs = pruneLogs(store.logs || [], { retentionDays: merged.logsRetentionDays })
  store.markDirty('logs')
  store.markDirty('settings')
  const removed = before - store.logs.length
  ElMessage.success(removed > 0 ? `保留天数已改为 ${merged.logsRetentionDays} 天，清理掉 ${removed} 条旧日志` : `保留天数已改为 ${merged.logsRetentionDays} 天`)
}

/**
 * 存储状态的一句话摘要（只给诊断报告用）。
 *
 * 这几个标记是"卡在哪一层"最快能分辨出来的东西：db 没就绪、写入报错、
 * localStorage 配额降级 —— 三种表现都是"数据看起来不对"，但原因完全不同。
 */
const storageStatus = computed(() => {
  const parts = []
  parts.push(`IndexedDB：${store.dbReady ? '已就绪' : store.dbError ? `失败（${store.dbError}）` : '未就绪'}`)
  if (store.saveError) parts.push(`最近写入失败：${store.saveError}`)
  if (store.storageDegraded) parts.push(`localStorage 降级：${store.storageDegraded}`)
  return parts.join('；')
})

// 当前学期选项：统一取自 utils/term.js（`2025-2026学年第一学期`）。
//
// 这里以前按"当前年份 ±2 × 秋/春"自己造名字 —— 这是第四套学期命名，
// 而且造出来的值和 app 其它地方（成绩、预警、学期推断）全都对不上。
//
// 现在按「今年」现算，而不是抄 dates.js 那份写死的表：那张表止于 2027-08-29，
// 之后**老师连"当前学期"都选不了** —— 而课表周次、成绩按学期筛、学期推断
// 全读这个值。表里那六个学期仍作为历史值并进来（老库里的值不该从下拉消失）。
const semesterOptions = computed(() => termOptions({
  extra: [...TERM_OPTIONS, store.settings?.semesterLabel]
}))

// 兼容旧版逗号字符串与新版数组
function toArr(v) {
  if (Array.isArray(v)) return v
  if (!v) return []
  return String(v).split(/[,，]/).map(x => x.trim()).filter(Boolean)
}
// 「管理年级」的候选值。原先是**在这里又抄了一份** `['2022级' … '2026级']`，
// 与 constants/dict.js 的 GRADES 逐字相同 —— 字典改了这里不改，两处就悄悄分家。
// 现在直接引用那一份（tests/enums.test.js ⑤ 会盯着，不许再抄回来）。
// 下拉本身是 multiple + allow-create：字典一定会过期（明年就有新年级），
// 而辅导员管的年级本来就可能不止字典里那几个。

// classes 于 2026-10-06 从这里移出：班级清单改由下面的「班级清单」卡直接读写
// `store.settings.classes`。留在这里的话会出现两份真相 —— 用户在班级卡里加了
// 一个班，再点「保存身份信息」，这个表单里那份旧数组会把新班覆盖掉。
const settingsForm = reactive({
  school: '',
  department: '',
  userName: '',
  userGender: '男',
  grade: [],
  semesterLabel: '',
  semesterStart: '',
  psychPeriod: 'month'
})

// ===== 预警规则：整块逻辑已随卡片一起撤掉（批次六）=====
// 卡片为什么撤，模板「显示」那一栏的注释写了完整理由（那些开关写进的
// settings.alertRules.disabled 全项目没有一个读者）。这里不再留半套代码：
// 留着 scanAlerts / DEFAULT_RULES 的引用只会让人以为界面上还能调。
// 老用户库里已存的 alertRules 仍被 utils/alertRules.js 读取，阈值照旧生效。

// 概要条展示
const briefInitial = computed(() => (settingsForm.userName || '?').slice(0, 1))
const gradeText = computed(() => toArr(settingsForm.grade).join('、'))
// 读 store.settings 而不是 settingsForm：班级清单那张卡直接写 store，
// 这份摘要要跟着它走（上面那条注释解释了为什么不能有两份）。
const classesText = computed(() => {
  const c = toClassNameList(store.settings?.classes)
  return c.length ? `${c.length} 个班` : ''
})

// ===== 班级清单与班级档案（2026-10-06）=====
//
// 班级从一个"学生身上的字符串"升成一件可以登记、备注、看人数的事。
// 三件事都落在一个地方：
//   · `settings.classes`  —— 登记清单（原来只在身份表单里，全站只被侧边栏
//     那行摘要读过，既不能新建也不能删）
//   · `settings.classInfo` —— 每班的班主任 / 备注 / 标签
//   · 班级成员              —— **不落库**，永远从学生表实时算（同 utils/classList.js）
//
// 不新增持久化集合的原因见计划 D1：新增集合要同步 18 处清单 + 一次
// SCHEMA_VERSION 迁移，而班级档案本质是配置、不是记录。

const newClassName = ref('')

/** 班级行：登记清单 ∪ 学生里出现过的班名，带人数与班主任 */
const classRows = computed(() => managedClasses(store).map(c => ({
  ...c,
  headTeacher: classInfoOf(store, c.className).headTeacher || ''
})))

/** 标签的可选值：所有班级已经用过的标签 —— 同一件事别让人手打两遍 */
const classTagOptions = computed(() => {
  const all = store.settings?.classInfo || {}
  return [...new Set(Object.values(all).flatMap(i => i?.tags || []))].sort()
})

/** 直接写 store.settings（不走 settingsForm，也不点保存按钮）——
 *  加一个班、补一个班主任都是**当下就生效**的小事，没有"填一半先别存"的语义。 */
function writeSettings(patch) {
  store.settings = { ...store.settings, ...patch }
  store.markDirty('settings')
}

function addClass() {
  const name = newClassName.value.trim()
  if (!name) return
  const list = toClassNameList(store.settings?.classes)
  if (list.includes(name)) {
    ElMessage.info(`「${name}」已经在清单里了`)
    return
  }
  writeSettings({ classes: [...list, name] })
  newClassName.value = ''
  ElMessage.success(`已添加「${name}」`)
}

/**
 * 取消登记 —— **不是删班**。
 *
 * 学生还在、记录还在，只是它不再算"我在名单里登记的班"。如果这个班还有学生，
 * 它照旧会以「未登记」的样子留在清单里（学生是真相），这也是为什么这个按钮
 * 不叫「删除」：一个叫删除的按钮把班删了、学生却还在，是最说不清的状态。
 */
async function unregisterClass(className) {
  try {
    await ElMessageBox.confirm(
      `「${className}」将不再算作你登记的班级。学生和记录都不会删，` +
      '如果这个班里还有学生，它会以「未登记」的样子继续留在清单里。',
      '取消登记',
      { type: 'warning', confirmButtonText: '取消登记', cancelButtonText: '保持登记' }
    )
  } catch (_) {
    return
  }
  const list = toClassNameList(store.settings?.classes).filter(c => c !== className)
  const info = { ...(store.settings?.classInfo || {}) }
  delete info[className]
  writeSettings({ classes: list, classInfo: info })
  ElMessage.success('已取消登记')
}

// 班级档案对话框
const classInfoOpen = ref(false)
// 键用 `notes` 不是 `note`：这里就是一条备注（与 Party 那个"说明 note 并存 notes"
// 的语义无关），单数 note 已被 enums.test.js ⑥ 那道棘轮禁掉——当初 org/graduate
// 就是因为写了 note 而读的时候读 notes，填了不显示。
const classInfoForm = reactive({ className: '', headTeacher: '', notes: '', tags: [] })

function openClassInfo(row) {
  const info = classInfoOf(store, row.className)
  Object.assign(classInfoForm, {
    className: row.className,
    headTeacher: info.headTeacher || '',
    notes: info.notes || '',
    tags: Array.isArray(info.tags) ? [...info.tags] : []
  })
  classInfoOpen.value = true
}

function saveClassInfo() {
  const name = classInfoForm.className
  if (!name) return
  const next = classInfoPatch(store, name, {
    headTeacher: classInfoForm.headTeacher.trim(),
    notes: classInfoForm.notes.trim(),
    tags: classInfoForm.tags
  })
  // 顺手把"还没登记但填了档案"的班登记进来 —— 用户在这个框里填了班主任，
  // 意思显然是他管这个班，不该还要他再去点一次「添加班级」。
  const list = toClassNameList(next.classes)
  const classes = list.includes(name) ? list : [...list, name]
  writeSettings({ classes, classInfo: next.classInfo })
  classInfoOpen.value = false
  ElMessage.success('班级档案已保存')
}

onMounted(async () => {
  const saved = store.settings
  if (saved) {
    Object.assign(settingsForm, {
      school: saved.school || '',
      department: saved.department || '',
      userName: saved.userName || saved.counselor || '',
      userGender: saved.userGender === '女' ? '女' : '男',
      grade: toArr(saved.grade),
      semesterLabel: saved.semesterLabel || '',
      semesterStart: saved.semesterStart || '',
      psychPeriod: saved.psychPeriod || 'month'
    })
    logsRetentionDays.value = Number(saved.logsRetentionDays) || LOG_RETENTION_DEFAULT
    feedbackEmail.value = String(saved.feedbackEmail || DEFAULT_FEEDBACK_EMAIL)
  }
  appVersion.value = await getAppVersion()
  // 默认备份目录由主进程决定（userData/backups），要问一次才显示得出来。
  // 分隔符跟随主进程返回的路径本身，不写死 —— Windows 下显示成反斜杠才像用户认识的那个路径。
  const base = await getUserDataPath()
  if (base) defaultBackupDir.value = base + (base.includes('\\') ? '\\' : '/') + 'backups'
  // 路径先拿到手（默认备份目录已经问过一次），明细另外问一次 —— 统计要递归走目录，
  // 比取一个字符串慢得多，不该拖住上面那行"路径已经显示出来"这件事。
  userDataPath.value = base || ''
  loadStorageInfo()
  // 更新前备份列表（批次六 · 8a）。同样只在桌面端有这条通道，浏览器模式下函数自己会返回。
  loadPreUpdateBackups()
  // 迁移前留底（批次六 · 8c）。落点在评审 0.4 换成了 IndexedDB，已经是异步读；
  // 启动时 prime 过一次，这里补读一次只是为了覆盖「缓存还没就绪」的窗口。
  await loadMigrationBackup()
  // 身份表单初始化完毕，之后才允许即改即存（2.3.4）
  profileFormReady = true
})

function saveSettings() {
  const merged = { ...store.settings, ...settingsForm }
  // 兼容旧键：姓名统一存 userName
  if (merged.userName) merged.counselor = merged.userName
  store.settings = merged
  store.markDirty('settings')
}

// ===== 即改即存（2.3.4）：基本信息卡改动后 500ms 自动落盘，不再点「保存」 =====
let profileFormReady = false
let profileSaveTimer = null
watch(settingsForm, () => {
  if (!profileFormReady) return
  clearTimeout(profileSaveTimer)
  profileSaveTimer = setTimeout(saveSettings, 500)
}, { deep: true })

// 顶栏“当前学期”是同一份 settings.semesterLabel。设置页开着时从顶栏切换学期，
// 这里的表单也必须跟着更新，否则下一次自动保存会把旧学期写回去。
watch(() => store.settings?.semesterLabel, (value) => {
  const next = String(value || '')
  if (next !== settingsForm.semesterLabel) settingsForm.semesterLabel = next
})

// 毕业归档的逻辑 2026-10-06 搬到了 components/student/GraduateArchiveDialog.vue
// （入口在「往届毕业生」页）。

/**
 * 演示模式（第 6 期）。
 *
 * 用**带 setter 的 computed** 而不是 ref + change 处理器：开关的真实来源只有
 * `settings.demoMode` 一处，界面只是它的一个投影 —— 两处状态迟早会不一致。
 *
 * 存在 settings 而不是 localStorage：它是「这份数据怎么被展示」的一部分，
 * 跟着备份一起走；也让每个导出点读同一个源，而不是各自去读一个 localStorage 键。
 */
const demoMode = computed({
  get: () => demoModeOn(store.settings),
  set: (v) => {
    store.settings = { ...store.settings, demoMode: !!v }
    store.markDirty('settings')
  }
})

// ===== 界面锁（2.4）=====
/**
 * 界面锁设置卡。
 *
 * 这一小块之所以存在：界面锁原先**只在首启那一次能设**，跳过之后永久没有入口，
 * 设了也没法改/没法关，忘了 PIN 更是彻底无解（LockScreen 里那句
 * 「跳过后随时可在『设置 → 应用锁』里再开」是个从来没实现过的承诺）。
 *
 * 三条纪律：
 *   · 状态只信主进程（`lock:get`）—— 哈希/盐一概不在渲染层；
 *   · **找回码明文只出现一次**：主进程只在签发那一刻返回它，之后只剩哈希。
 *     所以拿到就立刻显示、并明确告诉用户"只显示这一次"；
 *   · 主进程返回的 `lockedFor`（退避）要如实显示成"还要等多少秒"，
 *     不能一律说成"PIN 不正确"—— 那样用户会以为是自己记错了。
 */
const lockState = ref({ pinSet: false, onboarded: false, hasRecovery: false })
/** 自动上锁策略的本地镜像（J2）：来源是主进程 lock.json（见 refreshLockState） */
const lockPolicy = ref({ startupLock: true, lockOnResume: true, idleMinutes: 10 })
const lockForm = ref({ mode: '', currentPin: '', pin: '', pin2: '', error: '', busy: false })
const lockIssuedCode = ref('')
const lockNameDraft = ref(String((store.settings && store.settings.lockName) || ''))

async function refreshLockState() {
  try {
    const st = await getLockState()
    lockState.value = {
      pinSet: !!st.pinSet,
      onboarded: !!st.onboarded,
      hasRecovery: !!st.hasRecovery
    }
    // 自动上锁策略（J2）：主进程 lock.json 是唯一真源，这里只做显示与编辑
    if (st.policy) lockPolicy.value = { ...lockPolicy.value, ...st.policy }
  } catch (_) { /* 浏览器预览：保持"未开启"，下面的按钮点了会如实报错 */ }
}

/** 自动上锁策略（J2）：改动即保存到主进程（触发判定在主进程侧现读现用） */
async function saveLockPolicy() {
  const r = await setLockPolicy({ ...lockPolicy.value })
  if (r && r.ok) {
    lockPolicy.value = { ...lockPolicy.value, ...(r.policy || {}) }
    ElMessage.success('自动锁定设置已保存')
  } else {
    ElMessage.error('保存失败，请重试')
  }
}

/** 启动画面上的称呼（只作标识、不参与鉴权，与首启那个输入框同一份数据） */
function saveLockName() {
  const n = String(lockNameDraft.value || '').trim()
  if (String(store.settings?.lockName || '') === n) return
  store.settings = { ...store.settings, lockName: n }
  store.markDirty('settings')
  ElMessage.success(n ? `启动画面会称呼你「${n}」` : '已清空启动画面的称呼')
}
function resetLockNameDraft() {
  lockNameDraft.value = String(store.settings?.lockName || '')
}

function openLockForm(mode) {
  lockForm.value = { mode, currentPin: '', pin: '', pin2: '', error: '', busy: false }
}
function closeLockForm() {
  lockForm.value = { mode: '', currentPin: '', pin: '', pin2: '', error: '', busy: false }
}

/** 主进程的 reason → 一句人话（别把实现层的原因码丢给用户） */
function lockReasonText(reason, fallback) {
  if (reason === 'invalid') return 'PIN 需为 4-6 位数字'
  if (reason === 'current-pin') return '当前 PIN 不正确'
  if (reason === 'no-electron') return '网页预览模式没有界面锁'
  return fallback
}

/** 退避：主进程连错多次后会拒一段时间，必须说出来（否则用户以为密码错了） */
function lockLockedText(res) {
  const sec = Number(res && res.lockedFor) || 0
  return sec > 0 ? `连续输错太多次，请等 ${sec} 秒后再试` : ''
}

async function submitLockForm() {
  const f = lockForm.value
  const isSet = f.mode === 'set' || f.mode === 'change'
  if (isSet) {
    if (!/^\d{4,6}$/.test(f.pin)) { f.error = 'PIN 需为 4-6 位数字'; return }
    if (f.pin !== f.pin2) { f.error = '两次输入不一致，请重来'; return }
  }
  // 换 PIN 与关锁都要先验旧 PIN（主进程还会再验一遍，见 lockStore）
  if (f.mode !== 'set' && !/^\d{4,6}$/.test(f.currentPin)) { f.error = '请填当前 PIN'; return }

  f.busy = true
  f.error = ''
  try {
    const r = f.mode === 'clear'
      ? await clearLockPin(f.currentPin)
      : await setLockPin(f.pin, f.mode === 'change' ? f.currentPin : undefined)
    if (r && r.ok) {
      // 签发的新找回码：当场显示（主进程只在这一刻给得出来）
      lockIssuedCode.value = r.recoveryCode || ''
      await refreshLockState()
      closeLockForm()
      ElMessage.success(f.mode === 'clear' ? '界面锁已关闭' : (f.mode === 'change' ? 'PIN 已修改' : '界面锁已开启'))
      return
    }
    f.error = lockLockedText(r) || lockReasonText(r && r.reason, '操作失败，请重试')
  } catch (e) {
    f.error = `操作失败：${(e && e.message) || e}`
  } finally {
    lockForm.value.busy = false
  }
}

/** 和设置页其它卡一样：进页面就把真实状态拉一次（别显示上一次会话的旧状态） */
refreshLockState()

// 导出/导入流程统一在 utils/backupFlow.js（含加密、口令、落盘等待），
// 此前本页与备份页各写一份，正是"字段集不一致 + 导入不落盘"两个缺陷的来源。
function exportData() {
  return exportBackupFlow(store)
}

function exportEncryptedData() {
  return exportBackupFlow(store, { encrypted: true })
}

function importData() {
  return importBackupFlow(store)
}

function validateBackup() {
  return validateBackupFlow(store)
}

// ===== 数据与存储（批次五 · 7b）=====
const storageInfo = ref(null)
const storageBusy = ref(false)
const storageError = ref('')
/** userData 绝对路径。即使明细统计失败也要显示得出路径 —— 它是这张卡最要紧的一行。 */
const userDataPath = ref('')

const storagePathText = computed(() => storageInfo.value?.userDataDir || userDataPath.value || '')

/**
 * 目录名 → 人话。**认不出来就原样显示目录名**，不猜 ——
 * 这些名字来自 Electron 自己的约定与本应用的落点，谁也不能保证下次升级不多出一个。
 * 编一个像模像样的中文名比显示原名更糟：用户到时候按这个名字去资源管理器里找，找不到。
 */
const STORAGE_LABELS = {
  IndexedDB: '业务数据',
  'Local Storage': '浏览器本地存储',
  'Session Storage': '会话存储',
  models: '本地模型文件',
  backups: '自动备份',
  diagnostics: '运行报告',
  logs: '操作记录',
  'Crashpad': '崩溃收集',
  'blob_storage': '临时文件'
}
function storageLabel(name) {
  return STORAGE_LABELS[name] || name
}

async function loadStorageInfo() {
  if (!isElectronMode) return
  storageBusy.value = true
  storageError.value = ''
  try {
    const r = await getStorageInfo()
    if (r && r.ok) {
      storageInfo.value = r
    } else {
      // 失败时**清掉旧明细**：留着上一轮的体积数字，等于把过期数据当现在的显示
      storageInfo.value = null
      if (r && r.userDataDir) userDataPath.value = r.userDataDir
      storageError.value = (r && r.error) || '读取数据目录失败'
    }
  } catch (e) {
    storageInfo.value = null
    storageError.value = `读取数据目录失败：${(e && e.message) || e}`
  } finally {
    storageBusy.value = false
  }
}

/** 打开数据目录。主进程的 shell.openPath 失败时返回错误字符串（成功返回空串），要如实报出来。 */
async function openDataDir() {
  const dir = storagePathText.value
  if (!dir) return
  try {
    const err = await openPath(dir)
    if (err) ElMessage.error(`打开文件夹失败：${readableIpcError(err)}`)
  } catch (e) {
    ElMessage.error(`打开文件夹失败：${readableIpcError(e)}`)
  }
}

// ===== 自动备份（F1 目录 / F2 固定入口 / F5 失败可见）=====
const backupBusy = ref(false)
const defaultBackupDir = ref('')

const hasCustomBackupDir = computed(() => !!store.settings?.backupDir)
/** 展示用路径：用户选过就显示它，否则显示真实的默认目录（而不是一句"默认"） */
const backupDirDisplay = computed(() =>
  store.settings?.backupDir || defaultBackupDir.value || '应用数据目录下的 backups 文件夹'
)

/**
 * 备份状态一行 —— F5 的落点。
 *
 * 判定与首页卡片（useDashboard.backupStatus）保持一致：只有**失败晚于最后一次成功**
 * 才算"现在没有可用的新备份"。用户手动导出成功不算数，那只说明他存出去了一个文件，
 * 不代表自动备份写进得去那个目录。
 */
const backupState = computed(() => {
  const s = backupStateOf(store.settings)

  if (s.failing) {
    const base = s.everSucceeded ? `上次成功：${relativeTime(s.lastBackupAt)}` : '从未成功备份过'
    return { tone: 'fail', text: `上次自动备份：失败 ❌ ${s.error || '未知原因'}（${base}）` }
  }
  if (!s.everSucceeded) {
    // 指向的按钮得是**卡面上真看得见**的那一个：批次六把原先那排平铺的按钮收进
    // 「详情与更多操作」之后，这句话还在说"点上面的「立即备份一次」"—— 那个按钮
    // 已经折起来了，人照着点只会找不到（截图复查抓到的）。
    return { tone: 'idle', text: '上次自动备份：还没备份过 —— 距上次成功超过 7 天会自动备份；想现在留一份，点上面的「备份到文件」' }
  }
  return { tone: 'ok', text: `上次自动备份：${relativeTime(s.lastBackupAt)} ✅` }
})

async function chooseBackupDir() {
  const r = await chooseBackupDirNative()
  if (r?.canceled) return
  if (!r?.ok) {
    ElMessage.error(`无法使用该目录：${r?.error || '未知原因'}`)
    return
  }
  store.settings = { ...store.settings, backupDir: r.dir }
  store.markDirty('settings')
  ElMessage.success(`备份目录已改为：${r.dir}`)
}

/**
 * 恢复默认备份目录。
 *
 * 补二次确认（批次九）：它就在「选择目录」旁边，误点一下备份位置就换了，
 * 而用户看不出发生了什么（提示只有一行 toast）。
 * 说明里必须写清**已有的备份文件不会动** —— 不写的话，看到"恢复默认"
 * 很容易理解成"清掉现在这个目录里的东西"。
 */
async function resetBackupDir() {
  try {
    await ElMessageBox.confirm(
      '备份目录会回到默认位置。已经备份好的文件仍留在原来的文件夹里，不会被删除；' +
      '以后新的自动备份会写到默认位置。',
      '恢复默认备份目录',
      { type: 'warning', confirmButtonText: '恢复默认', cancelButtonText: '取消' }
    )
  } catch (_) {
    return // 取消：什么都不做
  }
  const next = { ...store.settings }
  delete next.backupDir
  store.settings = next
  store.markDirty('settings')
  ElMessage.success('已恢复为默认备份目录')
}

/**
 * 立刻备份一次。
 * 存在的理由就是 F5：失败了要能**马上重试**，而不用等下一次启动；
 * 换完目录也该有个当场验证"这个盘真的写得进去"的手段。
 */
async function runBackupNow() {
  backupBusy.value = true
  try {
    const r = await autoBackupFlow(store)
    if (r?.ok) {
      ElMessage.success(`已备份到：${r.path}`)
      return
    }
    if (r?.canceled) return
    ElMessage.error(`备份失败：${r?.error || '未知原因'}`)
  } catch (e) {
    ElMessage.error(`备份失败：${e?.message || e}`)
  } finally {
    backupBusy.value = false
  }
}

// ===== 迁移前留底（M3：从独立卡缩进「数据与存储」）=====
//
// 迁移失败的重试 / 当前数据导出已经在 App.vue 的全局提示条里常驻；设置页只保留
// “升级前自动留底”这一份旧数据的导出和清理，而且只在本机确实有留底或留底异常时显示。
const migrationBackupBusy = ref(false)
const migrationBackup = ref(peekMigrationBackupInfo())

const showMigrationBackupRow = computed(() => (
  !!migrationBackup.value && migrationBackup.value.reason !== 'none'
))

const migrationBackupText = computed(() => {
  const b = migrationBackup.value
  if (!b) return ''
  if (b.ok) {
    return `升级前自动留底：${relativeTime(b.at)} · ${formatBytes(b.bytes)} · ${b.rows} 条记录`
  }
  if (b.reason === 'corrupt') return `升级前留底读不出来：${b.error || '内容损坏'}`
  if (b.reason === 'unavailable') return `读不到升级前留底：${b.error || '本机存储不可用'}`
  return ''
})

async function loadMigrationBackup() {
  migrationBackup.value = await migrationBackupInfo()
}

async function exportMigrationBackup() {
  migrationBackupBusy.value = true
  try {
    await exportMigrationBackupFlow()
  } finally {
    migrationBackupBusy.value = false
  }
}

/** 清除留底。不可撤销，所以要问一次，并且说清"清了就没了"。 */
async function clearMigrationBackupAsk() {
  try {
    await ElMessageBox.confirm(
      '清掉之后，这次升级之前的原样数据在本机就再也找不到了。'
      + '如果只是想省点空间，建议先「导出」存成文件再清。确定清除吗？',
      '清除升级前的自动备份',
      { type: 'warning', confirmButtonText: '确定清除', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  migrationBackupBusy.value = true
  try {
    if (await clearMigrationBackup()) {
      await loadMigrationBackup()
      ElMessage.success('已清除迁移前的留底')
    } else {
      // 清不掉也要如实说 —— 否则用户以为清了，下次打开设置页它又在那儿
      ElMessage.error('清除失败：本机存储用不了（可能是隐私模式或磁盘只读）')
    }
  } finally {
    migrationBackupBusy.value = false
  }
}

// ===== 更新前备份与回滚（批次六 · 8a）=====
//
// 「更新前自动留一份 + 出问题能回到更新之前」。列表本身只有文件名、版本、日期、
// 体积（主进程 stat 就有，不用读文件）；**里面到底有多少学生、多少条记录**
// 要到点「回滚到这份」时才读出来 —— 那一刻的确认框里会列出全部栏目与条数
// （复用导入前那份报告），那一屏才是真正让人看清楚"这一份是什么"的地方。
const preUpdate = ref(null)        // null = 还没问过；{ ok, dir, items, keepMax, ... }
const preUpdateBusy = ref(false)
const preUpdateError = ref('')
const rollingBack = ref('')        // 正在回滚的那一份文件名（按钮转圈用）
// 批次六：列表默认收起。卡面留一行"有 N 份更新前备份 ▸"，因为它才是
// "更新出问题后能不能回到从前"这件事在页面上的唯一提示 ——
// 折进详情里就等于告诉用户"这台机器上没有后路"。
const preUpdateOpen = ref(false)

const preUpdateLabel = computed(() => {
  // 还不知道有几份时用中性说法，别先说"还没有"再改成"有 3 份"
  // —— 那一下闪烁读起来像"刚才那份备份丢了"。
  if (preUpdateBusy.value && !preUpdate.value) return '更新前备份：读取中…'
  const n = preUpdate.value?.items?.length || 0
  if (!n) return '更新前备份：还没有'
  return `更新前备份：有 ${n} 份 ${preUpdateOpen.value ? '▴' : '▾'}`
})

function togglePreUpdate() {
  preUpdateOpen.value = !preUpdateOpen.value
}

async function loadPreUpdateBackups() {
  if (!isElectronMode) return
  preUpdateBusy.value = true
  preUpdateError.value = ''
  try {
    const r = await listPreUpdateBackups()
    if (r.ok) {
      preUpdate.value = r
    } else {
      // 失败时清掉旧列表：留着上一轮的几份，用户会以为它们还在、可以回滚
      preUpdate.value = null
      preUpdateError.value = r.error || '读取更新前备份失败'
    }
  } finally {
    preUpdateBusy.value = false
  }
}

/** 20261005 → 2026-10-05。解不出来就原样显示，不猜一个日期出来。 */
function preUpdateDateText(date) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(date || ''))
  return m ? `${m[1]}-${m[2]}-${m[3]}` : String(date || '')
}

/** 文件名里那个版本是**被替换掉的那一版**，所以读作"v1.2.0 更新之前" */
function preUpdateVersionText(version) {
  const v = String(version || '')
  return !v || v === 'unknown' ? '版本未知' : `v${v} 更新之前`
}

async function rollbackTo(item) {
  rollingBack.value = item.name
  try {
    const r = await rollbackFromPreUpdate(store, item.name)
    // 取消不算失败，不必提示；成功的话回到更新前那份数据了，列表也要刷一次
    // —— 回滚会整体换掉 settings，而列表里的可见性并不依赖它，真正要刷的是
    // "回滚之后数据变了"这件事在页面上的其它数字（学生数等由 store 驱动，自动跟）。
    if (r.ok) loadPreUpdateBackups()
  } finally {
    rollingBack.value = ''
  }
}

/**
 * 导出诊断信息：把"界面侧"的这一小半交给主进程，主进程补齐环境与目录占用，
 * 写成 txt 落在 userData/diagnostics/，然后打开所在目录让用户自己拖出来。
 *
 * 只传计数与错误摘要，不传任何学生数据正文 —— 这份文件是要发给别人的。
 */
async function exportDiagnosticsInfo() {
  try {
    const counts = {}
    for (const [k, v] of Object.entries(dataStats.value)) counts[k] = v
    const r = await exportDiagnostics({
      version: appVersion.value,
      route: route.path,
      storage: storageStatus.value,
      counts,
      errors: getRuntimeErrors()
    })
    if (!r?.ok) {
      ElMessage.error(`导出失败：${r?.error || '非桌面端环境'}`)
      return
    }
    await openPath(r.dir)
    ElMessage.success('诊断信息已导出，并打开所在目录')
  } catch (e) {
    ElMessage.error(`导出失败：${e?.message || e}`)
  }
}

/* ── 帮助与反馈（批次四 · 4B / 4C） ─────────────────────────────── */

const feedbackVisible = ref(false)
const feedbackEmail = ref(DEFAULT_FEEDBACK_EMAIL)

function saveFeedbackEmailDirect() {
  const email = String(feedbackEmail.value || '').trim()
  feedbackEmail.value = email
  store.settings = { ...store.settings, feedbackEmail: email }
  store.markDirty('settings')
  ElMessage.success(email ? '接收邮箱已保存' : '已清空接收邮箱（反馈无法直发）')
}

/* ── AI 回答反馈记录（2.3.1） ──────────────────────────────────── */

const feedbackList = computed(() => {
  const list = Array.isArray(store.settings.feedbackList) ? store.settings.feedbackList : []
  return list.slice().reverse()
})

function removeFeedback(f) {
  const list = Array.isArray(store.settings.feedbackList) ? store.settings.feedbackList : []
  store.settings = {
    ...store.settings,
    feedbackList: list.filter(x => !(String(x.id) === String(f.id) && x.time === f.time))
  }
  store.markDirty('settings')
  ElMessage.success('已撤回这条标记')
}

async function copyFeedbackJson() {
  try {
    await navigator.clipboard.writeText(JSON.stringify(feedbackList.value, null, 2))
    ElMessage.success('已复制 JSON，可粘贴给开发者做回归用例')
  } catch (e) {
    ElMessage.error(`复制失败：${(e && e.message) || e}`)
  }
}

/** 隐藏入口：连点版本号 5 次解锁。解锁状态只存在内存里（重开又藏起来） */
const advancedUnlocked = ref(false)
const TAPS_TO_UNLOCK = 5
let versionTaps = 0

function tapVersion() {
  versionTaps += 1
  if (versionTaps >= TAPS_TO_UNLOCK && !advancedUnlocked.value) {
    advancedUnlocked.value = true
    ElMessage.success('高级入口已解锁')
  }
}

/** 反馈对话框里自动填的那一段环境信息（都是应用自己知道的，不让用户手打） */
const feedbackAppInfo = computed(() => ({
  应用版本: `v${appVersion.value}`,
  档位: tierStore.tierLabel,
  运行环境: isElectronMode ? 'Electron 桌面端' : '浏览器',
  当前页面: route.path
}))

async function copyEnvInfo() {
  const info = {
    ...feedbackAppInfo.value,
    数据位置: storagePathText.value || '读取中',
    存储状态: storageStatus.value || '未知'
  }
  const text = Object.entries(info).map(([k, v]) => `${k}：${v}`).join('\n')
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('环境信息已复制')
  } catch {
    ElMessage.error('复制失败，请手动选择环境信息')
  }
}

function openFeedback() {
  feedbackVisible.value = true
}

/**
 * 反馈对话框里的邮箱改完写回设置（批次六：输入框从设置页搬进了对话框）。
 * 这里同时更新本地的 feedbackEmail —— 它既是对话框 :email 的来源，
 * 也是"值没变就别吭声"的比较对象；只写 store 的话，下次打开对话框
 * 会拿旧 prop 把用户刚填的地址覆盖回去。
 */
function saveFeedbackEmail(v) {
  const email = String(v || '').trim()
  if (email === feedbackEmail.value) return
  feedbackEmail.value = email
  store.settings = { ...store.settings, feedbackEmail: email }
  store.markDirty('settings')
  ElMessage.success(email ? '接收邮箱已保存' : '已清空接收邮箱（只能用「保存反馈包」）')
}


/** 反馈对话框的「保存反馈包」（4B 的备选通道）：反馈 + 截图 + 诊断信息一个 zip */
async function saveFeedbackPackage({ text, screenshots, includeDiagnostics }) {
  const r = await exportDiagnosticPackage(buildDiagnosticsPayload({
    store,
    routePath: route.path,
    tierLabel: tierStore.tierLabel,
    activated: tierStore.activated,
    feedback: { text, screenshots, includeDiagnostics: includeDiagnostics !== false }
  }))
  if (r?.ok) await openPath(r.dir)
  return r
}

async function factoryReset() {
  // 先把"会清什么 / 会留什么"从主进程取回来（清单本体在 appIpc，界面只显示）——
  // 原先只有一句"清除所有数据，此操作不可撤销"，而那句话**不准确**：备份、授权、
  // 模型、用户自己导进来的资料都留着。含糊的措辞让用户最需要重置时不敢按，
  // 或者按了之后以为附件也没了（审计 L2）。
  const info = await factoryResetInfo()
  const keepLine = info.keeps.length ? `\n\n会保留：${info.keeps.join('、')}。` : ''
  const clearLine = info.clears.length ? `\n\n会清除：${info.clears.join('、')}。` : ''
  // 只有「确认框」该被 catch 吞掉：用户点「取消」时 EP 会 reject，那是正常路径。
  try {
    await ElMessageBox.confirm(`恢复出厂${clearLine}${keepLine}\n\n此操作不可撤销，确定继续吗？`, '恢复出厂', {
      type: 'error',
      confirmButtonText: '确定恢复',
      cancelButtonText: '取消'
    })
  } catch (_) {
    return
  }

  // 三步的实际编排在 utils/factoryReset.js —— 抽出去是为了能单测「失败被如实收集」。
  // 这一段原先整个包在 try/catch 里，任何一步抛错都被吞掉：用户做的是不可逆操作，
  // 却什么都看不到（评审 0.2）。现在任何一项没做完都会弹出来。
  //
  // 清除浏览器存储必须走 store.destroyStorage()：它会先取消挂起的写入、关闭常开连接，
  // 再删除**正确的**库名（'edu-workbench-store'）。此前直接 deleteDatabase('edu-workbench')
  // —— 删错了库，且真实数据仍在，刷新后被 loadFromStorage 重新读回。
  const { failures } = await runFactoryResetSteps({
    isElectron: isElectronMode,
    resetElectron: factoryResetElectron,
    destroyStorage: () => store.destroyStorage({ clearAll: true }),
    clearSession: () => sessionStorage.clear()
  })

  if (failures.length) {
    // 不 reload：先让用户看见这份清单（reload 会把提示一起冲掉）。
    // 删不掉的通常是正被占用的文件，关掉应用再试一次多半就好了。
    await ElMessageBox.alert(
      '恢复出厂没有完全成功，以下 ' + failures.length + ' 项未完成：\n' + failures.join('\n') + '\n\n' +
        '可能有文件正被占用。关闭程序后重试一次通常就好了。',
      '恢复出厂未完全成功',
      { type: 'error', confirmButtonText: '知道了' }
    ).catch(() => {})
    return
  }

  location.reload()
}

function downloadTemplate() {
  // 与首页引导条、学生名单页对话框里的「下载导入模板」调同一个函数：
  // 三处各写一份 blob 下载，改一处忘一处时用户拿到的就是两种表头。
  if (downloadSheetTemplate(DATA_SHEETS.students)) ElMessage.success('模板已下载')
}

/**
 * 数据栏上下文（v2.5.7）：把这一栏需要的状态与动作打成一个对象交给
 * SettingsDataPane。`reactive` 会在访问时解包 ref / computed；
 * 子组件用 `toRefs` 取回可追踪的引用，模板里仍然用原来的裸名字。
 */
const dataPaneCtx = reactive({
  store,
  isElectronMode,
  backupState,
  preUpdateLabel,
  preUpdateBusy,
  preUpdateOpen,
  preUpdateError,
  preUpdate,
  rollingBack,
  backupBusy,
  hasCustomBackupDir,
  backupDirDisplay,
  dataStats,
  logsRetentionDays,
  storageInfo,
  storagePathText,
  storageBusy,
  storageError,
  showMigrationBackupRow,
  migrationBackupText,
  migrationBackup,
  migrationBackupBusy,
  demoMode,
  exportData,
  importData,
  validateBackup,
  togglePreUpdate,
  loadPreUpdateBackups,
  preUpdateDateText,
  preUpdateVersionText,
  rollbackTo,
  exportEncryptedData,
  downloadTemplate,
  exportDiagnosticsInfo,
  copyEnvInfo,
  runBackupNow,
  chooseBackupDir,
  resetBackupDir,
  saveLogsRetention,
  factoryReset,
  openDataDir,
  exportMigrationBackup,
  clearMigrationBackupAsk,
  loadStorageInfo,
  storageLabel
})

/**
 * 「关于本程序」栏上下文（v2.5.7）：授权、帮助反馈、更新与详细信息共用这一份
 * 父组件状态。子组件只负责呈现，状态仍由 Settings 统一持有。
 */
const aboutPaneCtx = reactive({
  appVersion,
  copyEnvInfo,
  isElectronMode,
  licenseBadgeClass,
  licenseBadgeText,
  tierLabel,
  licenseLineMeta,
  licenseDialogVisible,
  licenseHint,
  goUpgrade,
  licenseCode,
  licenseError,
  licenseActivating,
  submitLicense,
  feedbackEmail,
  openFeedback,
  updateS,
  updateStatusType,
  updateStatusLabel,
  updatePrimaryType,
  updatePrimaryLabel,
  updatePrimaryLoading,
  updatePrimaryDisabled,
  runUpdatePrimary,
  updateErrorText,
  strategyBusy,
  changeStrategy,
  strategyHint,
  advancedUnlocked,
  feedbackList,
  tapVersion,
  saveFeedbackEmailDirect,
  removeFeedback,
  copyFeedbackJson
})

/**
 * 「个人与安全」栏上下文：身份摘要、班级与学期、界面锁共用 settingsForm、
 * classRows 与 lock 状态。拆成组件后状态仍由 Settings 持有，避免出现两份真相。
 */
const profilePaneCtx = reactive({
  settingsForm,
  profileFormOpen,
  toggleProfileForm,
  briefInitial,
  gradeText,
  classesText,
  classRows,
  newClassName,
  addClass,
  unregisterClass,
  classInfoOpen,
  classInfoForm,
  classTagOptions,
  openClassInfo,
  saveClassInfo,
  semesterOptions,
  lockState,
  lockPolicy,
  saveLockPolicy,
  lockNameDraft,
  saveLockName,
  resetLockNameDraft,
  lockIssuedCode,
  lockForm,
  openLockForm,
  closeLockForm,
  submitLockForm
})
</script>

<style scoped>
.settings-view { width: 100%; max-width: var(--content-max-reading); margin: 0 auto; }
.settings-stack {
  display: block;
  align-items: start;
}
.settings-tabs {
  position: sticky;
  top: 0;
  z-index: 12;
  display: flex;
  gap: 2px;
  margin: 0 0 16px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
  overflow-x: auto;
}
.settings-tab {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 11px 14px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
}
.settings-tab:hover { color: var(--text-1); }
.settings-tab.is-active {
  color: var(--accent-ink);
  border-bottom-color: var(--accent);
  font-weight: 650;
}
.settings-tab .el-icon { font-size: 15px; flex: none; }
.settings-content {
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
}

/* ===== 设置搜索（2.3.4）===== */
.settings-search { position: relative; width: 300px; max-width: 100%; margin: 0; }
.settings-search__results {
  position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 30;
  max-height: 320px; overflow-y: auto;
  background: var(--card, #fff); border: 1px solid var(--line-2);
  border-radius: 10px; box-shadow: 0 12px 30px rgba(30,41,59,0.14);
  padding: 6px;
}
.settings-search__item {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  width: 100%; padding: 9px 12px; border: 0; border-radius: 8px;
  background: transparent; cursor: pointer; font: inherit; text-align: left;
}
.settings-search__item:hover { background: var(--accent-soft, rgba(107,138,255,0.12)); }
.settings-search__item-title { font-size: 14px; color: var(--text-1); flex: 1; }
.settings-search__item-tab { font-size: 12px; color: var(--text-3); flex: none; }
.settings-search__item-sep { font-size: 12px; color: var(--text-mute); flex: none; }
.settings-search__empty { padding: 12px; font-size: 13px; color: var(--text-3); text-align: center; }
.settings-pane {
  display: block;
  padding: 24px 28px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
  box-shadow: var(--sh-xs);
}
.settings-pane + .settings-pane { margin-top: 20px; }
.settings-section-heading {
  margin-bottom: 18px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line-2);
}
.settings-section-heading p {
  margin: 0 0 5px;
  color: var(--accent-ink);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: .1em;
}
.settings-section-heading h3 {
  margin: 0;
  color: var(--text-1);
  font-size: 20px;
  font-weight: 650;
  line-height: 1.35;
}
.settings-section-heading span {
  display: block;
  margin-top: 5px;
  color: var(--text-3);
  font-size: 13px;
  line-height: 1.55;
}
.settings-pane--profile {
  display: flex;
  flex-direction: column;
}
.settings-pane--profile > :deep(.settings-card) {
  height: auto;
  display: flex;
  flex-direction: column;
}
/* 卡片退成“分区”：单块内容画布内只用标题、细线和留白组织。 */
.settings-content :deep(.settings-card) {
  margin: 0;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  background: transparent;
  border-bottom: 1px solid var(--line-2);
}
.settings-content :deep(.settings-card:last-child) { border-bottom: 0; }
.settings-content :deep(.settings-card .el-card__header) {
  padding: 16px 0 10px;
  border-bottom: 1px solid var(--line-2);
  background: transparent;
}
.settings-content :deep(.settings-card .el-card__body) { padding: 14px 0 20px; }
.settings-pane--profile > :deep(.settings-card .el-card__body) { flex: 1; }
.settings-content :deep(.ai-expression-setting) {
  margin: 0;
  padding: 14px 0;
  border: 0;
  border-bottom: 1px solid var(--line-2);
  border-radius: 0;
  background: transparent;
}
/* 本地模型那一块自带 `max-width: 1200px; margin: 0 auto`（那是给 /models 整页居中用的）。
   在设置页里它是 `.settings-pane` 这个**纵向 flex** 的子项 —— 交叉轴上的 auto 外边距
   会让它不再拉伸、按内容宽度缩到 725px，比旁边的联网卡窄 195px（截图 + 量 rect 一起看出来的：
   net 920 / hub 725 / margin 左右各 97.5）。这里把它按普通子项铺满。 */
.settings-pane :deep(.model-hub) { max-width: none; margin: 0; }

/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */
.settings-page-header { margin-bottom: 18px; }
@media (max-width: 900px) {
  .settings-tabs { position: static; }
  .settings-tab { padding: 10px 11px; }
  .settings-pane { padding: 20px; }
  .settings-search { width: 100%; max-width: none; }
}
</style>

<style>
/* 设置搜索会跳到子组件里的卡片；高亮规则必须是全局的，
   否则父组件的 scoped 属性匹配不到 Profile / Data / About 子组件的 DOM。 */
.settings-card--flash { animation: settings-flash 2s ease; }
@keyframes settings-flash {
  0%, 60% { box-shadow: 0 0 0 3px var(--accent, #6B8AFF); }
  100% { box-shadow: none; }
}
</style>
