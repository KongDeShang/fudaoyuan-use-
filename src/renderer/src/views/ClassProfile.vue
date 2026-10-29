/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="class-profile-view">
    <PageHeader title="班级画像" />

    <template v-if="profiles.length">
      <div class="cp-summary">
        <div class="cp-summary__item">
          <span class="cp-summary__value">{{ profiles.length }}</span>
          <span class="cp-summary__label">个班级</span>
        </div>
        <div class="cp-summary__item">
          <span class="cp-summary__value">{{ totalStudents }}</span>
          <span class="cp-summary__label">名学生</span>
        </div>
        <div class="cp-summary__item">
          <span class="cp-summary__value is-risk">{{ totalAlertStudents }}</span>
          <span class="cp-summary__label">名学生有预警</span>
        </div>
      </div>

      <div class="cp-grid">
        <div v-for="p in profiles" :key="p.className" class="cp-card">
          <div class="cp-card__head">
            <span class="cp-card__name">{{ p.className }}</span>
            <span class="cp-card__count">{{ p.studentCount }} 人</span>
          </div>

          <div class="cp-card__metrics">
            <div class="cp-metric" :class="{ 'is-risk': p.alertStudentCount > 0 }">
              <span class="cp-metric__value">{{ p.alertStudentCount }}</span>
              <span class="cp-metric__label">学生有预警</span>
            </div>
            <div class="cp-metric">
              <span class="cp-metric__value">{{ p.criticalCount }}</span>
              <span class="cp-metric__label">严重</span>
            </div>
            <div class="cp-metric">
              <span class="cp-metric__value">{{ p.warningCount }}</span>
              <span class="cp-metric__label">警告</span>
            </div>
            <div class="cp-metric">
              <span class="cp-metric__value">{{ p.focusL1Count }}</span>
              <span class="cp-metric__label">一级关注</span>
            </div>
            <div class="cp-metric">
              <span class="cp-metric__value">{{ p.avgGpa == null ? '—' : p.avgGpa }}</span>
              <span class="cp-metric__label">平均绩点</span>
            </div>
            <div class="cp-metric">
              <span class="cp-metric__value">{{ p.totalAbsentDays }}</span>
              <span class="cp-metric__label">本月缺勤天数</span>
            </div>
          </div>
        </div>
      </div>
    </template>

    <el-card v-else shadow="never">
      <EmptyState
        icon="DataAnalysis"
        title="暂无班级数据"
        description="导入学生名单后，这里会按班级汇总预警、绩点与缺勤情况。"
        :guide="['先到「学生档案」导入或录入学生名单', '为每个学生填上所属班级', '回到这里查看班级级汇总']"
      />
    </el-card>
  </div>
</template>

<script setup>
/**
 * 班级画像（P3-3）：班级级趋势与风险看板。
 *
 * 数字全部来自 utils/classProfile.js 的 buildClassProfiles（内部走
 * alertContext 的 buildContext / rankAlerts 缓存）——与首页预警、预警面板、
 * 档案画像同源，不另算一套，避免「这边 3 人、那边 5 人」。
 */
import { computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import PageHeader from '../components/common/PageHeader.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import { buildClassProfiles } from '../utils/classProfile'

const store = useAppStore()
const profiles = computed(() => buildClassProfiles(store))
const totalStudents = computed(() => profiles.value.reduce((sum, p) => sum + p.studentCount, 0))
const totalAlertStudents = computed(() => profiles.value.reduce((sum, p) => sum + p.alertStudentCount, 0))
</script>

<style scoped>
.class-profile-view {
  max-width: var(--content-max-wide);
  margin: 0 auto;
}

.cp-summary {
  display: flex;
  gap: 28px;
  padding: 14px 18px;
  margin-bottom: 18px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
}
.cp-summary__item {
  display: flex;
  flex-direction: column;
  align-items: center;
}
.cp-summary__value {
  font-size: 22px;
  font-weight: 650;
  color: var(--text-1);
}
.cp-summary__value.is-risk { color: var(--danger-ink, #b33431); }
.cp-summary__label { font-size: 12px; color: var(--text-3); margin-top: 2px; }

.cp-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 14px;
}
.cp-card {
  padding: 14px 16px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
}
.cp-card__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12px;
}
.cp-card__name { font-size: 15px; font-weight: 650; color: var(--text-1); }
.cp-card__count { font-size: 12px; color: var(--text-3); }

.cp-card__metrics {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.cp-metric {
  display: flex;
  flex-direction: column;
}
.cp-metric__value { font-size: 16px; font-weight: 600; color: var(--text-1); }
.cp-metric.is-risk .cp-metric__value { color: var(--danger-ink, #b33431); }
.cp-metric__label { font-size: 11px; color: var(--text-3); margin-top: 1px; }
</style>
