<template>
  <el-dialog
    :model-value="visible"
    :title="title"
    width="560px"
    append-to-body
    @update:model-value="$emit('update:visible', $event)"
  >
    <div class="fb">
      <p class="fb__lead">
        把问题写下来，点「发送」会直接发到接收邮箱；也可以存成一个反馈包自己传。
      </p>

      <el-form label-position="top" @submit.prevent>
        <el-form-item label="问题描述" :error="errors.description">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="6"
            maxlength="1000"
            show-word-limit
            placeholder="什么时候、在哪个页面、点了什么、出现了什么。越具体越好查。"
          />
          <div class="fb__hint">
            请不要在这里填写学生的真实姓名、学号等信息 —— 这段文字会原样发出去。
          </div>
        </el-form-item>

        <el-form-item>
          <el-checkbox v-model="form.includeDiagnostics">
            附带诊断包（应用版本、脱敏后的操作日志、报错记录）
          </el-checkbox>
          <div class="fb__hint">
            诊断包里<b>不含</b>学生姓名、学号、成绩，也不含谈话与心理记录正文；
            日志里的姓名、学号、电话都做过打码。不勾选也能发反馈。
          </div>
        </el-form-item>

        <el-form-item v-if="errorText">
          <div class="fb__error">
            <div class="fb__error-title">随反馈一起带上这条错误（可手动删改）：</div>
            <el-input v-model="form.errorText" type="textarea" :rows="2" />
          </div>
        </el-form-item>
      </el-form>
    </div>

    <template #footer>
      <div class="fb__footer">
        <span class="fb__email-hint">{{ emailHint }}</span>
        <div class="fb__footer-btns">
          <el-button @click="$emit('update:visible', false)">取消</el-button>
          <el-button :disabled="saving" @click="savePackage">
            {{ saving ? '正在打包…' : '保存反馈包' }}
          </el-button>
          <el-button type="primary" :disabled="sending" @click="sendMail">
            {{ sending ? '正在发送…' : '连接网络并发送' }}
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
/**
 * 意见反馈（批次四 · 4B；1.4 改为 SMTP 直发）。
 *
 * 1.4 之前的反馈是"两条通道"：调起系统邮件（mailto）+ 存反馈包 —— 两条都要求
 * 用户自己再发一次。1.4 改成**应用自己发**：主进程用 nodemailer 通过 SMTP 把
 * 反馈直发到接收邮箱（默认是开发者的 3081554731@qq.com），界面只剩一件事——
 * 填问题、点发送。存反馈包仍保留作离线/未配置 SMTP 时的兜底。
 *
 * 正文怎么拼、校验规则，仍全在 `utils/feedback.js` 里（单测过的纯函数）。
 * SMTP 配置与接收邮箱来自设置页（store.settings），由开发者配一次即可。
 */
import { ref, reactive, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  validateFeedback, buildFeedbackSubject, buildFeedbackBody,
  DEFAULT_FEEDBACK_EMAIL
} from '../../utils/feedback'
import { ensureNet } from '../../utils/netAccess'
import { isElectron } from '../../utils/ebridge'
import { useAppStore } from '../../stores/appStore'

const props = defineProps({
  visible: { type: Boolean, default: false },
  /** 打开对话框时随表单预填的最近一条错误（来自 rendererErrors） */
  errorText: { type: String, default: '' },
  /** 环境摘要：{ 应用版本, 档位, 系统, … }，由调用方给（它才知道这些） */
  appInfo: { type: Object, default: () => ({}) },
  /** 接收邮箱（默认已在 utils/feedback 给出，设置页可改） */
  email: { type: String, default: '' },
  title: { type: String, default: '意见反馈' },
  /** 调用方去打包并落盘；收到返回的 { ok, path, error } */
  onSavePackage: { type: Function, default: null }
})
const emit = defineEmits(['update:visible', 'update:email', 'sent'])

const store = useAppStore()
const form = reactive({ type: '其它', description: '', includeDiagnostics: true, errorText: '' })
const errors = reactive({ description: '' })
const sending = ref(false)
const saving = ref(false)

/** 接收邮箱：设置页优先，其次调用方传的，最后出厂默认 */
const toEmail = computed(() =>
  String(store.settings?.feedbackEmail || props.email || DEFAULT_FEEDBACK_EMAIL).trim()
)
/** SMTP 发送配置：来自设置页 store.settings.smtp */
const smtp = computed(() => store.settings?.smtp || {})
const smtpReady = computed(() => Boolean(smtp.value.host && smtp.value.user && smtp.value.pass))

const emailHint = computed(() => {
  if (!isElectron()) return '浏览器预览不能直接发邮件，请用「保存反馈包」。'
  if (!smtpReady.value) return '尚未配置发送邮箱：请先在设置 → 帮助与反馈里填 SMTP 授权码。'
  return `发送至：${toEmail.value}`
})

// 每次打开都从调用方给的那条错误重新填一次：用户上一次删掉的内容不该在
// 再次打开时又冒出来。
watch(() => props.visible, (v) => {
  if (!v) return
  form.errorText = String(props.errorText || '')
  form.description = ''
  errors.description = ''
})

function clearErrors() {
  errors.description = ''
}

function check() {
  clearErrors()
  const r = validateFeedback({ type: form.type, description: form.description })
  Object.assign(errors, r.errors)
  return r.ok
}

/** 附带诊断包：调主进程生成脱敏诊断 txt，作为邮件附件（失败不阻塞发送） */
async function collectDiagnosticsAttachment() {
  try {
    const r = await window.api?.diagnostics({ 版本: props.appInfo?.['应用版本'], 页面: props.appInfo?.['当前页面'] })
    if (r && r.ok && r.path) return { path: r.path, filename: '诊断信息.txt' }
  } catch (_) { /* 诊断拿不到就不附，不因此挡住反馈本身 */ }
  return null
}

/** 反馈正文（邮件正文与反馈.txt 用的是同一份文本） */
function bodyText() {
  return buildFeedbackBody({
    type: form.type,
    description: form.description,
    contact: '',
    appInfo: props.appInfo,
    errorText: form.errorText.trim(),
    hasDiagnostics: form.includeDiagnostics
  })
}

/**
 * 主通道（1.4）：应用自己用 SMTP 直发到接收邮箱。
 *
 * 先过"连接网络"闸门（ensureNet）—— 纯本地应用，出网动作都要用户点头。
 * 凭据只短暂传进主进程（feedback:send 的参数），不落盘。
 */
async function sendMail() {
  if (!check()) return
  if (!isElectron()) { ElMessage.warning('浏览器预览不能直接发邮件，请用「保存反馈包」'); return }
  if (!smtpReady.value) { ElMessage.warning(emailHint.value); return }
  if (!(await ensureNet('feedback'))) return
  if (!toEmail.value) { ElMessage.warning('接收邮箱为空，请先在设置里填写'); return }

  sending.value = true
  try {
    const attachments = []
    if (form.includeDiagnostics) {
      const att = await collectDiagnosticsAttachment()
      if (att) attachments.push(att)
    }
    const r = await window.api.feedbackSend({
      to: toEmail.value,
      subject: buildFeedbackSubject({ type: form.type, version: props.appInfo?.['应用版本'] }),
      body: bodyText(),
      smtp: { ...smtp.value },
      attachments
    })
    if (!r || !r.ok) {
      ElMessage.error(r?.reason || '发送失败')
      return
    }
    emit('sent', { via: 'smtp', to: toEmail.value })
    ElMessage.success('反馈已发送，感谢反馈')
    emit('update:visible', false)
  } catch (e) {
    ElMessage.error(`发送失败：${e?.message || e}`)
  } finally {
    sending.value = false
  }
}

/** 兜底通道：打包落盘（离线 / 未配置 SMTP 时用） */
async function savePackage() {
  if (!check()) return
  if (typeof props.onSavePackage !== 'function') {
    ElMessage.error('当前环境不支持保存反馈包')
    return
  }
  saving.value = true
  try {
    const r = await props.onSavePackage({
      text: bodyText(),
      includeDiagnostics: form.includeDiagnostics,
      meta: { type: form.type }
    })
    if (!r || !r.ok) {
      ElMessage.error(`保存失败：${r?.error || '未知原因'}`)
      return
    }
    emit('sent', { via: 'file', path: r.path })
    emit('update:visible', false)
  } catch (e) {
    ElMessage.error(`保存失败：${e?.message || e}`)
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.fb__lead {
  margin: 0 0 12px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--el-text-color-regular);
  background: var(--el-fill-color-light);
  border-radius: 6px;
  padding: 8px 12px;
}
.fb__hint {
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
  margin-top: 4px;
}
.fb__error {
  width: 100%; padding: 8px 10px;
  border: 1px solid var(--el-border-color); border-radius: 6px;
  background: var(--el-fill-color-lighter);
}
.fb__error-title { font-size: 12px; color: var(--el-text-color-secondary); margin-bottom: 6px; }
.fb__footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.fb__email-hint { font-size: 12px; color: var(--el-color-warning); text-align: left; line-height: 1.5; }
.fb__footer-btns { flex: none; display: flex; gap: 8px; }
</style>
