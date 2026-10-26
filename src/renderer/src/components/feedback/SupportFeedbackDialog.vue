/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    :model-value="visible"
    :title="title"
    width="720px"
    append-to-body
    destroy-on-close
    class="support-feedback-dialog"
    @update:model-value="$emit('update:visible', $event)"
  >
    <div class="support-feedback__body">
      <p class="support-feedback__intro">
        {{ errorText
          ? '这个问题已经被记录下来。请补充当时在做什么，或直接导出反馈包。'
          : '问题反馈和优化建议都写在这里；不需要登录，也不要求配置邮箱服务器。' }}
      </p>

      <div class="support-feedback__field">
        <div class="support-feedback__field-head">
          <span>想说的话</span>
          <span>请勿填写学生隐私</span>
        </div>
        <el-input
          v-model="text"
          type="textarea"
          :rows="7"
          maxlength="1000"
          show-word-limit
          aria-label="反馈内容"
          placeholder="遇到什么问题 / 想改成什么样：什么时候、在哪个页面、点了什么、期望怎样"
        />
        <p v-if="validationError" class="support-feedback__error">{{ validationError }}</p>
      </div>

      <div v-if="errorText" class="support-feedback__error-box">
        <div class="support-feedback__error-title">最近一次错误（随反馈包携带）</div>
        <pre>{{ errorText }}</pre>
      </div>

      <FeedbackScreenshots v-model="screenshots" />

      <div class="support-feedback__contact">
        <el-input v-model="email" placeholder="邮箱（选填，用于回复）" aria-label="反馈邮箱" />
        <el-input v-model="wechat" placeholder="微信（选填）" aria-label="反馈微信" />
      </div>

      <div class="support-feedback__carry feedback-carry">
        <div class="support-feedback__carry-row">
          <span>应用版本与当前页面</span>
          <b>始终包含</b>
        </div>
        <div v-if="errorText" class="support-feedback__carry-row">
          <span>最近一次错误</span>
          <b>随包携带</b>
        </div>
        <div class="support-feedback__carry-row">
          <span>诊断信息</span>
          <el-switch v-model="includeDiagnostics" aria-label="随反馈附带诊断信息" />
        </div>
        <p>诊断信息只含版本、页面、运行环境和脱敏日志，不含学生业务记录。</p>
      </div>

      <div class="support-feedback__contact-actions">
        <el-button link @click="copyContact(DEVELOPER_EMAIL, '邮箱')">复制开发者邮箱</el-button>
        <el-button link @click="copyContact(DEVELOPER_WECHAT, '微信')">复制开发者微信</el-button>
      </div>
    </div>

    <template #footer>
      <el-button @click="$emit('update:visible', false)">取消</el-button>
      <el-button :loading="copying" @click="copyFeedback">复制内容</el-button>
      <el-button type="primary" :loading="exporting" @click="exportFeedback">
        导出反馈包
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { copyText } from '../../ai/session/helpers'
import { buildDiagnosticsPayload } from '../../utils/diagnosticsExport'
import { diagnosticPackagePreview, exportDiagnosticPackage, openPath } from '../../utils/ebridge'
import {
  DEVELOPER_EMAIL,
  DEVELOPER_WECHAT,
  MIN_DESCRIPTION
} from '../../utils/feedback'
import FeedbackScreenshots from './FeedbackScreenshots.vue'

const props = defineProps({
  visible: { type: Boolean, default: false },
  title: { type: String, default: '反馈' },
  appVersion: { type: String, default: '' },
  tierLabel: { type: String, default: '' },
  activated: { type: Boolean, default: false },
  routePath: { type: String, default: '' },
  errorText: { type: String, default: '' },
  store: { type: Object, default: null }
})

const emit = defineEmits(['update:visible', 'exported'])

const text = ref('')
const email = ref('')
const wechat = ref('')
const screenshots = ref([])
const includeDiagnostics = ref(true)
const validationError = ref('')
const exporting = ref(false)
const copying = ref(false)

function feedbackSummary() {
  const contact = [
    email.value.trim() ? `邮箱：${email.value.trim()}` : '',
    wechat.value.trim() ? `微信：${wechat.value.trim()}` : ''
  ].filter(Boolean)
  const lines = [
    '【问题反馈与优化建议】',
    text.value.trim(),
    '',
    `应用版本：v${props.appVersion || '未知'}`,
    `当前页面：${props.routePath || '未知'}`,
    `诊断信息：${includeDiagnostics.value ? '包含' : '不包含'}`,
    `截图：${screenshots.value.length} 张`
  ]
  if (props.errorText) {
    lines.push('', '【最近一次错误】', props.errorText)
  }
  if (contact.length) lines.push('', '【联系方式】', ...contact)
  return lines.join('\n')
}

function validate() {
  const value = text.value.trim()
  validationError.value = value.length >= MIN_DESCRIPTION
    ? ''
    : `请至少写 ${MIN_DESCRIPTION} 个字，说明发生了什么。`
  return !validationError.value
}

async function copyFeedback() {
  if (!validate()) return
  copying.value = true
  try {
    const ok = await copyText(feedbackSummary())
    if (!ok) {
      ElMessage.error('复制失败，请手动选择')
      return
    }
    ElMessage.success('反馈内容已复制')
  } finally {
    copying.value = false
  }
}

async function copyContact(value, label) {
  const ok = await copyText(value)
  if (ok) ElMessage.success(label + '已复制')
  else ElMessage.error('复制失败，请手动选择')
}

function reset() {
  text.value = ''
  email.value = ''
  wechat.value = ''
  screenshots.value = []
  includeDiagnostics.value = true
  validationError.value = ''
}

async function exportFeedback() {
  if (!validate()) return
  if (!props.store) {
    ElMessage.error('反馈数据尚未准备好，请稍后重试')
    return
  }
  exporting.value = true
  try {
    const payload = buildDiagnosticsPayload({
      store: props.store,
      routePath: props.routePath,
      tierLabel: props.tierLabel,
      activated: props.activated,
      feedback: {
        text: feedbackSummary(),
        includeDiagnostics: includeDiagnostics.value,
        screenshots: [...screenshots.value]
      }
    })
    // P1-4 / F2：导出前先看清单 —— 用户在按下确认前就知道包里有什么、没什么。
    const preview = await diagnosticPackagePreview(payload)
    if (preview?.ok && preview.readme) {
      try {
        await ElMessageBox.confirm(preview.readme, '诊断包内容预览', {
          confirmButtonText: '确认导出',
          cancelButtonText: '取消',
          type: 'info'
        })
      } catch (_) {
        return // 用户取消导出
      }
    }
    const result = await exportDiagnosticPackage(payload)
    if (!result?.ok) {
      ElMessage.error(`导出失败：${result?.error || '请稍后重试'}`)
      return
    }
    await openPath(result.dir)
    ElMessage.success('反馈包已导出')
    emit('exported', result)
    emit('update:visible', false)
    reset()
  } catch (error) {
    ElMessage.error(`导出失败：${error?.message || error}`)
  } finally {
    exporting.value = false
  }
}
</script>

<style scoped>
.support-feedback__body { display: flex; flex-direction: column; gap: 14px; }
.support-feedback__intro {
  margin: 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
  line-height: 1.65;
}
.support-feedback__field {
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--card-2);
}
.support-feedback__field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: var(--weight-md);
}
.support-feedback__field-head span:last-child {
  color: var(--text-mute);
  font-weight: var(--weight-rg);
}
.support-feedback__error {
  margin: 6px 0 0;
  color: var(--danger-ink);
  font-size: var(--fs-2xs);
}
.support-feedback__error-box {
  padding: 10px 12px;
  border: 1px solid var(--danger-line);
  border-radius: var(--r-sm);
  background: var(--danger-soft);
}
.support-feedback__error-title {
  margin-bottom: 5px;
  color: var(--danger-ink);
  font-size: var(--fs-2xs);
  font-weight: var(--weight-sb);
}
.support-feedback__error-box pre {
  max-height: 110px;
  margin: 0;
  overflow: auto;
  color: var(--text-2);
  font: 12px/1.55 var(--font-mono);
  white-space: pre-wrap;
  word-break: break-word;
}
.support-feedback__contact {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.support-feedback__carry {
  padding: 12px 14px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
}
.support-feedback__carry-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 32px;
  color: var(--text-2);
  font-size: var(--fs-xs);
}
.support-feedback__carry-row b {
  color: var(--text-3);
  font-size: var(--fs-2xs);
  font-weight: var(--weight-md);
}
.support-feedback__carry p {
  margin: 6px 0 0;
  color: var(--text-3);
  font-size: var(--fs-2xs);
  line-height: 1.55;
}
.support-feedback__contact-actions {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
  flex-wrap: wrap;
}
@media (max-width: 680px) {
  .support-feedback__contact { grid-template-columns: 1fr; }
}
</style>
