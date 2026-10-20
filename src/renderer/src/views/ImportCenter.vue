/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="import-center-view">
    <div class="page-header">
      <div>
        <h2 class="page-title">批量导入中心</h2>
        <p class="page-sub">从一份 CSV / Excel 批量录入记录。导入前会先预演，可对列、看提示并撤销。</p>
      </div>
      <div class="header-actions">
        <el-button @click="router.push({ path: '/settings', query: { tab: 'data' } })">
          返回数据设置
        </el-button>
      </div>
    </div>

    <div class="import-center-note">
      <el-icon><InfoFilled /></el-icon>
      <span>模板、列名映射和撤销入口与各栏目页里的导入是同一套；数据只在本机处理。</span>
    </div>

    <div class="import-center-grid">
      <el-card v-for="s in sheets" :key="s.collection" shadow="hover" class="import-center-card">
        <div class="import-center-card__head">
          <div class="import-center-card__title">{{ s.label }}</div>
          <span class="import-center-card__count">{{ countOf(s.collection) }} 条</span>
        </div>
        <p>{{ descriptionOf(s.collection) }}</p>
        <div class="import-center-card__actions">
          <el-button size="small" type="primary" @click="openImport(s.collection)">
            <el-icon><Upload /></el-icon> 导入
          </el-button>
          <el-button size="small" link type="primary" @click="downloadTemplate(s)">下载模板</el-button>
        </div>
      </el-card>
    </div>

    <ImportDialog
      v-if="activeCollection"
      :key="activeCollection"
      v-model="importOpen"
      :collection="activeCollection"
    />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import ImportDialog from '../components/import/ImportDialog.vue'

defineOptions({ name: 'ImportCenter' })

const store = useAppStore()
const router = useRouter()
const importOpen = ref(false)
const activeCollection = ref('')

const descriptions = {
  students: '新生名单、学号、班级、联系方式与家庭信息。',
  talks: '谈心谈话、回访与帮扶记录。',
  attendance: '缺勤、迟到、请假等考勤记录。',
  discipline: '处分、改过报告与教育措施。',
  courses: '课程代码、学期、学分、考核方式和平时/期末占比。',
  scores: '课程成绩、考试名称、学分与满分。',
  timetable: '按班级和学期导入课表；支持网格或长表。',
  psych: '心理摸排结果、风险等级与干预记录。',
  zongce: '按学期批量录入综测总分与六维分数。',
  finance: '困难认定、助学金、补助与金额。',
  honor: '奖学金、荣誉称号与获奖级别。',
  comp: '科创赛事基础信息，不挂学生。',
  comp_awards: '学生科创获奖、作者次序与获奖等级。',
  comp_works: '论文、专利、软著等科创成果。'
}

const sheets = computed(() => Object.values(DATA_SHEETS))

function countOf(collection) {
  const list = store[collection]
  return Array.isArray(list) ? list.length : 0
}

function descriptionOf(collection) {
  return descriptions[collection] || '批量导入该栏目记录。'
}

function openImport(collection) {
  activeCollection.value = collection
  importOpen.value = true
}

function downloadTemplate(sheet) {
  if (downloadSheetTemplate(sheet)) ElMessage.success('模板已下载')
}
</script>

<style scoped>
.import-center-view { max-width: 1200px; margin: 0 auto; }
.import-center-note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 16px;
  padding: 10px 14px;
  border: 1px solid var(--accent-line);
  border-radius: 10px;
  background: var(--accent-soft);
  color: var(--text-2);
  font-size: 12.5px;
}
.import-center-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 14px;
}
.import-center-card { border-radius: 14px; }
.import-center-card :deep(.el-card__body) { padding: 16px 18px; }
.import-center-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.import-center-card__title { font-size: 15px; font-weight: 650; color: var(--text-1); }
.import-center-card__count {
  padding: 2px 8px;
  border-radius: 99px;
  background: var(--bg-sunken);
  color: var(--text-3);
  font-size: 11px;
  white-space: nowrap;
}
.import-center-card p {
  min-height: 40px;
  margin: 10px 0 14px;
  color: var(--text-3);
  font-size: 12.5px;
  line-height: 1.65;
}
.import-center-card__actions { display: flex; align-items: center; gap: 6px; }
@media (max-width: 760px) {
  .import-center-grid { grid-template-columns: 1fr; }
}
</style>
