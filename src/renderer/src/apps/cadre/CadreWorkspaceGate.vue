/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <slot v-if="!isCadre" />
  <CadreWorkspaceSetup
    v-else-if="!hasWorkspace"
    :create="createWorkspace"
    :seed-demo="seedDemo"
    :rollback="rollbackWorkspace"
  />
  <div v-else class="cadre-bound">
    <div class="cadre-bound__bar">
      <span class="cadre-bound__name">{{ workspace.name }}</span>
      <el-tag
        :type="workspace.source === 'demo' ? 'warning' : 'success'"
        effect="plain"
        size="small"
      >
        {{ workspace.source === 'demo' ? '演示班' : '真实班' }}
      </el-tag>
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

const isCadre = typeof __APP_EDITION__ === 'string' && __APP_EDITION__ === 'cadre'
const store = useAppStore()
const { workspace, hasWorkspace, createWorkspace, ensureClassId, clearWorkspace } = useCadreWorkspace(store)

onMounted(() => {
  // 旧版工作区只有班名；在进入任何页面之前补一次稳定主键。
  ensureClassId()
})

/**
 * 演示班级的数据灌入：一个班、40 人、班级名沿用工作区名。
 * 生成器与备份流程按需动态加载，真实班级的首次使用不背演示数据那 1700 行。
 */
async function seedDemo(workspaceValue) {
  const { generateDemoWorkspace } = await import('../../utils/demoWorkspaceFlow')
  return generateDemoWorkspace(store, {
    studentCount: 40,
    classCount: 1,
    classNames: [workspaceValue?.name || '']
  })
}

/** 演示数据没建成时撤销刚建的工作区，避免留下「有班无数据」 */
function rollbackWorkspace() {
  clearWorkspace()
}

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
