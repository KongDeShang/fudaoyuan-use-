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
      <div class="card-head"><span class="card-title">支持</span></div>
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

    <div class="about-row about-row--danger">
      <div class="about-row__main">
        <span class="about-row__title">恢复出厂设置</span>
        <span class="about-row__meta">清空本机全部学生与记录；操作不可撤销，请先备份到文件</span>
      </div>
      <el-button type="danger" plain size="small" @click="factoryReset">恢复出厂设置</el-button>
    </div>
  </el-card>

  <el-card id="sec-guide" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head"><span class="card-title">使用指南</span></div>
    </template>
    <div class="about-row">
      <div class="about-row__main">
        <span class="about-row__title">第一次导入、记谈话、备份换机、模型下载与 AI 提问</span>
        <span class="about-row__meta">按场景给出步骤，不在这里重复设置项说明</span>
      </div>
      <el-button size="small" @click="router.push('/help')"><el-icon><QuestionFilled /></el-icon> 打开指南</el-button>
    </div>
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
        :type="updatePrimaryType"
        :loading="updatePrimaryLoading"
        :disabled="updatePrimaryDisabled"
        @click="runUpdatePrimary"
      >{{ updatePrimaryLabel }}</el-button>
    </div>
    <el-alert v-if="updateErrorText" :title="updateErrorText" type="error" :closable="false" show-icon class="update-error" />
  </el-card>

  <el-card id="sec-details" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head"><span class="card-title">详情</span></div>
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
import { toRefs } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { copyText } from '../../ai/session/helpers'

const props = defineProps({ ctx: { type: Object, required: true } })
const router = useRouter()
const DEVELOPER_WECHAT = 'KongDeShang'
const DEVELOPER_EMAIL = '3081554731@qq.com'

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
  updatePrimaryType,
  updatePrimaryLabel,
  updatePrimaryLoading,
  updatePrimaryDisabled,
  runUpdatePrimary,
  updateErrorText,
  advancedUnlocked,
  tapVersion,
  exportDiagnosticsInfo,
  factoryReset
} = toRefs(props.ctx)

async function copyContact(value, label) {
  const ok = await copyText(value)
  if (ok) ElMessage.success(label + '已复制')
  else ElMessage.error('复制失败，请手动选择')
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
</style>
