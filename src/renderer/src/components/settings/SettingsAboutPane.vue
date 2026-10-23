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

    <SettingsRow
      label="问题反馈与优化建议"
      description="写下遇到的问题、想要的功能或数据异常；导出前会先说明会携带哪些信息"
      value="离线反馈包"
      action-label="打开反馈"
      action-aria-label="打开反馈"
      @action="feedbackOpen = true"
    />

    <el-dialog
      v-model="feedbackOpen"
      title="反馈"
      width="720px"
      append-to-body
      destroy-on-close
      class="feedback-dialog"
    >
      <div class="feedback-dialog__body">
        <p class="feedback-intro">
          问题反馈与优化建议都写在这里：说清楚发生了什么，或你希望改哪里。
          不要填写学生真实姓名、学号、成绩或谈话内容。
        </p>

        <div class="feedback-field">
          <div class="feedback-field__head">
            <span>想说的话</span>
            <span>请勿填写学生隐私</span>
          </div>
          <el-input
            v-model="feedbackText"
            type="textarea"
            :rows="7"
            maxlength="1000"
            show-word-limit
            aria-label="反馈内容"
            placeholder="遇到什么问题 / 想改成什么样：什么时候、在哪个页面、点了什么、期望怎样"
          />
        </div>

        <div class="feedback-shots" @dragover.prevent @drop.prevent="onDropScreenshots">
          <div class="feedback-shots__head">
            <span>截图（选填）</span>
            <span>{{ feedbackScreenshots.length }} / {{ MAX_SCREENSHOTS }}</span>
          </div>
          <div class="feedback-shots__grid">
            <figure v-for="(src, i) in feedbackScreenshots" :key="i" class="feedback-shot">
              <img :src="src" :alt="`截图 ${i + 1}`" />
              <button
                type="button"
                class="feedback-shot__remove"
                :aria-label="`移除截图 ${i + 1}`"
                @click="removeScreenshot(i)"
              >×</button>
            </figure>
            <button
              v-if="feedbackScreenshots.length < MAX_SCREENSHOTS"
              type="button"
              class="feedback-shot-add"
              @click="pickScreenshots"
            >
              <el-icon><Plus /></el-icon>
              <span>添加截图</span>
            </button>
          </div>
          <input
            ref="shotsInput"
            class="feedback-shots__input"
            type="file"
            accept="image/*"
            multiple
            @change="onScreenshotInput"
          />
          <p>最多 {{ MAX_SCREENSHOTS }} 张、单张 3MB；不要截到学生姓名、学号、成绩或谈话内容。</p>
        </div>

        <div class="feedback-contact">
          <el-input v-model="feedbackEmail" placeholder="邮箱（选填，用于回复）" aria-label="反馈邮箱" />
          <el-input v-model="feedbackWechat" placeholder="微信（选填）" aria-label="反馈微信" />
        </div>

        <div class="feedback-carry">
          <div class="feedback-carry__row">
            <span>应用版本与当前页面</span>
            <b>始终包含</b>
          </div>
          <div class="feedback-carry__row">
            <span>诊断信息</span>
            <el-switch v-model="feedbackIncludeDiagnostics" aria-label="随反馈附带诊断信息" />
          </div>
          <p>诊断信息只含版本、页面、运行环境和脱敏日志，不含学生业务记录。</p>
        </div>

        <div class="feedback-contact-actions">
          <el-button link @click="copyContact(DEVELOPER_EMAIL, '邮箱')">复制开发者邮箱</el-button>
          <el-button link @click="copyContact(DEVELOPER_WECHAT, '微信')">复制开发者微信</el-button>
        </div>
      </div>

      <template #footer>
        <el-button @click="feedbackOpen = false">取消</el-button>
        <el-button @click="copyFeedback">复制内容</el-button>
        <el-button type="primary" :loading="feedbackBusy" @click="exportFeedback">
          导出反馈包
        </el-button>
      </template>
    </el-dialog>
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

  <el-card id="sec-details" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head"><span class="card-title">关于本程序</span></div>
    </template>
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
  </el-card>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, toRefs } from 'vue'
import { ElMessage } from 'element-plus'
import { useRoute } from 'vue-router'
import { copyText } from '../../ai/session/helpers'
import { relativeTime } from '../../utils/dates'
import { buildDiagnosticsPayload } from '../../utils/diagnosticsExport'
import { exportDiagnosticPackage, openPath } from '../../utils/ebridge'
import { MAX_SCREENSHOTS, canAddScreenshot } from '../../utils/feedback'
import SettingsRow from './SettingsRow.vue'

const props = defineProps({ ctx: { type: Object, required: true } })
const route = useRoute()
const DEVELOPER_WECHAT = 'KDS18808748782'
const DEVELOPER_EMAIL = '3081554731@qq.com'
const feedbackOpen = ref(false)
const feedbackText = ref('')
const feedbackEmail = ref('')
const feedbackWechat = ref('')
const feedbackIncludeDiagnostics = ref(true)
const feedbackScreenshots = ref([])
const shotsInput = ref(null)
const feedbackBusy = ref(false)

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
  updateStatusLabel,
  updatePrimaryLabel,
  updatePrimaryLoading,
  updatePrimaryDisabled,
  runUpdatePrimary,
  updateErrorText,
  strategyBusy,
  changeStrategy,
  advancedUnlocked,
  tapVersion
} = toRefs(props.ctx)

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

async function copyContact(value, label) {
  const ok = await copyText(value)
  if (ok) ElMessage.success(label + '已复制')
  else ElMessage.error('复制失败，请手动选择')
}

function pickScreenshots() {
  shotsInput.value?.click()
}

function onScreenshotInput(event) {
  const files = [...(event.target?.files || [])]
  if (event.target) event.target.value = ''
  void addScreenshots(files)
}

function onDropScreenshots(event) {
  const files = [...(event.dataTransfer?.files || [])]
  void addScreenshots(files)
}

function removeScreenshot(index) {
  feedbackScreenshots.value.splice(index, 1)
}

async function addScreenshots(files) {
  for (const file of files) {
    const check = canAddScreenshot(file, feedbackScreenshots.value)
    if (!check.ok) {
      ElMessage.warning(check.error)
      continue
    }
    try {
      feedbackScreenshots.value.push(await compressScreenshot(file))
    } catch (error) {
      ElMessage.error(`截图读取失败：${error?.message || error}`)
    }
  }
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片格式无法识别'))
    img.src = src
  })
}

/**
 * 小图原样保留；大图压到最长边 1600px / JPEG 0.85。
 * 反馈包里图片是 base64，不压的话 5 张手机截图就能把包撑到几十 MB。
 * canvas 不可用（测试环境）时直接回退原图，不能让“附截图”变成必失败。
 */
async function compressScreenshot(file) {
  const original = await readAsDataUrl(file)
  if (file.size <= 600 * 1024) return original
  if (typeof document === 'undefined' || typeof Image === 'undefined') return original
  try {
    const img = await loadImage(original)
    const maxEdge = 1600
    const edge = Math.max(img.naturalWidth || img.width || 1, img.naturalHeight || img.height || 1)
    const scale = Math.min(1, maxEdge / edge)
    if (scale >= 1) return original
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale))
    canvas.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale))
    const context = canvas.getContext('2d')
    if (!context) return original
    context.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  } catch (_) {
    return original
  }
}

async function copyFeedback() {
  if (!feedbackText.value.trim()) {
    ElMessage.warning('先写下需要反馈的内容')
    return
  }
  const text = feedbackSummary()
  if (!(await copyText(text))) {
    ElMessage.error('复制失败，请手动选择')
    return
  }
  ElMessage.success('反馈内容已复制')
}

function feedbackSummary() {
  const contact = [
    feedbackEmail.value.trim() ? `邮箱：${feedbackEmail.value.trim()}` : '',
    feedbackWechat.value.trim() ? `微信：${feedbackWechat.value.trim()}` : ''
  ].filter(Boolean)
  return [
    '【问题反馈与优化建议】',
    feedbackText.value.trim(),
    '',
    `应用版本：v${props.ctx.appVersion}`,
    `当前页面：${route.path}`,
    `诊断信息：${feedbackIncludeDiagnostics.value ? '包含' : '不包含'}`,
    `截图：${feedbackScreenshots.value.length} 张`,
    ...contact
  ].join('\n')
}

async function exportFeedback() {
  if (!feedbackText.value.trim()) {
    ElMessage.warning('先写下需要反馈的内容')
    return
  }
  feedbackBusy.value = true
  try {
    const payload = buildDiagnosticsPayload({
      store: props.ctx.store,
      routePath: route.path,
      tierLabel: props.ctx.tierLabel,
      activated: props.ctx.licenseActivated === true,
      feedback: {
        text: feedbackSummary(),
        includeDiagnostics: feedbackIncludeDiagnostics.value,
        screenshots: [...feedbackScreenshots.value]
      }
    })
    const result = await exportDiagnosticPackage(payload)
    if (!result?.ok) {
      ElMessage.error(`导出失败：${result?.error || '请稍后重试'}`)
      return
    }
    await openPath(result.dir)
    ElMessage.success('反馈包已导出')
    feedbackOpen.value = false
    feedbackText.value = ''
    feedbackEmail.value = ''
    feedbackWechat.value = ''
    feedbackScreenshots.value = []
  } catch (error) {
    ElMessage.error(`导出失败：${error?.message || error}`)
  } finally {
    feedbackBusy.value = false
  }
}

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
.feedback-dialog__body { display: flex; flex-direction: column; gap: 14px; }
.feedback-intro { margin: 0; color: var(--text-3); font-size: var(--fs-xs); line-height: 1.65; }
.feedback-shots {
  padding: 12px;
  border: 1px dashed var(--line);
  border-radius: var(--r-md);
  background: var(--card);
}
.feedback-shots__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: var(--weight-md);
}
.feedback-shots__head span:last-child { color: var(--text-mute); font-weight: var(--weight-rg); }
.feedback-shots__grid { display: flex; flex-wrap: wrap; gap: 8px; }
.feedback-shot {
  position: relative;
  width: 88px;
  height: 66px;
  margin: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  overflow: hidden;
  background: var(--card-2);
}
.feedback-shot img { display: block; width: 100%; height: 100%; object-fit: cover; }
.feedback-shot__remove {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 50%;
  background: rgba(0, 0, 0, .55);
  color: var(--el-color-white);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.feedback-shot-add {
  width: 88px;
  height: 66px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 1px dashed var(--line);
  border-radius: var(--r-sm);
  background: var(--card-2);
  color: var(--text-3);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.feedback-shot-add:hover { border-color: var(--accent); color: var(--accent); }
.feedback-shots__input { display: none; }
.feedback-shots p { margin: 8px 0 0; color: var(--text-mute); font-size: 11.5px; line-height: 1.5; }
.feedback-field {
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--card-2);
}
.feedback-field__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: var(--weight-md);
}
.feedback-field__head span:last-child { color: var(--text-mute); font-weight: var(--weight-rg); }
.feedback-contact { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.feedback-carry {
  padding: 12px 14px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
}
.feedback-carry__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 32px;
  color: var(--text-2);
  font-size: var(--fs-xs);
}
.feedback-carry__row b { color: var(--text-3); font-size: var(--fs-2xs); font-weight: var(--weight-md); }
.feedback-carry p { margin: 6px 0 0; color: var(--text-3); font-size: var(--fs-2xs); line-height: 1.55; }
.feedback-contact-actions { display: flex; gap: 12px; justify-content: flex-end; flex-wrap: wrap; }

@media (max-width: 680px) {
  .feedback-contact { grid-template-columns: 1fr; }
}
</style>
