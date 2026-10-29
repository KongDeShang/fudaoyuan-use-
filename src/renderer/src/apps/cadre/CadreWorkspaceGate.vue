/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <slot v-if="!isCadre" />
  <CadreWorkspaceSetup v-else-if="!hasWorkspace" :create="createWorkspace" />
  <div v-else class="cadre-bound">
    <div class="cadre-bound__bar">
      <span class="cadre-bound__name">{{ workspace.name }}</span>
      <el-button link type="warning" size="small" class="cadre-leave" @click="confirmLeave">退出班级</el-button>
    </div>
    <slot />
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { useCadreWorkspace } from './cadreWorkspace'
import CadreWorkspaceSetup from './CadreWorkspaceSetup.vue'
import { useTierStore } from '../../features/tierStore'
import { PRODUCT_CAPABILITIES } from '../../features/productContext'
import { cadreSyncInit, cadreSyncStart } from '../../utils/cadreSyncBridge'

const isCadre = PRODUCT_CAPABILITIES.isCadre
const store = useAppStore()
const { workspace, hasWorkspace, createWorkspace, ensureClassId, clearWorkspace } = useCadreWorkspace(store)
const tier = useTierStore()

onMounted(async () => {
  // 旧版工作区只有班名；在进入任何页面之前补一次稳定主键。
  ensureClassId()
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

async function confirmLeave() {
  try {
    await ElMessageBox.confirm(
      '退出只会解除本机的班级绑定，不会删除学生、记录、附件或设置。'
      + '需要清理本机数据时，请先在设置里备份，再使用数据清理/恢复出厂；'
      + '重新创建班级不会自动把旧班级的记录归到新班。',
      '退出班级',
      { type: 'warning', confirmButtonText: '退出班级', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  clearWorkspace()
  ElMessage.success('已退出班级工作区')
}
</script>

<style scoped>
.cadre-bound__bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--card);
}
.cadre-bound__name {
  color: var(--text-1);
  font-weight: 600;
}
.cadre-bound :deep(.cadre-leave) {
  color: var(--warn-ink);
}
</style>
