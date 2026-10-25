/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    v-model="visible"
    :title="title"
    width="560px"
    append-to-body
    :close-on-click-modal="false"
    :close-on-press-escape="kind !== 'progress'"
    :show-close="kind !== 'progress'"
    @close="onClose"
  >
    <!-- ── 有新版本，等你决定（notify 档 / 你跳过的那个版本）────────── -->
    <div v-if="kind === 'ask'" class="upd2">
      <!-- 整句写在一行：模板里元素之间换行会被压成一个空格，
           于是中文句子中间凭空多出一个缝（"（2026-10-05） 已经发布"） -->
      <p class="upd2__lead">新版本 <b>v{{ available.version }}</b><span v-if="available.releaseDate" class="upd2__date">（{{ available.releaseDate }}）</span>已经发布。</p>
      <div class="upd2__notes-label">更新内容</div>
      <!-- 说明来自发布方，这里只做纯文本显示；没有就直说没有，不留空白框 -->
      <pre v-if="available.notes" class="upd2__notes">{{ available.notes }}</pre>
      <div v-else class="upd2__notes upd2__notes--empty">这个版本没有附更新说明。</div>
      <p class="upd2__tip">
        更新只替换程序本体，学生档案、谈话记录和设置都不会被动到；
        AI 模型也不随更新走，需要在「模型与联网」页单独下载。
      </p>
    </div>

    <!-- ── 正在下载（只有你点了「立即下载」才弹；auto 档是静默下载）──── -->
    <div v-else-if="kind === 'progress'" class="upd2">
      <p class="upd2__lead">正在下载 v{{ available.version }}…</p>
      <el-progress :percentage="percent" :stroke-width="12" />
      <div class="upd2__meta">
        <span>{{ formatBytes(progress.transferred) }} / {{ formatBytes(progress.total) }}</span>
        <span v-if="progress.bytesPerSecond">{{ formatBytes(progress.bytesPerSecond) }}/s</span>
      </div>
      <p class="upd2__tip">下载在后台进行，关掉这个窗口不影响它，可以继续用其他功能。</p>
    </div>

    <!-- ── 下好了，等你重启 ──────────────────────────────────────── -->
    <!-- 文案必须与真实行为一致：以前这里写着「下次正常退出应用时会自动完成安装」，
         而那条路（electron-updater 的 autoInstallOnAppQuit）在批次六 · 8a 已经关掉了 ——
         安装必须在应用完全活着的时候做，因为更新前那份备份只能由界面这侧写出来。 -->
    <div v-else-if="kind === 'ready'" class="upd2">
      <p class="upd2__lead">v{{ available.version }} 已经下载好，点「重启安装」后生效。</p>
      <p class="upd2__tip">
        点「重启安装」会立刻关闭并重新打开应用，正在填的内容请先保存。
        安装之前会先把当前数据备份一份（存在应用数据目录的 <code>backups</code> 里）——
        万一新版本有问题，可以到「设置 → 数据与备份 → 更新前备份」回滚回来。
      </p>
      <p class="upd2__tip">
        关掉这个窗口不会安装，更新会一直留着等你点 —— 也可以点「稍后重启」，
        下次打开应用时它还在。
      </p>
    </div>

    <template #footer>
      <div class="upd2__footer">
        <template v-if="kind === 'ask'">
          <el-button plain @click="skipThisVersion">跳过此版本</el-button>
          <el-button @click="remindLater">稍后提醒</el-button>
          <el-button type="primary" :loading="busy" @click="startDownload">立即下载</el-button>
        </template>
        <template v-else-if="kind === 'progress'">
          <el-button @click="progressOpen = false">后台继续</el-button>
        </template>
        <template v-else-if="kind === 'ready'">
          <el-button plain @click="restartLater">稍后重启</el-button>
          <el-button type="primary" :loading="busy" @click="restartNow">重启安装</el-button>
        </template>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
/**
 * 全局更新弹窗（批次五 · 7d）。
 *
 * 挂在 App.vue 那一层而不是设置页：更新的时机由主进程决定（启动 10 秒后检查、
 * 后台下载完成），用户当时可能在任何一个页面上。挂在视图里就会随路由卸载，
 * 于是"下载完了"这件事只有恰好在设置页的人才看得到。
 *
 * ## 什么时候弹，是一套明确规则（不是"有消息就弹"）
 *
 *   ask      notify 档发现新版本 / 你之前跳过的那个版本又出现了 —— 需要你决定
 *   progress **只有你点了「立即下载」**才有。auto 档是静默下载，不打扰：
 *           那条路的意义就是"别让我操心"，弹一个进度条反而违背它。
 *   ready   下载完成 —— 这是 auto 档唯一会弹的时刻（计划里写的"静默下载后提示重启"）
 *
 * 「稍后提醒」「稍后重启」都按**版本号**记：同一个版本不再弹，出现更新的版本照弹。
 * 真正"以后都别再提这个版本"是「跳过此版本」，那件事落在主进程（update-pref.json），
 * 重启也记得。
 *
 * 没有更新通道时（浏览器模式）状态一直是 idle，这里什么都不会弹。
 */
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { formatBytes } from '../../utils/formatBytes'
import { useAppStore } from '../../stores/appStore'
import { installUpdateWithBackup } from '../../utils/preUpdateBackup'
import {
  updateState,
  downloadUpdate,
  skipUpdateVersion
} from '../../utils/updaterClient'

const store = useAppStore()
const s = computed(() => updateState.data)
const available = computed(() => s.value.available || { version: '', notes: '', releaseDate: '' })
const progress = computed(() => s.value.progress || { percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 })
const percent = computed(() => Math.round(progress.value.percent || 0))

const busy = ref(false)
/** 点过「稍后提醒」的版本（同一个版本不再弹，出了新版本照弹） */
const dismissedAskFor = ref('')
/** 点过「稍后重启」的版本 */
const dismissedReadyFor = ref('')

/**
 * 弹窗当前处在哪一档。用 `kind` 而不是三组布尔量：
 * 三组布尔量可以同时为真，那种状态没有意义却一定会在某次改动里出现。
 * progressOpen 是唯一的外部开关（用户点「立即下载」时打开）。
 */
const progressOpen = ref(false)
const kind = computed(() => {
  const st = s.value.status
  const v = available.value.version
  if (st === 'available' && v && v !== dismissedAskFor.value) return 'ask'
  if (st === 'downloading' && progressOpen.value) return 'progress'
  if (st === 'downloaded' && v && v !== dismissedReadyFor.value) return 'ready'
  return ''
})

const visible = computed({
  get: () => kind.value !== '',
  // 关闭（右上角 ×、ESC）与「稍后」同义：不改变主进程的状态，只是这次不看了
  set: (v) => { if (!v) onClose() }
})

const title = computed(() => ({
  ask: '发现新版本',
  progress: '正在下载更新',
  ready: '更新已就绪'
}[kind.value] || '软件更新'))

function onClose() {
  if (kind.value === 'ask') dismissedAskFor.value = available.value.version
  else if (kind.value === 'ready') dismissedReadyFor.value = available.value.version
  else progressOpen.value = false
}

function remindLater() {
  dismissedAskFor.value = available.value.version
}

function restartLater() {
  dismissedReadyFor.value = available.value.version
}

async function startDownload() {
  busy.value = true
  // 先打开进度条再发起下载：下载事件的第一次推送可能早于 invoke 的返回
  progressOpen.value = true
  try {
    const r = await downloadUpdate()
    if (!r.ok) {
      progressOpen.value = false
      ElMessage.error(`下载没能开始：${r.error || '未知原因'}`)
    }
  } finally {
    busy.value = false
  }
}

/**
 * 重启安装（批次六 · 8a）。
 *
 * 走 installUpdateWithBackup：它**先**把当前数据备份一份，写成功了才去调安装。
 * 这一步不能省、也不能"先装再说" —— quitAndInstall 立刻结束进程，
 * 进程没了就没有第二次机会做那份备份。
 */
async function restartNow() {
  busy.value = true
  try {
    const r = await installUpdateWithBackup(store)
    // 成功的话进程立刻退出，走不到这儿；能走到就是没起来
    if (!r.ok) {
      if (r.reason === 'backup-failed') {
        ElMessage.error({
          message: `更新前备份没有成功，已取消安装：${r.error}。` +
            '可以再点一次「重启安装」，或先在「设置 → 安全与数据」里点「完整备份（含全部数据）」手动留一份。',
          duration: 8000
        })
      } else {
        ElMessage.error(r.error || '安装没能启动')
      }
    }
  } finally {
    busy.value = false
  }
}

async function skipThisVersion() {
  const v = available.value.version
  busy.value = true
  try {
    const r = await skipUpdateVersion(v)
    if (!r.ok) ElMessage.error(r.error || '没能记下"跳过"')
    else ElMessage.success(`已跳过 v${v}；以后不再提示这个版本，出了更新的版本还会提醒你`)
    dismissedAskFor.value = v
  } finally {
    busy.value = false
  }
}

/**
 * 一次下载结束（成功或失败）就把进度条复位。
 *
 * 不复位的话，下次 auto 档静默下载时会凭空弹出一个进度窗 —— 用户没点过
 * 「立即下载」，那个开关却还开着。
 */
watch(() => s.value.status, (st) => {
  if (st === 'downloaded' || st === 'error' || st === 'up-to-date') progressOpen.value = false
})
</script>

<style scoped>
.upd2__lead { margin: 0 0 10px; font-size: 14px; color: var(--text-1); line-height: 1.7; }
.upd2__date { font-size: 12px; color: var(--text-mute); }
.upd2__notes-label { font-size: 12.5px; color: var(--text-3); margin-bottom: 4px; }
.upd2__notes {
  margin: 0 0 10px; max-height: 200px; overflow: auto;
  padding: 10px 12px; border-radius: 8px;
  background: var(--card-2, #fafafa); border: 1px solid var(--line-2, #f0f0f0);
  font-family: inherit; font-size: 12.5px; line-height: 1.7; color: var(--text-2);
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.upd2__notes--empty { color: var(--text-mute); font-style: normal; }
.upd2__meta {
  display: flex; justify-content: space-between; gap: 8px;
  margin-top: 6px; font-size: 12px; color: var(--text-mute);
}
.upd2__tip { margin: 10px 0 0; font-size: 12px; line-height: 1.7; color: var(--text-mute); }
.upd2__footer { display: flex; justify-content: flex-end; gap: 8px; }
</style>
