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
      <template v-else>
        <nav class="cadre-app__nav" aria-label="班委工作区">
          <button
            v-for="page in pages"
            :key="page.path"
            type="button"
            class="cadre-app__nav-item"
            :class="{ 'is-active': route.path === page.path }"
            @click="router.push(page.path)"
          >{{ page.label }}</button>
          <button type="button" class="cadre-app__nav-item" :class="{ 'is-active': panel === 'members' }" @click="openPanel('members')">成员设备</button>
          <button type="button" class="cadre-app__nav-item" :class="{ 'is-active': panel === 'export' }" @click="openPanel('export')">交接导出</button>
          <el-button class="cadre-app__leave" link type="warning" @click="confirmLeave">退出班级</el-button>
        </nav>
        <section class="cadre-app__workspace">
          <h2>{{ workspace.name }}</h2>
          <el-alert
            v-if="workspace.source === 'demo'"
            title="演示班级不能导出正式交接包"
            type="warning"
            :closable="false"
            show-icon
          />
        </section>
        <CadreMembersDevices v-if="panel === 'members'" />
        <CadreExportCenter v-else-if="panel === 'export'" />
        <router-view v-else class="cadre-app__view" />
      </template>
    </main>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../../stores/appStore'
import CadreWorkspaceSetup from './CadreWorkspaceSetup.vue'
import CadreMembersDevices from './CadreMembersDevices.vue'
import CadreExportCenter from './CadreExportCenter.vue'
import { useCadreWorkspace } from './cadreWorkspace'

const store = useAppStore()
const { workspace, createWorkspace, clearWorkspace } = useCadreWorkspace(store)
const route = useRoute()
const router = useRouter()
const panel = ref('')
const pages = [
  { path: '/students', label: '学生' },
  { path: '/talks', label: '谈话' },
  { path: '/attendance', label: '考勤' },
  { path: '/leave', label: '请假' },
  { path: '/dorm', label: '宿舍' },
  { path: '/psych', label: '心理' },
  { path: '/tasks', label: '待办' }
]

watch(() => workspace.value?.name, (name) => {
  if (name && !pages.some(page => route.path === page.path)) router.replace('/students')
}, { immediate: true })

function openPanel(name) {
  panel.value = name
  router.replace('/students')
}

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
  panel.value = ''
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
  max-width: 1180px;
  margin: 0 auto;
  padding: 32px 24px;
}
.cadre-app__nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}
.cadre-app__nav-item {
  padding: 7px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--card);
  color: var(--text-2);
  font: inherit;
  font-size: var(--fs-sm);
  cursor: pointer;
}
.cadre-app__nav-item.is-active {
  border-color: var(--accent-line);
  background: var(--accent-soft);
  color: var(--accent);
}
.cadre-app__workspace {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.cadre-app__workspace h2 { margin: 0; font-size: 19px; }
.cadre-app__view { min-height: 480px; }
.cadre-app__leave { flex: 0 0 auto; }
/* 班委版不显示跨班筛选：共享页面复用同一份组件，仅由外壳隐藏。 */
.cadre-app :deep(.el-select[aria-label="班级"]) { display: none; }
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
