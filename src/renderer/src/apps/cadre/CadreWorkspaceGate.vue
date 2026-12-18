/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <slot v-if="!isCadre" />
  <CadreAccessGate v-else @ready="onReady">
    <CadreWorkspaceSetup v-if="!hasWorkspace" :create="createWorkspace" />
    <slot v-else />
  </CadreAccessGate>
</template>

<script setup>
import { onBeforeUnmount, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { useCadreWorkspace, workspaceDeviceName } from './cadreWorkspace'
import CadreWorkspaceSetup from './CadreWorkspaceSetup.vue'
import CadreAccessGate from './CadreAccessGate.vue'
import { useTierStore } from '../../features/tierStore'
import { PRODUCT_CAPABILITIES } from '../../features/productContext'
import { cadreSyncInit, cadreSyncStart } from '../../utils/cadreSyncBridge'

const isCadre = PRODUCT_CAPABILITIES.isCadre
const store = useAppStore()
const { workspace, hasWorkspace, createWorkspace, ensureClassId, ensureNodeRole } = useCadreWorkspace(store)
const tier = useTierStore()

/** 同步身份：设备名 = 姓名 · 职务；唯一性仍靠 deviceId。 */
function syncIdentity() {
  const ws = workspace.value
  return {
    deviceId: tier.trialInfo?.deviceId || 'local-device',
    classId: String(ws?.classId || ''),
    name: workspaceDeviceName(ws?.profile) || String(store.settings?.userName || '') || '本机',
    isMonitor: ws?.nodeRole === 'main',
    isDemo: false
  }
}

async function startSync() {
  const ws = workspace.value
  if (!ws || ws.source === 'demo') return
  try {
    const inited = await cadreSyncInit(syncIdentity())
    // 单班不变式（AGENTS.md §5）：本机参与过别的班时，主进程会拒绝绑定。
    // 这里必须说出来 —— 静默失败的表现是"协作服务打不开"，用户无从判断。
    // 注意措辞：外壳（本文件）不提供任何退出口，只指路到「班内协同」，
    // tests/static/cadrePermanentBinding 盯着这一点。
    if (inited && inited.ok === false && inited.code === 'class-rebind-blocked') {
      ElMessage.warning('本机还绑着另一个班级，请先到「班内协同」解除绑定并导出交接包')
      return
    }
    await cadreSyncStart({ port: 0 })
  } catch (_) {
    // 自动启动失败不阻塞进入应用；用户到协作页仍可手动开启与自检。
  }
}

async function refreshSyncIdentity() {
  const ws = workspace.value
  if (!ws || ws.source === 'demo') return
  try {
    await cadreSyncInit(syncIdentity())
  } catch (_) {
    // 身份刷新失败不阻塞界面；下次启动或进入协作页会再同步。
  }
}

/**
 * 登录门禁放行后才启动协作服务：未登录的实例不应该在班级局域网里
 * 以「本机」身份上线，也不该在身份未知时交换数据。
 */
async function onReady() {
  // 旧版工作区只有班名；在进入任何页面之前补一次稳定主键。
  ensureClassId()
  // 旧版只有 isMonitor；补一次 nodeRole，之后以 nodeRole 为准。
  ensureNodeRole()
  // Q-9：工作区就绪即自动启动协作服务（不必先进协作页），成员电脑随后即可上线同步。
  await startSync()
}

let identityTimer = null
watch(
  () => [
    workspace.value?.classId,
    workspace.value?.nodeRole,
    workspace.value?.profile?.name,
    workspace.value?.profile?.position
  ],
  () => {
    if (!hasWorkspace.value) return
    clearTimeout(identityTimer)
    identityTimer = setTimeout(() => { refreshSyncIdentity() }, 500)
  }
)

onBeforeUnmount(() => clearTimeout(identityTimer))
</script>
