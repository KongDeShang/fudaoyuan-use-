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
          <p class="card-desc">从备份文件恢复数据，将覆盖当前数据。加密备份需要输入口令。</p>
          <el-button type="success" style="width: 100%" @click="importBackup">
            <el-icon><Upload /></el-icon> 选择备份文件
          </el-button>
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
import { exportBackupFlow, importBackupFlow } from '../utils/backupFlow'

const store = useAppStore()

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

// 导出/导入的完整流程（含口令、文件选择、落盘等待）统一在 utils/backupFlow.js，
// 本页只负责按钮绑定——此前这里与设置页各写一份，字段集与落盘行为都会漂移。
function exportBackup() {
  return exportBackupFlow(store)
}

function exportEncrypted() {
  return exportBackupFlow(store, { encrypted: true })
}

function importBackup() {
  return importBackupFlow(store)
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