/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <slot v-if="!isCadre" />
  <CadreWorkspaceSetup v-else-if="!hasWorkspace" :create="createWorkspace" />
  <slot v-else />
</template>

<script setup>
import { onMounted } from 'vue'
import { useAppStore } from '../../stores/appStore'
import { useCadreWorkspace } from './cadreWorkspace'
import CadreWorkspaceSetup from './CadreWorkspaceSetup.vue'
import { useTierStore } from '../../features/tierStore'
import { PRODUCT_CAPABILITIES } from '../../features/productContext'
import { cadreSyncInit, cadreSyncStart } from '../../utils/cadreSyncBridge'

const isCadre = PRODUCT_CAPABILITIES.isCadre
const store = useAppStore()
const { workspace, hasWorkspace, createWorkspace, ensureClassId, ensureNodeRole } = useCadreWorkspace(store)
const tier = useTierStore()

onMounted(async () => {
  // 旧版工作区只有班名；在进入任何页面之前补一次稳定主键。
  ensureClassId()
  // 旧版只有 isMonitor；补一次 nodeRole，之后以 nodeRole 为准。
  ensureNodeRole()
  // Q-9：工作区就绪即自动启动协作服务（不必先进协作页），成员电脑随后即可上线同步。
  if (!hasWorkspace.value) return
  if (workspace.value?.source === 'demo') return
  try {
    await cadreSyncInit({
      deviceId: tier.trialInfo?.deviceId || 'local-device',
      classId: String(workspace.value?.classId || ''),
      name: String(store.settings?.userName || '本机'),
      isMonitor: workspace.value?.isMonitor === true,
      isDemo: false
    })
    await cadreSyncStart({ port: 0 })
  } catch (_) {
    // 自动启动失败不阻塞进入应用；用户到协作页仍可手动开启与自检。
  }
})
</script>
