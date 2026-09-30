<template>
  <div class="backup-view">
    <div class="page-header">
      <h2 class="page-title">备份与迁移</h2>
    </div>

    <el-row :gutter="16">
      <!-- 导出备份 -->
      <el-col :span="12">
        <el-card shadow="hover" class="backup-card">
          <template #header><span class="card-title">📦 导出备份</span></template>
          <p class="card-desc">将所有数据导出为 JSON 文件，可用于恢复或迁移。</p>
          <el-button type="primary" @click="exportBackup" style="width: 100%">
            <el-icon><Download /></el-icon> 导出完整备份
          </el-button>
          <el-button @click="exportEncrypted" style="width: 100%; margin-top: 8px">
            <el-icon><Lock /></el-icon> 导出加密备份
          </el-button>
        </el-card>
      </el-col>

      <!-- 导入恢复 -->
      <el-col :span="12">
        <el-card shadow="hover" class="backup-card">
          <template #header><span class="card-title">📥 导入恢复</span></template>
          <p class="card-desc">从备份文件恢复数据，将覆盖当前数据。</p>
          <!-- Electron 桌面端：原生文件对话框 -->
          <el-button v-if="isElectronMode" type="success" style="width: 100%" @click="importFromElectron">
            <el-icon><Upload /></el-icon> 选择备份文件（系统对话框）
          </el-button>
          <!-- 浏览器：文件上传 -->
          <el-upload
            v-else
            :auto-upload="false"
            :show-file-list="false"
            accept=".json"
            @change="handleImportFile"
          >
            <el-button type="success" style="width: 100%">
              <el-icon><Upload /></el-icon> 选择备份文件
            </el-button>
          </el-upload>
        </el-card>
      </el-col>
    </el-row>

    <!-- 备份历史 -->
    <el-card shadow="hover" style="margin-top: 16px">
      <template #header><span class="card-title">📋 数据统计</span></template>
      <div class="backup-stats">
        <div class="backup-stat-item" v-for="(count, key) in dataStats" :key="key">
          <span class="backup-stat-item__label">{{ key }}</span>
          <span class="backup-stat-item__value">{{ count }}</span>
        </div>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { isElectron, exportBackupNative, importBackupNative } from '../utils/ebridge'

const store = useAppStore()
const isElectronMode = isElectron()

const dataStats = computed(() => ({
  '学生档案': store.students.length,
  '工作任务': store.tasks.length,
  '谈话记录': store.talks.length,
  '考勤记录': store.attendance.length,
  '宿舍管理': store.dorm.length,
  '假期动向': store.leave.length,
  '家长联系': store.pcontact.length,
  '校外住宿': store.stay.length,
  '记过处分': store.discipline.length,
  '学业预警': store.warnhelp.length,
  '成绩记录': store.scores.length,
  '家庭困难': store.finance.length,
  '评优榜样': store.honor.length,
  '科创竞赛': store.comp.length,
  '党员发展': store.party.length,
  '班团组织': store.org.length,
  '主题班会': store.meeting.length,
  '重点学生': store.focus.length,
  '心理摸排': store.psych.length,
  '安全事件': store.safety.length,
  '毕业生就业': store.graduate.length,
  '政策智库': store.policy.length,
  '工作素材': store.material.length,
  '工作节点': store.node.length,
  '学习助手': store.learning.length,
  '操作日志': store.logs.length
}))

function buildPayload() {
  return {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    students: store.students,
    tasks: store.tasks,
    talks: store.talks,
    attendance: store.attendance,
    dorm: store.dorm,
    leave: store.leave,
    pcontact: store.pcontact,
    stay: store.stay,
    discipline: store.discipline,
    warnhelp: store.warnhelp,
    scores: store.scores,
    zongce: store.zongce,
    finance: store.finance,
    honor: store.honor,
    comp: store.comp,
    comp_awards: store.comp_awards,
    party: store.party,
    org: store.org,
    meeting: store.meeting,
    focus: store.focus,
    psych: store.psych,
    safety: store.safety,
    graduate: store.graduate,
    policy: store.policy,
    material: store.material,
    node: store.node,
    learning: store.learning,
    settings: store.settings,
    custom: store.custom,
    seatPlan: store.seatPlan
  }
}

async function exportBackup() {
  const data = buildPayload()

  // Electron 桌面端：使用原生文件对话框
  if (isElectron()) {
    const result = await exportBackupNative(data)
    if (result.canceled) return
    if (result.ok) {
      ElMessage.success(`备份已保存到：${result.path}`)
      return
    }
  }

  // 浏览器降级：创建下载链接
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `edu-workbench-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  ElMessage.success('备份已导出')
}

function exportEncrypted() {
  ElMessage.info('加密备份功能开发中')
}

function applyImportData(data) {
  const collections = ['students', 'tasks', 'talks', 'attendance', 'dorm', 'leave', 'pcontact', 'stay', 'discipline', 'warnhelp', 'scores', 'zongce', 'finance', 'honor', 'comp', 'comp_awards', 'party', 'org', 'meeting', 'focus', 'psych', 'safety', 'graduate', 'policy', 'material', 'node', 'learning']
  for (const key of collections) {
    if (Array.isArray(data[key])) store[key] = data[key]
  }
  if (data.settings) store.settings = data.settings
  if (data.custom) store.custom = data.custom
  if (data.seatPlan) store.seatPlan = data.seatPlan
}

async function handleImportFile(file) {
  try {
    const text = await file.raw.text()
    const data = JSON.parse(text)
    if (!data.students && !data.tasks) {
      ElMessage.error('无效的备份文件')
      return
    }
    await ElMessageBox.confirm('导入将覆盖当前所有数据，确定继续吗？', '导入确认', {
      type: 'warning',
      confirmButtonText: '确定导入',
      cancelButtonText: '取消'
    })
    applyImportData(data)
    ElMessage.success(`导入成功，共恢复 ${data.students?.length || 0} 名学生`)
  } catch (err) {
    if (err !== 'cancel') ElMessage.error('导入失败：' + err.message)
  }
}

/**
 * Electron 原生导入
 */
async function importFromElectron() {
  try {
    const result = await importBackupNative()
    if (result.canceled) return
    if (!result.ok) {
      ElMessage.error('导入失败')
      return
    }
    const data = result.data
    if (!data.students && !data.tasks) {
      ElMessage.error('无效的备份文件')
      return
    }
    await ElMessageBox.confirm('导入将覆盖当前所有数据，确定继续吗？', '导入确认', {
      type: 'warning',
      confirmButtonText: '确定导入',
      cancelButtonText: '取消'
    })
    applyImportData(data)
    ElMessage.success(`导入成功，共恢复 ${data.students?.length || 0} 名学生`)
  } catch (err) {
    if (err !== 'cancel') ElMessage.error('导入失败：' + err.message)
  }
}
</script>

<style scoped>
.backup-view { max-width: 1200px; margin: 0 auto; }
.page-header { margin-bottom: 24px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.backup-card { height: 100%; }
.card-title { font-weight: 600; font-size: 15px; }
.card-desc { font-size: 13px; color: var(--text-3); margin-bottom: 16px; }

.backup-stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
.backup-stat-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: var(--card-2, #fafafa); border-radius: var(--r-xs, 6px); }
.backup-stat-item__label { font-size: 13px; color: var(--text-2); }
.backup-stat-item__value { font-size: 15px; font-weight: 700; color: var(--text-1); }
</style>