/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!-- 班委端不提供授权与升级（R8）：整卡隐藏，激活/升级流程仍由辅导员端承担 -->
  <el-card v-if="!isCadre" id="sec-license" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">授权与升级</span>
        <span class="card-badge" :class="licenseBadgeClass">{{ licenseBadgeText }}</span>
      </div>
    </template>

    <div class="about-row">
      <div class="about-row__main">
        <span class="about-row__title">{{ tierLabel }}</span>
        <span class="about-row__meta">{{ licenseLineMeta }}</span>
      </div>
      <div class="about-row__actions">
        <el-button size="small" @click="goUpgrade">升级档位</el-button>
        <el-button type="primary" size="small" @click="licenseDialogVisible = true">
          <el-icon><Key /></el-icon> 输入激活码
        </el-button>
      </div>
    </div>
    <p class="about-note">{{ licenseHint }}</p>

    <el-dialog v-model="licenseDialogVisible" title="激活授权" width="460px" append-to-body>
      <p class="license-dialog__tip">粘贴激活码（可含空格与换行，自动清理）。激活码离线验签，不会上传任何数据。</p>
      <el-input
        v-model="licenseCode"
        type="textarea"
        :rows="5"
        placeholder="粘贴激活码…"
        @input="licenseCode = licenseCode.replace(/\s+/g, '')"
      />
      <div v-if="licenseError" class="license-dialog__error">{{ licenseError }}</div>
      <template #footer>
        <el-button @click="licenseDialogVisible = false">暂时不激活，使用基础版</el-button>
        <el-button type="primary" :loading="licenseActivating" @click="submitLicense">激活</el-button>
      </template>
    </el-dialog>
  </el-card>

  <el-card id="sec-support" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head"><span class="card-title">反馈</span></div>
    </template>

    <SettingsRow
      label="问题反馈与优化建议"
      description="写下遇到的问题、想要的功能或数据异常；导出前会先说明会携带哪些信息"
      value="离线反馈包"
      action-label="打开反馈"
      action-aria-label="打开反馈"
      @action="feedbackOpen = true"
    />

    <SupportFeedbackDialog
      v-model:visible="feedbackOpen"
      :store="props.ctx.store"
      :app-version="String(appVersion || '')"
      :tier-label="String(tierLabel || '')"
      :activated="props.ctx.licenseActivated === true"
      :route-path="route.path"
    />
  </el-card>

  <el-card id="sec-update" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">软件更新</span>
      </div>
    </template>

    <SettingsRow
      label="当前版本"
      :description="updateDescription"
      :value="updateStatusLabel"
    >
      <template #action>
        <div class="update-actions">
          <el-switch
            :model-value="updateS.strategy === 'auto'"
            :loading="strategyBusy"
            aria-label="自动检查并下载更新"
            @change="(value) => changeStrategy(value ? 'auto' : 'notify')"
          />
          <el-button
            size="small"
            :loading="updatePrimaryLoading"
            :disabled="updatePrimaryDisabled"
            @click="runUpdatePrimary"
          >{{ updatePrimaryLabel }}</el-button>
        </div>
      </template>
    </SettingsRow>

    <el-alert v-if="updateErrorText" :title="updateErrorText" type="error" :closable="false" show-icon class="update-error" />

    <!-- P-1：下载进度条（下载中才出现；空/无总大小也能显示） -->
    <div v-if="isDownloading && updateProgress" class="update-progress" aria-live="polite">
      <el-progress
        :percentage="updateProgress.percent"
        :indeterminate="updateProgress.indeterminate"
        :stroke-width="10"
        :show-text="false"
        aria-label="更新下载进度"
      />
      <div class="update-progress__meta">
        <span v-if="!updateProgress.indeterminate">已下载 {{ updateProgress.percent }}%</span>
        <span>{{ updateProgress.detail }}</span>
        <span v-if="updateProgress.speed"> · {{ updateProgress.speed }}</span>
      </div>
    </div>

    <el-collapse class="update-details">
      <el-collapse-item title="更新详情" name="details">
        <SettingsRow label="最近检查" :value="updateCheckedAtText" />
        <SettingsRow label="更新源" :value="updateSourceText" />
        <SettingsRow label="安装方式" value="下载完成后由你确认，不会自动重启" />
        <div v-if="updateS.history?.length" class="update-history">
          <div class="update-history__title">最近记录</div>
          <div v-for="(item, index) in updateS.history" :key="`${item.at}-${index}`" class="update-history__row">
            <span>{{ item.action }}</span>
            <time>{{ relativeTime(item.at) }}</time>
          </div>
        </div>
      </el-collapse-item>
    </el-collapse>
  </el-card>

  <!-- C-8：班委端恢复「恢复出厂设置」——清除本机数据、模型、备份、附件、班级工作区与界面锁；保留已激活授权与试用记录。 -->
  <el-card id="sec-reset" shadow="never" class="settings-card">
    <SettingsRow
      label="恢复出厂设置"
      :description="isCadre
        ? '清除本班数据、模型、备份、附件、班级工作区与界面锁；保留已激活授权与试用记录。绑定后不可退出，换班只能通过恢复出厂（会清空本机数据）。'
        : '清除本机数据、模型、备份、附件与界面锁；保留已激活授权与试用记录。'"
      action-label="恢复出厂设置"
      action-aria-label="恢复出厂设置"
      tone="danger"
      @action="factoryReset"
    />
  </el-card>

  <el-card id="sec-details" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head"><span class="card-title">关于本程序</span></div>
    </template>
    <!-- P-2：详细内容默认折叠，下拉才展开（搜索定位到本卡时自动展开）。 -->
    <el-collapse v-model="detailsOpen" class="about-details">
      <el-collapse-item title="详细信息" name="details">
        <SettingsRow
          label="版本"
          :description="advancedUnlocked ? '高级入口已解锁' : '连点版本号 5 次可打开高级入口'"
        >
          <template #value>
            <button type="button" class="detail-version" title="连点 5 次打开高级入口" @click="tapVersion">v{{ appVersion }}</button>
          </template>
        </SettingsRow>
        <SettingsRow label="开发者" value="石家庄铁道大学 · 机械工程学院 · 孔德尚" />
        <SettingsRow label="版权" value="Copyright © 2026 保留所有权利" />
        <SettingsRow label="运行方式" :value="isElectronMode ? '桌面端 · 本机数据' : '网页预览 · 浏览器本地数据'" />
        <SettingsRow
          label="隐私政策"
          description="数据保存在哪里、什么情况下会联网、诊断与加密的默认做法"
          value="本地优先 · 不上传学生数据"
          action-label="查看"
          action-aria-label="查看隐私政策"
          @action="privacyOpen = true"
        />
        <!-- P-3：卸载程序（仅安装版显示；开发环境自动隐藏）。 -->
        <SettingsRow
          v-if="uninstallAvailable"
          label="卸载程序"
          description="打开卸载向导；本机数据不会随卸载删除，可在卸载前先备份"
          action-label="卸载"
          action-aria-label="卸载程序"
          tone="danger"
          @action="confirmUninstall"
        />
      </el-collapse-item>
    </el-collapse>
  </el-card>

  <PrivacyPolicyDialog v-model="privacyOpen" />
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, toRefs } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useRoute } from 'vue-router'
import { relativeTime } from '../../utils/dates'
import SettingsRow from './SettingsRow.vue'
import SupportFeedbackDialog from '../feedback/SupportFeedbackDialog.vue'
import PrivacyPolicyDialog from './PrivacyPolicyDialog.vue'
import { formatUpdateProgress } from '../../utils/updateProgress'

const props = defineProps({ ctx: { type: Object, required: true } })
const route = useRoute()
const feedbackOpen = ref(false)
const privacyOpen = ref(false)

const {
  appVersion,
  isElectronMode,
  isCadre,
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
  updateS,
  updateStatusLabel,
  updatePrimaryLabel,
  updatePrimaryLoading,
  updatePrimaryDisabled,
  runUpdatePrimary,
  updateErrorText,
  strategyBusy,
  changeStrategy,
  advancedUnlocked,
  tapVersion,
  factoryReset
} = toRefs(props.ctx)

// P-1：更新下载进度。
const isDownloading = computed(() => String(updateS.value?.status || '') === 'downloading')
const updateProgress = computed(() => formatUpdateProgress(updateS.value?.progress))

// P-2：关于本程序默认折叠；搜索/深链定位到本卡时自动展开。
const detailsOpen = ref(route.query.section === 'sec-details' ? ['details'] : [])

// P-3：卸载程序（只在安装版可用；开发环境隐藏）。
const uninstallAvailable = ref(false)
onMounted(async () => {
  const info = window.electronAPI?.app?.uninstallInfo
    ? await window.electronAPI.app.uninstallInfo()
    : null
  uninstallAvailable.value = !!(info && info.available)
})

async function confirmUninstall() {
  try {
    await ElMessageBox.confirm(
      '将打开卸载向导，卸载后本机数据不会自动删除（可先在「数据」页备份）。确定继续？',
      '卸载程序',
      { type: 'warning', confirmButtonText: '打开卸载向导', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  const result = window.electronAPI?.app?.uninstall
    ? await window.electronAPI.app.uninstall()
    : { ok: false, reason: 'no-electron' }
  if (result && result.ok && result.available) {
    ElMessage.success('正在退出并打开卸载向导…')
  } else if (result && result.reason === 'dev') {
    ElMessage.info('开发环境不提供卸载')
  } else if (result && result.reason === 'not-installed') {
    ElMessage.info('当前不是安装版，无需卸载')
  } else {
    ElMessage.warning(`卸载没有启动：${(result && result.reason) || '未知原因'}`)
  }
}

const updateDescription = computed(() => {
  const version = updateS.value.currentVersion || props.ctx.appVersion
  const strategy = updateS.value.strategy === 'auto'
    ? '每 24 小时自动检查并下载，安装前确认'
    : updateS.value.strategy === 'notify'
      ? '发现更新后询问，手动决定是否下载'
      : '自动更新已关闭，可随时手动检查'
  return `当前 v${version} · ${strategy}`
})

const updateCheckedAtText = computed(() =>
  updateS.value.checkedAt ? relativeTime(updateS.value.checkedAt) : '尚未检查'
)

const updateSourceText = computed(() => {
  const source = updateS.value.source || {}
  if (!source.ok) return source.detail || '当前安装包没有可用更新源'
  if (source.origin === 'builtin') return '安装包内置更新源'
  if (source.url) return source.url
  return source.file || '安装包内置更新源'
})

function onSettingsAction(event) {
  if (event?.detail?.name === 'open-feedback') feedbackOpen.value = true
}

onMounted(() => window.addEventListener('settings:action', onSettingsAction))
onBeforeUnmount(() => window.removeEventListener('settings:action', onSettingsAction))
</script>

<style scoped>
.settings-card {
  margin-bottom: 16px;
  border-radius: 14px;
  border: 1px solid var(--line, rgba(0,0,0,.08));
  overflow: hidden;
}
.settings-card :deep(.el-card__header) {
  padding: 14px 18px;
  border-bottom: 1px solid var(--line-2, #f0f0f0);
  background: linear-gradient(180deg, var(--card-2, #fafafa), transparent);
}
.settings-card :deep(.el-card__body) { padding: 4px 18px 14px; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.card-badge { font-size: 11px; color: var(--accent-ink); background: var(--accent-soft); border-radius: 99px; padding: 2px 10px; }
.card-badge--warn { color: var(--warn-ink); background: var(--warn-soft); }
.about-row { display: flex; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--line-2); }
.about-row:last-child { border-bottom: 0; }
.about-row--danger { margin-top: 2px; }
.about-row__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.about-row__title { font-size: 13px; color: var(--text-1); font-weight: 600; }
.about-row__meta { font-size: 12px; color: var(--text-3); line-height: 1.6; }
.about-row__actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.about-note { margin: 10px 0 2px; font-size: 12px; color: var(--text-3); line-height: 1.6; }
.about-details { margin: 0 -4px; border-top: 0; }
.about-details :deep(.el-collapse-item__header) {
  min-height: 40px;
  padding: 0 4px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.about-details :deep(.el-collapse-item__wrap) { background: transparent; }
.about-details :deep(.el-collapse-item__content) { padding-bottom: 4px; }
.detail-version {
  padding: 4px 6px;
  border: 0;
  border-radius: var(--r-xs);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  cursor: default;
}
.license-dialog__tip { font-size: 12px; color: var(--text-3); line-height: 1.6; margin: 0 0 10px; }
.license-dialog__error { margin-top: 8px; font-size: 12px; color: var(--danger-ink); }
.update-error { margin-top: 8px; }
.update-progress { margin-top: 10px; }
.update-progress__meta { margin-top: 6px; font-size: var(--fs-xs); color: var(--text-3); font-variant-numeric: tabular-nums; }
.update-actions { display: flex; align-items: center; gap: 10px; }
.update-details { margin-top: 8px; border-top: 1px solid var(--line-2); }
.update-details :deep(.el-collapse-item__header) {
  min-height: 42px;
  padding: 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
  background: transparent;
}
.update-details :deep(.el-collapse-item__wrap) { background: transparent; }
.update-details :deep(.el-collapse-item__content) { padding-bottom: 10px; }
.update-history { padding-top: 8px; border-top: 1px solid var(--line-2); }
.update-history__title { margin-bottom: 6px; color: var(--text-3); font-size: var(--fs-2xs); }
.update-history__row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 5px 0;
  color: var(--text-2);
  font-size: var(--fs-2xs);
}
.update-history__row time { color: var(--text-mute); white-space: nowrap; }
</style>
