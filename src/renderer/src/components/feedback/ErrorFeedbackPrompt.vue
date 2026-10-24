/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    v-model="promptVisible"
    title="程序出现了一个错误"
    width="540px"
    append-to-body
  >
    <div class="efp">
      <p class="efp__lead">这个错误已经被记下来了（在设置页可以随诊断包一起导出）。</p>
      <pre class="efp__msg">{{ message }}</pre>
      <p class="efp__note">
        你可以直接把诊断信息导出发给开发者；也可以顺手写一句当时在做什么 ——
        报告里有报错，但没有「你点了哪个按钮」。
      </p>
      <el-checkbox v-model="neverAgain">以后不再弹这个提示</el-checkbox>
    </div>

    <template #footer>
      <div class="efp__footer">
        <el-button @click="dismiss">知道了</el-button>
        <el-button :disabled="exporting || !isElectronMode" @click="exportDiagnostics">
          {{ exporting ? '正在导出…' : '导出诊断信息' }}
        </el-button>
        <el-button type="primary" @click="openFeedback">反馈问题</el-button>
      </div>
    </template>
  </el-dialog>

  <SupportFeedbackDialog
    v-model:visible="feedbackVisible"
    :store="store"
    :app-version="APP_VERSION"
    :tier-label="tierStore.tierLabel"
    :activated="tierStore.activated"
    :route-path="route.path"
    :error-text="message"
    title="反馈问题"
  />
</template>

<script setup>
/**
 * 出错时的反馈入口（批次四 · 4B + 4C）。
 *
 * ── 为什么要弹这个，和 rendererErrors 的"不弹窗"是不是矛盾 ────────
 * 不矛盾。`rendererErrors` 拒绝的是"**每个**错误都弹一次"：模板里抛错会每帧
 * 一次，那样弹窗会刷屏，用户除了学会关弹窗什么也学不到。这里弹的是
 * **每次会话最多一次**，并且回答的是一个别处回答不了的问题：
 * "你刚才看到的那一下不正常，要不要告诉我们？"
 *
 * 出错的**那一刻**是唯一还知道"我当时在点哪个按钮"的时刻。等用户回到设置页
 * 自己找反馈入口时，这句话已经想不起来了 —— 而它恰好是报告里唯一查不到的
 * 东西（见 feedback.js 的正文结构：环境、报错都能自动带，只有"我在干什么"
 * 得靠人）。
 *
 * 所以：一次会话一次，可勾"不再提示"，并且按钮里同时给出**两条**出口
 * （导诊断信息 / 写反馈），而不是只有一个"确定"。
 */
import { ref, onMounted, onUnmounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useRoute } from 'vue-router'
import { useAppStore } from '../../stores/appStore'
import { useTierStore } from '../../features/tierStore'
import { subscribeErrors } from '../../utils/rendererErrors'
import { buildDiagnosticsPayload } from '../../utils/diagnosticsExport'
import { exportDiagnosticPackage, isElectron, openPath } from '../../utils/ebridge'
import { APP_VERSION } from '../../utils/version'
import SupportFeedbackDialog from './SupportFeedbackDialog.vue'

const store = useAppStore()
const tierStore = useTierStore()
const route = useRoute()
const isElectronMode = isElectron()

const promptVisible = ref(false)
const feedbackVisible = ref(false)
const exporting = ref(false)
const neverAgain = ref(false)
const message = ref('')
/** 一次会话只弹一次：不然后面每来一条错误都会再弹 */
let shownThisSession = false

let unsubscribe = null

onMounted(() => {
  unsubscribe = subscribeErrors((entry) => {
    if (shownThisSession) return
    // 「不再提示」是**记住的偏好**，不是这次会话的开关
    if (store.settings?.errorsPrompt === false) return
    shownThisSession = true
    message.value = `${entry.message || '未知错误'}${entry.where ? `\n（${entry.where}）` : ''}`
    promptVisible.value = true
  })
})

onUnmounted(() => {
  if (unsubscribe) unsubscribe()
})

function dismiss() {
  promptVisible.value = false
  if (neverAgain.value) {
    store.settings = { ...store.settings, errorsPrompt: false }
    store.markDirty('settings')
    ElMessage.success('以后不再弹这个提示（可在设置页重新打开）')
  }
}

function openFeedback() {
  promptVisible.value = false
  feedbackVisible.value = true
}

async function exportDiagnostics() {
  exporting.value = true
  try {
    const r = await exportDiagnosticPackage(buildDiagnosticsPayload({
      store,
      routePath: route.path,
      tierLabel: tierStore.tierLabel,
      activated: tierStore.activated
    }))
    if (!r?.ok) {
      ElMessage.error(`导出失败：${r?.error || '非桌面端环境'}`)
      return
    }
    await openPath(r.dir)
    promptVisible.value = false
    ElMessage.success(`诊断包已导出（${Math.round((r.bytes || 0) / 1024)} KB），已打开所在目录`)
  } catch (e) {
    ElMessage.error(`导出失败：${e?.message || e}`)
  } finally {
    exporting.value = false
  }
}

</script>

<style scoped>
.efp__lead { margin: 0 0 8px; font-size: 13px; color: var(--el-text-color-regular); }
.efp__msg {
  margin: 0 0 12px;
  padding: 8px 10px;
  max-height: 160px;
  overflow: auto;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  background: var(--el-fill-color-light);
  border-radius: 6px;
  color: var(--el-color-danger);
}
.efp__note { margin: 0 0 10px; font-size: 12px; line-height: 1.7; color: var(--el-text-color-secondary); }
.efp__footer { display: flex; justify-content: flex-end; gap: 8px; }
</style>
