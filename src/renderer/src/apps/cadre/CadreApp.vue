/* ==================================================
 * 本地班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="cadre-app">
    <header class="cadre-app__header">
      <div>
        <div class="cadre-app__eyebrow">本地班干部工作平台</div>
        <h1>班干部工作台</h1>
      </div>
      <div class="cadre-app__tags">
        <el-tag type="info" effect="plain">单班 · 本机</el-tag>
        <el-tag v-if="workspace" :type="workspace.source === 'demo' ? 'warning' : 'success'" effect="plain">
          {{ workspace.source === 'demo' ? '演示班' : '真实班' }}
        </el-tag>
      </div>
    </header>

    <main class="cadre-app__main">
      <CadreWorkspaceSetup v-if="!workspace" :create="createWorkspace" />
      <section v-else class="cadre-app__welcome">
        <h2>{{ workspace.name }}</h2>
        <p>班级工作区已绑定。学生与业务页面将在下一批接入，当前不复制共享业务页面。</p>
        <el-alert
          v-if="workspace.source === 'demo'"
          title="演示班级不能导出正式交接包"
          type="warning"
          :closable="false"
          show-icon
        />
        <el-button class="cadre-app__leave" @click="confirmLeave">退出班级</el-button>
      </section>
    </main>
  </div>
</template>

<script setup>
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import CadreWorkspaceSetup from './CadreWorkspaceSetup.vue'
import { useCadreWorkspace } from './cadreWorkspace'

const store = useAppStore()
const { workspace, createWorkspace, clearWorkspace } = useCadreWorkspace(store)

async function confirmLeave() {
  try {
    await ElMessageBox.confirm(
      '退出前请先备份：退出只会解绑本机班级工作区，不会删除已存在的业务数据；'
      + '后续真正清理班级上下文时会在界面里再确认一次范围。',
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
.cadre-app {
  min-height: 100dvh;
  background: var(--bg);
  color: var(--text-1);
}
.cadre-app__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 24px;
  border-bottom: 1px solid var(--line);
  background: var(--card);
}
.cadre-app__tags { display: flex; gap: 8px; }
.cadre-app__eyebrow {
  color: var(--text-3);
  font-size: var(--fs-2xs);
}
.cadre-app__header h1 {
  margin: 3px 0 0;
  font-size: 20px;
  line-height: 1.25;
}
.cadre-app__main {
  max-width: 900px;
  margin: 0 auto;
  padding: 32px 24px;
}
.cadre-app__welcome {
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
  box-shadow: var(--sh-xs);
}
.cadre-app__welcome h2 {
  margin: 0;
  font-size: 19px;
}
.cadre-app__welcome p {
  margin: 8px 0 18px;
  color: var(--text-3);
  font-size: var(--fs-sm);
  line-height: var(--lh-body);
}
.cadre-app__leave { margin-top: 4px; }
</style>
