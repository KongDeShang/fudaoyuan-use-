/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    v-model="visible"
    title="检测到上次未正常退出"
    width="560px"
    append-to-body
    :close-on-click-modal="false"
    :show-close="false"
  >
    <p>
      应用上次没有正常退出（可能是崩溃、断电或强制关闭），并且本机有一份完整备份。
      如果你刚才正在编辑数据，建议先「导出留底」再决定是否恢复。
    </p>
    <template #footer>
      <el-button @click="onContinue">继续使用</el-button>
      <el-button @click="onExport">导出留底</el-button>
      <el-button type="primary" @click="onRestore">恢复备份</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useRouter } from 'vue-router'

const visible = ref(false)
const router = useRouter()

onMounted(async () => {
  try {
    const h = await window.electronAPI.app.startupHealth()
    if (h && h.abnormalExit && h.hasBackup) visible.value = true
  } catch (_) { /* 取不到就静默跳过 */ }
})

function openDataPane() {
  visible.value = false
  router.push({ path: '/settings', query: { tab: 'data' } })
}

function onContinue() {
  visible.value = false
}

function onExport() {
  openDataPane()
  ElMessage.info('已打开「数据与备份」，请在这里导出完整备份留底')
}

function onRestore() {
  openDataPane()
  ElMessage.info('已打开「数据与备份」，请在这里从完整备份恢复')
}
</script>
