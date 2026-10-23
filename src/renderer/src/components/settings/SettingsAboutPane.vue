/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-card id="sec-license" shadow="never" class="settings-card">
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

    <div class="about-row">
      <div class="about-row__main">
        <span class="about-row__title">错误诊断导出</span>
        <span class="about-row__meta">版本、存储位置、最近错误与数据统计；排查问题时发给开发者</span>
      </div>
      <el-button size="small" @click="exportDiagnosticsInfo"><el-icon><Download /></el-icon> 导出</el-button>
    </div>

    <div class="about-row">
      <div class="about-row__main">
        <span class="about-row__title">联系开发者</span>
        <span class="about-row__meta">微信：{{ DEVELOPER_WECHAT }} · 邮箱：{{ DEVELOPER_EMAIL }}</span>
      </div>
      <div class="about-row__actions">
        <el-button size="small" @click="copyContact(DEVELOPER_WECHAT, '微信号')">复制微信</el-button>
        <el-button size="small" @click="copyContact(DEVELOPER_EMAIL, '邮箱')">复制邮箱</el-button>
      </div>
    </div>

    <div class="about-row">
      <div class="about-row__main">
        <span class="about-row__title">反馈与建议</span>
        <span class="about-row__meta">问题、功能建议或数据异常；导出前可查看随附信息</span>
      </div>
      <el-button type="primary" size="small" @click="feedbackOpen = true">打开反馈</el-button>
    </div>

    <el-dialog v-model="feedbackOpen" title="反馈" width="640px" append-to-body>
      <p class="feedback-tip">请勿填写学生真实姓名、学号、成绩或谈话内容。诊断信息只包含版本、环境和脱敏日志。</p>
      <el-radio-group v-model="feedbackKind" size="small" class="feedback-kind">
        <el-radio-button value="问题反馈">问题反馈</el-radio-button>
        <el-radio-button value="优化建议">优化建议</el-radio-button>
      </el-radio-group>
      <el-input
        v-model="feedbackText"
        type="textarea"
        :rows="8"
        maxlength="1000"
        show-word-limit
        :placeholder="feedbackKind === '问题反馈' ? '什么时候、在哪个页面、点了什么、出现了什么' : '你希望改哪里、现在为什么不顺手、期望变成什么样'"
      />
      <div class="feedback-actions">
        <el-button @click="copyFeedback">复制反馈内容</el-button>
        <el-button @click="exportDiagnosticsInfo">导出诊断信息</el-button>
        <el-button type="primary" @click="copyFeedback">复制并关闭</el-button>
      </div>
    </el-dialog>
  </el-card>

  <el-card id="sec-update" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">软件更新</span>
        <span class="card-badge" :class="{ 'card-badge--warn': updateStatusType === 'warning' }">{{ updateStatusLabel }}</span>
      </div>
    </template>
    <div class="about-row">
      <div class="about-row__main">
        <span class="about-row__title">当前版本 v{{ updateS.currentVersion || appVersion }}</span>
        <span class="about-row__meta">
          {{ updateStatusLabel }}
          <template v-if="updateS.available"> · 可更新到 v{{ updateS.available.version }}</template>
        </span>
      </div>
      <el-button
        size="small"
        :loading="updateBusy"
        :disabled="updateBusy"
        @click="checkUpdateNow"
      >检查更新</el-button>
    </div>
    <div class="about-row">
      <div class="about-row__main">
        <span class="about-row__title">自动检查并下载</span>
        <span class="about-row__meta">{{ strategyHint || '每 24 小时最多检查一次；安装始终由你确认' }}</span>
      </div>
      <el-switch
        :model-value="updateS.strategy === 'auto'"
        :loading="strategyBusy"
        aria-label="自动检查并下载更新"
        @change="(value) => changeStrategy(value ? 'auto' : 'notify')"
      />
    </div>
    <el-alert v-if="updateErrorText" :title="updateErrorText" type="error" :closable="false" show-icon class="update-error" />
  </el-card>

  <el-card id="sec-details" shadow="never" class="settings-card">
    <template #header>
    <div class="card-head"><span class="card-title">关于本程序</span></div>
    </template>
    <div class="detail-row">
      <span>版本</span>
      <button type="button" class="detail-version" title="连点 5 次打开高级入口" @click="tapVersion">v{{ appVersion }}</button>
      <el-tag v-if="advancedUnlocked" size="small" type="warning" effect="plain">高级入口已解锁</el-tag>
    </div>
    <div class="detail-row"><span>开发者</span><b>石家庄铁道大学 · 机械工程学院 · 孔德尚</b></div>
    <div class="detail-row"><span>版权</span><b>Copyright © 2026 保留所有权利</b></div>
    <div class="detail-row"><span>运行方式</span><b>{{ isElectronMode ? '桌面端 · 本机数据' : '网页预览 · 浏览器本地数据' }}</b></div>
  </el-card>
</template>

<script setup>
import { ref, toRefs } from 'vue'
import { ElMessage } from 'element-plus'
import { copyText } from '../../ai/session/helpers'

const props = defineProps({ ctx: { type: Object, required: true } })
const DEVELOPER_WECHAT = 'KDS18808748782'
const DEVELOPER_EMAIL = '3081554731@qq.com'
const feedbackOpen = ref(false)
const feedbackKind = ref('问题反馈')
const feedbackText = ref('')

const {
  appVersion,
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
  updateS,
  updateStatusType,
  updateStatusLabel,
  checkUpdateNow,
  updateBusy,
  updateErrorText,
  strategyBusy,
  strategyHint,
  changeStrategy,
  advancedUnlocked,
  tapVersion,
  exportDiagnosticsInfo
} = toRefs(props.ctx)

async function copyContact(value, label) {
  const ok = await copyText(value)
  if (ok) ElMessage.success(label + '已复制')
  else ElMessage.error('复制失败，请手动选择')
}

async function copyFeedback() {
  if (!feedbackText.value.trim()) {
    ElMessage.warning('先写下需要反馈的内容')
    return
  }
  const text = `【${feedbackKind.value}】\n${feedbackText.value.trim()}\n\n版本：v${props.ctx.appVersion}\n方式：${props.ctx.isElectronMode ? '桌面端' : '网页预览'}`
  if (!(await copyText(text))) {
    ElMessage.error('复制失败，请手动选择')
    return
  }
  ElMessage.success('反馈内容已复制')
  feedbackOpen.value = false
}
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
.detail-row { display: flex; align-items: baseline; gap: 18px; padding: 8px 0; font-size: 12.5px; border-bottom: 1px solid var(--line-2); }
.detail-row:last-child { border-bottom: 0; }
.detail-row > span { width: 66px; color: var(--text-3); flex: none; }
.detail-row > b { font-weight: 500; color: var(--text-2); }
.detail-version { border: 0; background: transparent; padding: 0; color: var(--text-2); font: inherit; cursor: default; }
.license-dialog__tip { font-size: 12px; color: var(--text-3); line-height: 1.6; margin: 0 0 10px; }
.license-dialog__error { margin-top: 8px; font-size: 12px; color: var(--danger-ink); }
.update-error { margin-top: 8px; }
.feedback-tip { margin: 0 0 10px; color: var(--text-3); font-size: 12.5px; line-height: 1.6; }
.feedback-kind { margin-bottom: 10px; }
.feedback-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
</style>
