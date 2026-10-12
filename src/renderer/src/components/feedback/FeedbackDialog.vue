/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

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
        用你自己的邮箱发反馈，直发到开发者邮箱。先验证邮箱，再发送，不用懂 SMTP。
      </p>

      <el-form label-position="top" @submit.prevent>
        <div class="fb__row">
          <el-form-item label="你的联系邮箱" :error="errors.email" class="fb__col--grow">
            <div class="fb__emailline">
              <el-input
                v-model="form.email"
                placeholder="填你的邮箱，用来收验证码，也方便开发者回访"
                aria-label="联系邮箱"
                :disabled="verified"
                @input="onEmailEdit"
              />
              <el-button
                v-if="!verified"
                :disabled="!canSendCode || sendingCode"
                @click="sendCode"
              >
                {{ sendingCode ? '发送中…' : (countdown > 0 ? `${countdown}s 后可重发` : '发送验证码') }}
              </el-button>
            </div>
          </el-form-item>
        </div>

        <el-form-item v-if="codeState !== 'idle' && !verified" label="邮箱验证码" :error="errors.code">
          <div class="fb__emailline">
            <el-input
              v-model="form.code"
              placeholder="打开邮箱，把 6 位验证码填进来"
              aria-label="邮箱验证码"
              maxlength="6"
              @keyup.enter="verifyCode"
            />
            <el-button :disabled="verifying || !form.code" @click="verifyCode">
              {{ verifying ? '验证中…' : '验证' }}
            </el-button>
          </div>
          <div class="fb__hint">验证码 10 分钟内有效；没收到就再点一次「发送验证码」。</div>
        </el-form-item>

        <div v-if="verified" class="fb__ok">✓ 邮箱已验证：{{ form.email }}</div>

        <el-form-item label="问题描述" :error="errors.description">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="5"
            maxlength="1000"
            show-word-limit
            placeholder="什么时候、在哪个页面、点了什么、出现了什么。越具体越好查。"
          />
          <div class="fb__hint">请不要填写学生的真实姓名、学号等信息 —— 这段文字会原样发出去。</div>
        </el-form-item>

        <el-form-item>
          <el-checkbox v-model="form.includeDiagnostics">
            附带诊断包（应用版本、脱敏后的操作日志、报错记录）
          </el-checkbox>
          <div class="fb__hint">
            诊断包里<b>不含</b>学生姓名、学号、成绩；日志里的姓名、学号、电话都做过打码。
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
          <!-- 浏览器预览发不了邮件时才需要"保存反馈包"；桌面端直接发送（2.3.4 收敛） -->
          <el-button v-if="!isElectron()" :disabled="saving" @click="savePackage">
            {{ saving ? '正在打包…' : '保存反馈包' }}
          </el-button>
          <el-button
            type="primary"
            :disabled="sending || !verified"
            @click="sendMail"
          >
            {{ sending ? '正在发送…' : '连接网络并发送' }}
          </el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
/**
 * 意见反馈（1.4 · 邮箱验证 + 中继直发）。
 *
 * 用户只填"自己邮箱"并收一封验证码邮件，验证通过后即可发送。真正发信用开发者
 * QQ 邮箱中继（feedbackRelay.js，主进程持有，渲染层不接触发件凭据），收件人默认
 * 开发者 QQ，回信地址 = 用户已验证的邮箱。
 *
 * 通道：feedback:sendCode / feedback:verifyCode / feedback:send（preload）。
 * 发件凭据只在主进程（feedbackRelay.js），渲染层不接触。
 */
import { ref, reactive, computed, watch, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import {
  validateFeedback, buildFeedbackSubject, buildFeedbackBody, DEFAULT_FEEDBACK_EMAIL
} from '../../utils/feedback'
import { ensureNet } from '../../utils/netAccess'
import { isElectron } from '../../utils/ebridge'
import { useAppStore } from '../../stores/appStore'

const props = defineProps({
  visible: { type: Boolean, default: false },
  errorText: { type: String, default: '' },
  appInfo: { type: Object, default: () => ({}) },
  email: { type: String, default: '' },
  title: { type: String, default: '意见反馈' },
  onSavePackage: { type: Function, default: null }
})
const emit = defineEmits(['update:visible', 'sent'])

const store = useAppStore()
const form = reactive({
  email: '', code: '', description: '', includeDiagnostics: true, errorText: ''
})
const errors = reactive({ email: '', code: '', description: '' })
const codeState = ref('idle') // idle | sent | verified
const sendingCode = ref(false)
const verifying = ref(false)
const sending = ref(false)
const saving = ref(false)
const countdown = ref(0)
let timer = null

const toEmail = computed(() =>
  String(store.settings?.feedbackEmail || props.email || DEFAULT_FEEDBACK_EMAIL).trim()
)
const verified = computed(() => codeState.value === 'verified')
const canSendCode = computed(() => {
  const e = String(form.email || '').trim()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && countdown.value === 0 && !sendingCode.value
})

const emailHint = computed(() => {
  if (!isElectron()) return '浏览器预览不能直接发邮件，请用「保存反馈包」。'
  if (!String(form.email || '').trim()) return '先填你的联系邮箱，点「发送验证码」。'
  if (verified.value) return `邮箱已验证，将发送至：${toEmail.value}`
  if (codeState.value === 'sent') return '请输入邮件里的 6 位验证码并点「验证」。'
  return '填邮箱并点「发送验证码」，打开邮箱验证。'
})

watch(() => props.visible, (v) => {
  if (!v) return
  form.email = String(store.settings?.feedbackSenderEmail || props.email || '').trim()
  form.code = ''
  form.errorText = String(props.errorText || '')
  form.description = ''
  codeState.value = 'idle'
  errors.email = errors.code = errors.description = ''
})

onBeforeUnmount(() => { if (timer) clearInterval(timer) })

function onEmailEdit() {
  if (codeState.value !== 'idle') { codeState.value = 'idle'; form.code = '' }
}
function clearErrors() { errors.email = errors.code = errors.description = '' }
function check() {
  clearErrors()
  // 邮箱规范化：去首尾空格 + 统一小写（避免大小写/空白导致的"识别不了"类误报）
  form.email = String(form.email || '').trim().toLowerCase()
  const e = form.email
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) errors.email = '邮箱格式不正确，示例：name@example.com'
  const r = validateFeedback({ type: '其它', description: form.description })
  errors.description = r.errors.description || ''
  return !errors.email && !errors.description
}

async function sendCode() {
  if (!canSendCode.value) return
  if (!(await ensureNet('feedback'))) return
  sendingCode.value = true
  try {
    const r = await window.api.feedbackSendCode({ email: String(form.email || '').trim() })
    if (!r || !r.ok) { ElMessage.error(r?.reason || '发送验证码失败'); return }
    codeState.value = 'sent'
    ElMessage.success('验证码已发送，请去邮箱查看')
    countdown.value = 60
    timer = setInterval(() => {
      countdown.value -= 1
      if (countdown.value <= 0) { countdown.value = 0; clearInterval(timer); timer = null }
    }, 1000)
  } catch (e) {
    ElMessage.error(`发送验证码失败：${e?.message || e}`)
  } finally {
    sendingCode.value = false
  }
}

async function verifyCode() {
  if (!String(form.code || '').trim()) { errors.code = '请输入验证码'; return }
  errors.code = ''
  verifying.value = true
  try {
    const r = await window.api.feedbackVerifyCode({
      email: String(form.email || '').trim(),
      code: String(form.code || '').trim()
    })
    if (!r || !r.ok) { errors.code = r?.reason || '验证失败'; return }
    codeState.value = 'verified'
    ElMessage.success('邮箱验证通过')
  } catch (e) {
    errors.code = `验证失败：${e?.message || e}`
  } finally {
    verifying.value = false
  }
}

async function collectDiagnosticsAttachment() {
  try {
    const r = await window.api?.diagnostics({ 版本: props.appInfo?.['应用版本'], 页面: props.appInfo?.['当前页面'] })
    if (r && r.ok && r.path) return { path: r.path, filename: '诊断信息.txt' }
  } catch (_) { /* 诊断拿不到就不附，不因此挡住反馈 */ }
  return null
}

function bodyText() {
  return buildFeedbackBody({
    type: '其它',
    description: form.description,
    contact: String(form.email || '').trim(), // 已验证邮箱即回访联系方式
    appInfo: props.appInfo,
    errorText: form.errorText.trim(),
    hasDiagnostics: form.includeDiagnostics
  })
}

async function sendMail() {
  if (!check()) return
  if (!verified.value) { ElMessage.warning('请先验证邮箱'); return }
  if (!isElectron()) { ElMessage.warning('浏览器预览不能直接发邮件，请用「保存反馈包」'); return }
  if (!(await ensureNet('feedback'))) return

  sending.value = true
  try {
    const attachments = []
    if (form.includeDiagnostics) {
      const att = await collectDiagnosticsAttachment()
      if (att) attachments.push(att)
    }
    const email = String(form.email || '').trim()
    const r = await window.api.feedbackSend({
      to: toEmail.value,
      subject: buildFeedbackSubject({ type: '其它', version: props.appInfo?.['应用版本'] }),
      body: bodyText(),
      replyTo: email,
      attachments
    })
    if (!r || !r.ok) { ElMessage.error(r?.reason || '发送失败'); return }
    // 记住联系邮箱，下次免填
    store.settings = { ...store.settings, feedbackSenderEmail: email }
    store.markDirty('settings')
    emit('sent', { via: 'smtp', to: toEmail.value })
    ElMessage.success('反馈已发送，感谢反馈')
    emit('update:visible', false)
  } catch (e) {
    ElMessage.error(`发送失败：${e?.message || e}`)
  } finally {
    sending.value = false
  }
}

async function savePackage() {
  if (!check()) return
  if (typeof props.onSavePackage !== 'function') { ElMessage.error('当前环境不支持保存反馈包'); return }
  saving.value = true
  try {
    const r = await props.onSavePackage({
      text: bodyText(),
      includeDiagnostics: form.includeDiagnostics,
      meta: { type: '其它' }
    })
    if (!r || !r.ok) { ElMessage.error(`保存失败：${r?.error || '未知原因'}`); return }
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
  margin: 0 0 12px; font-size: 13px; line-height: 1.7; color: var(--el-text-color-regular);
  background: var(--el-fill-color-light); border-radius: 6px; padding: 8px 12px;
}
.fb__hint { font-size: 12px; line-height: 1.6; color: var(--el-text-color-secondary); margin-top: 4px; }
.fb__emailline { display: flex; gap: 8px; width: 100%; }
.fb__emailline .el-input { flex: 1; }
.fb__ok { font-size: 13px; color: var(--el-color-success); padding: 8px 12px; background: var(--el-color-success-light-9); border-radius: 6px; margin-bottom: 14px; }
.fb__error { width: 100%; padding: 8px 10px; border: 1px solid var(--el-border-color); border-radius: 6px; background: var(--el-fill-color-lighter); }
.fb__error-title { font-size: 12px; color: var(--el-text-color-secondary); margin-bottom: 6px; }
.fb__footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.fb__email-hint { font-size: 12px; color: var(--el-color-warning); text-align: left; line-height: 1.5; }
.fb__footer-btns { flex: none; display: flex; gap: 8px; }
@media (max-width:480px){ .fb__emailline { flex-direction: column; } }
</style>
