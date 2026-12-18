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
    <p v-if="hasBackup">
      应用上次没有正常退出（可能是崩溃、断电或强制关闭），并且本机有一份完整备份。
      如果你刚才正在编辑数据，建议先「导出留底」再决定是否恢复；顺手「导出诊断包」
      发给开发者，能帮我们更快定位这次异常。
    </p>
    <p v-else>
      应用上次没有正常退出（可能是崩溃、断电或强制关闭）。数据会自动保存，通常无碍；
      建议「导出诊断包」发给开发者定位问题。若数据看起来不对，可到「设置 → 数据与备份」恢复。
    </p>
    <template #footer>
      <el-button @click="onContinue">继续使用</el-button>
      <el-button v-if="hasBackup" @click="onExport">导出留底</el-button>
      <el-button v-if="hasBackup" @click="onRestore">恢复备份</el-button>
      <!-- 一键回滚（2026-12-03 P1-6）：如果异常退出发生在"重启安装更新"之后，
           最近一份更新前备份就是回到上一版本的唯一通道。以前这个入口只在设置页
           —— 新版本起不来时设置页恰恰进不去，等于把钥匙锁在了门里。 -->
      <el-button v-if="hasBackup && hasPreUpdateBackup" type="warning" plain :loading="busy" @click="onRollbackUpdate">
        回滚到更新前
      </el-button>
      <el-button v-else-if="!hasBackup" type="primary" :loading="busy" @click="onDiagnostics">导出诊断包</el-button>
      <el-button v-if="hasBackup" :loading="busy" @click="onDiagnostics">导出诊断包</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { exportDiagnostics, getAppVersion, openPath } from '../utils/ebridge'
import { getRuntimeErrors } from '../utils/rendererErrors'
import { dataStatsOf } from '../utils/diagnosticsExport'
import { withBusy } from '../utils/busyFeedback'
import { listPreUpdateBackups, rollbackFromPreUpdate } from '../utils/preUpdateBackup'

const visible = ref(false)
const hasBackup = ref(false)
const busy = ref(false)
/** 本机是否有「更新前备份」（区别于普通完整备份）：有才显示一键回滚 */
const hasPreUpdateBackup = ref(false)
const router = useRouter()
const store = useAppStore()

onMounted(async () => {
  try {
    const h = await window.electronAPI.app.startupHealth()
    if (h && h.abnormalExit) {
      visible.value = true
      hasBackup.value = !!h.hasBackup
    }
  } catch (_) { /* 取不到就静默跳过 */ }
  // 更新前备份名单：列不出来（非桌面端/目录为空）就隐藏回滚按钮，不报错打扰
  try {
    const list = await listPreUpdateBackups()
    hasPreUpdateBackup.value = Array.isArray(list) && list.length > 0
  } catch (_) {
    hasPreUpdateBackup.value = false
  }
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

/** 一键回滚到更新前：把最新一份更新前备份整库恢复（数据层面回到装新版之前）。 */
async function onRollbackUpdate() {
  if (busy.value) return
  busy.value = true
  try {
    const list = await listPreUpdateBackups()
    const latest = Array.isArray(list) && list.length ? list[0] : null
    if (!latest) {
      ElMessage.error('没有找到更新前备份')
      return
    }
    await rollbackFromPreUpdate(store, latest.name)
    visible.value = false
    ElMessage.success('已回滚到更新前的数据')
  } catch (e) {
    ElMessage.error(`回滚失败：${e?.message || e}。可到「设置 → 数据与备份」手动恢复`)
  } finally {
    busy.value = false
  }
}

/** 一键导出诊断包（崩溃报告口径）：只带计数与错误摘要，不带学生数据正文。 */
async function onDiagnostics() {
  if (busy.value) return
  busy.value = true
  try {
    const counts = {}
    for (const [k, v] of Object.entries(dataStatsOf(store))) counts[k] = v
    const version = await getAppVersion()
    const r = await withBusy(() => exportDiagnostics({
      version,
      route: router.currentRoute.value.path,
      storage: { ok: true, totalBytes: 0, items: [] },
      counts,
      errors: getRuntimeErrors()
    }), { text: '正在整理诊断信息…' })
    if (!r?.ok) {
      ElMessage.error(`导出失败：${r?.error || '非桌面端环境'}`)
      return
    }
    await openPath(r.dir)
    ElMessage.success('诊断信息已导出，并打开所在目录')
    visible.value = false
  } catch (e) {
    ElMessage.error(`导出失败：${e?.message || e}`)
  } finally {
    busy.value = false
  }
}
</script>
