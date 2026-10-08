<template>
  <el-dialog
    :model-value="visible"
    :title="title"
    width="620px"
    append-to-body
    @update:model-value="$emit('update:visible', $event)"
  >
    <div class="fb">
      <p class="fb__lead">
        这是个纯本地应用，没有服务端 —— 所以这里没有「提交」按钮。
        下面两条路都能把反馈真的送到开发者手里，选一条即可。
      </p>

      <el-form label-position="top" @submit.prevent>
        <el-form-item label="反馈类型" :error="errors.type">
          <el-select v-model="form.type" placeholder="请选择" style="width: 100%" aria-label="反馈类型">
            <el-option v-for="t in FEEDBACK_TYPES" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>

        <el-form-item label="问题描述" :error="errors.description">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="5"
            maxlength="1000"
            show-word-limit
            placeholder="什么时候、在哪个页面、点了什么、出现了什么。越具体越好查。"
          />
          <div class="fb__hint">
            请不要在这里填写学生的真实姓名、学号等信息 —— 这段文字会原样发出去。
          </div>
        </el-form-item>

        <el-form-item label="联系方式（选填）" :error="errors.contact">
          <el-input v-model="form.contact" placeholder="微信 / 邮箱 / 电话，方便回访" />
        </el-form-item>

        <!-- 接收反馈的邮箱（批次六从设置页搬来）：它只影响「用邮件发送」这一个按钮，
             摆在它旁边才说得通 —— 原先它在设置页的「帮助与反馈」卡里，离这个按钮
             隔着一次页面跳转，用户看到"尚未设置接收邮箱"时根本不知道去哪儿填。
             改完立刻写回设置（update:email），下次打开还在。 -->
        <el-form-item label="接收反馈的邮箱">
          <el-input
            v-model="emailDraft"
            placeholder="填了才能用「邮件发送」"
            aria-label="接收反馈的邮箱"
            @change="$emit('update:email', emailDraft)"
          />
          <div class="fb__hint">
            这是<b>收件人</b>地址（开发者或你自己）。留空时「用邮件发送」不可用，
            「保存反馈包」照常能用。
          </div>
        </el-form-item>

        <el-form-item :label="`截图（选填，最多 ${MAX_SCREENSHOTS} 张）`">
          <div class="fb__shots">
            <div v-for="(s, i) in shots" :key="i" class="fb__shot">
              <img :src="s.url" :alt="`截图 ${i + 1}`" />
              <el-button
                class="fb__shot-del" size="small" circle text
                :aria-label="`删除第 ${i + 1} 张截图`"
                @click="removeShot(i)"
              >
                ×
              </el-button>
            </div>
            <label v-if="shots.length < MAX_SCREENSHOTS" class="fb__add">
              <input type="file" accept="image/*" multiple class="fb__file" @change="onPickFiles" />
              <span>＋ 添加图片</span>
            </label>
          </div>
          <div class="fb__hint">
            截图只能在「保存反馈包」那条路里带走；发邮件时请把它作为附件手动加上。
          </div>
        </el-form-item>

        <el-form-item>
          <el-checkbox v-model="form.includeDiagnostics">
            附带诊断信息（应用版本、脱敏后的操作日志、报错记录）
          </el-checkbox>
          <div class="fb__hint">
            诊断信息里<b>不含</b>学生姓名、学号、成绩，也不含谈话与心理记录正文；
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
          <el-button type="primary" :disabled="!!emailHint" @click="sendMail">用邮件发送</el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
/**
 * 意见反馈（批次四 · 4B）。
 *
 * 组件本身只管两件事：收集表单、把两条通道各自需要的东西交给调用方。
 * 正文怎么拼、校验规则、mailto 怎么编码，全在 `utils/feedback.js` 里 ——
 * 那些是能单测的纯函数，不该藏在 SFC 里。
 *
 * 批次六：「接收反馈的邮箱」从设置页搬了进来（它只影响本对话框的「用邮件发送」），
 * 改完通过 `update:email` 写回设置 —— 设置页那边只负责存，不再画这个框。
 */
import { ref, reactive, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  FEEDBACK_TYPES, MAX_SCREENSHOTS,
  validateFeedback, buildFeedbackSubject, buildFeedbackBody, buildMailtoUrl,
  canAddScreenshot, dataUrlToBase64
} from '../../utils/feedback'
import { ensureNet } from '../../utils/netAccess'

const props = defineProps({
  visible: { type: Boolean, default: false },
  /** 打开对话框时随表单预填的最近一条错误（来自 rendererErrors） */
  errorText: { type: String, default: '' },
  /** 环境摘要：{ 应用版本, 档位, 系统, … }，由调用方给（它才知道这些） */
  appInfo: { type: Object, default: () => ({}) },
  /** 接收邮箱；为空时「用邮件发送」不可用 */
  email: { type: String, default: '' },
  title: { type: String, default: '意见反馈' },
  /** 调用方去打包并落盘；收到返回的 { ok, path, error } */
  onSavePackage: { type: Function, default: null }
})
const emit = defineEmits(['update:visible', 'update:email', 'sent'])

const form = reactive({ type: '', description: '', contact: '', errorText: '', includeDiagnostics: true })
const errors = reactive({ type: '', description: '', contact: '' })
const shots = ref([])       // [{ url, base64, ext }]
const saving = ref(false)
/** 接收邮箱的草稿（批次六搬进本对话框）。改完 @change 时写回设置。 */
const emailDraft = ref(String(props.email || ''))

// 每次打开都从调用方给的那条错误重新填一次：用户上一次删掉的内容不该在
// 再次打开时又冒出来（"我明明删了它怎么还在"是最烦人的那种状态）。
watch(() => props.visible, (v) => {
  if (!v) return
  form.errorText = String(props.errorText || '')
  errors.type = errors.description = errors.contact = ''
  emailDraft.value = String(props.email || '')
})

const emailHint = computed(() => {
  const e = String(emailDraft.value || '').trim()
  return e ? '' : '尚未设置接收邮箱：在上面那一栏填写，或改用「保存反馈包」。'
})

function clearErrors() {
  errors.type = errors.description = errors.contact = ''
}

function check() {
  clearErrors()
  const r = validateFeedback(form)
  Object.assign(errors, r.errors)
  return r.ok
}

/** 用户挑图片：一张一张过闸门，不合格的说清是哪个文件、为什么 */
async function onPickFiles(event) {
  const files = [...((event.target && event.target.files) || [])]
  if (event.target) event.target.value = ''      // 允许重复选同一个文件
  for (const f of files) {
    const gate = canAddScreenshot(f, shots.value)
    if (!gate.ok) { ElMessage.warning(`${f.name}：${gate.error}`); continue }
    try {
      const url = await readAsDataUrl(f)
      const parsed = dataUrlToBase64(url)
      if (!parsed) { ElMessage.warning(`${f.name}：读不出图片内容`); continue }
      shots.value = [...shots.value, { url, base64: parsed.base64, ext: parsed.ext }]
    } catch (e) {
      ElMessage.warning(`${f.name}：读取失败（${e?.message || e}）`)
    }
  }
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result || ''))
    r.onerror = () => reject(new Error('文件读取出错'))
    r.readAsDataURL(file)
  })
}

function removeShot(i) {
  shots.value = shots.value.filter((_, idx) => idx !== i)
}

/** 反馈正文（两条通道共用同一份，措辞才不会一处一个样） */
function bodyText() {
  return buildFeedbackBody({
    type: form.type,
    description: form.description,
    contact: form.contact,
    appInfo: props.appInfo,
    errorText: form.errorText.trim(),
    hasDiagnostics: form.includeDiagnostics,
    screenshotCount: shots.value.length
  })
}

/**
 * 主通道：调起系统邮件。
 *
 * 走 `window.open(mailto:…)` 而不是新开一条 IPC：主进程的
 * `setWindowOpenHandler` 本来就只放行 http/https/mailto 并转给
 * `shell.openExternal`，其余一律 deny —— 这条现成的闸门比新加一条
 * "渲染层要求主进程打开任意 URL"的 IPC 安全得多。
 *
 * 「连接外部网络」关着时**这里**先问一句（批次八 · 8B），而不是让主进程那个
 * 原生框去问：用户此刻正站在反馈窗口前面，弹窗该是这一页的一部分，而且
 * 这里能顺带把「取消的话内容还在」说清楚 —— 主进程那边看不到这个窗口。
 * 选「只这一次」留下的单次放行，正好被紧接着的 window.open 消费掉。
 */
async function sendMail() {
  if (!check()) return
  const email = String(emailDraft.value || '').trim()
  if (email !== String(props.email || '').trim()) emit('update:email', email)
  if (!email) { ElMessage.warning(emailHint.value); return }
  if (!(await ensureNet('mailto'))) return
  const url = buildMailtoUrl({
    email,
    subject: buildFeedbackSubject({ type: form.type, version: props.appInfo['应用版本'] }),
    body: bodyText()
  })
  window.open(url)
  emit('sent', { via: 'mail' })
  emit('update:visible', false)
}

/** 备选通道：打包落盘（截图与诊断信息都装得进去） */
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
      screenshots: shots.value.map(s => `data:image/${s.ext === 'jpg' ? 'jpeg' : s.ext};base64,${s.base64}`),
      includeDiagnostics: form.includeDiagnostics,
      meta: { type: form.type, contact: form.contact }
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
.fb__shots { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.fb__shot { position: relative; width: 72px; height: 72px; }
.fb__shot img {
  width: 100%; height: 100%; object-fit: cover;
  border: 1px solid var(--el-border-color); border-radius: 6px;
}
.fb__shot-del {
  position: absolute; top: -8px; right: -8px;
  background: var(--el-bg-color); border: 1px solid var(--el-border-color);
  width: 20px; height: 20px; line-height: 1;
}
.fb__add {
  width: 72px; height: 72px; display: flex; align-items: center; justify-content: center;
  border: 1px dashed var(--el-border-color); border-radius: 6px;
  font-size: 12px; color: var(--el-text-color-secondary); cursor: pointer;
}
.fb__add:hover { border-color: var(--el-color-primary); color: var(--el-color-primary); }
.fb__file { display: none; }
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
