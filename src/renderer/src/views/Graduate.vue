/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="graduate-view">
    <PageHeader title="毕业生就业" />
    <ListToolbar>
      <template #filters>
          <el-select v-if="canPickClass" v-model="filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
              <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
            </el-select>
          <el-select v-model="filterStatus" placeholder="就业状态" aria-label="就业状态" clearable size="small" style="width: 140px">
                    <!-- 原先就地抄了 5 档，而 GRADUATE_STATUS 是 6 档 —— 漏了「未就业」，
                         于是表单/导入/AI 写进去的「未就业」记录在这个筛选里选不出来。 -->
                    <el-option v-for="s in GRADUATE_STATUS" :key="s" :label="s" :value="s" />
                  </el-select>
      </template>
      <template #actions>
          <el-button type="primary" @click="openAdd">
                    <el-icon><Plus /></el-icon> 新增记录
                  </el-button>
      </template>
    </ListToolbar>

    <!-- 统计：与下面的记录列表同一份数据（都读 filteredRecords）——筛到某个班 /
         某个状态，这几个数就是**这批人**的；生效中的条件由 StatScopeTag 写在脸上 -->
    <div class="grad-stats">
      <StatScopeTag :filters="scopeFilters" @clear="clearFilters" />
      <div class="grad-stat">
        <span class="grad-stat__value">{{ totalCount }}</span>
        <span class="grad-stat__label">总人数</span>
      </div>
      <div class="grad-stat">
        <span class="grad-stat__value">{{ employmentRate }}%</span>
        <span class="grad-stat__label">就业率</span>
      </div>
      <div class="grad-stat">
        <span class="grad-stat__value">{{ signedCount }}</span>
        <span class="grad-stat__label">已签约</span>
      </div>
      <div class="grad-stat">
        <span class="grad-stat__value">{{ pendingCount }}</span>
        <span class="grad-stat__label">待就业</span>
      </div>
    </div>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="grad-list">
        <div v-for="record in filteredRecords" :key="record.id" class="grad-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="grad-item__info">
            <div class="grad-item__company">{{ record.company || '未填写' }} · {{ record.position || '' }}</div>
            <div v-if="record.salary" class="grad-item__salary">¥{{ record.salary }}/月</div>
          </div>
          <StatusBadge :label="record.status" :variant="statusVariant(record.status)" />
          <div class="grad-item__actions">
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Suitcase" title="暂无就业记录" description="点击上方按钮新增记录">
        <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import { useWorkspaceClassSync } from '../utils/workspaceContext'
import { employmentStats } from '../utils/graduateStats'
import { GRADUATE_STATUS } from '../utils/constants/status'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import StatScopeTag from '../components/data-display/StatScopeTag.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
const { canPickClass } = useWorkspaceClassSync(filterClass)
const filterStatus = ref('')

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'graduate',
  idPrefix: 'grad',
  subject: '就业记录',
  describe: (r) => [r.studentName, r.company || r.status].filter(Boolean).join(' · '),
  defaults: {
    studentName: '', status: '已签约', company: '', position: '', salary: 0, city: '', signDate: '', notes: ''
  }
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'status', label: '就业状态', type: 'select', options: GRADUATE_STATUS },
  { key: 'company', label: '单位', type: 'input', placeholder: '签约单位' },
  { key: 'position', label: '岗位', type: 'input', placeholder: '岗位名称' },
  // min 0：以前录 -8000 照收，就业统计里会冒出负薪资
  { key: 'salary', label: '月薪', type: 'number', min: 0, step: 100 },
  { key: 'city', label: '城市', type: 'input', placeholder: '工作城市' },
  { key: 'signDate', label: '签约日期', type: 'date' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 筛选：下面列表与顶部统计的唯一数据源
const filteredRecords = computed(() => {
  let list = [...store.graduate]
  if (filterStatus.value) list = list.filter(g => g.status === filterStatus.value)
if (filterClass.value) list = list.filter(g => store.classOf(g.studentName) === filterClass.value)
  return list.sort((a, b) => String(a.studentName).localeCompare(String(b.studentName)))
})

// 生效中的筛选项（给 StatScopeTag）：说明上面那几个数是按什么算的，点 ✕ 一次清空
const scopeFilters = computed(() => [
  { label: '班级', value: filterClass.value },
  { label: '就业状态', value: filterStatus.value }
])
function clearFilters() {
  filterClass.value = ''
  filterStatus.value = ''
}

// 顶部这四个数与 AI 的「落实情况」共用一处口径（utils/graduateStats.js）。
// 以前这四个 computed 各自 filter 一遍，AI 那边又照抄了同一段公式。
//
// 传进去的是**筛选后**的那份：原先传的是全量 store.graduate，于是筛到某个班、
// 列表只剩 3 个人，上面还写着全年级的总人数与就业率（审查 C6）。
// 注意 AI 问答那边传的仍是全量（utils/ai/answerBuilders 的 buildGraduate）——
// 那是"问一句全年级的落实情况"，与页面上的筛选无关，两处各有各的范围，
// 但**公式只有这一份**。
const stats = computed(() => employmentStats(filteredRecords.value))
const totalCount = computed(() => stats.value.total)
const signedCount = computed(() => stats.value.signed)
const pendingCount = computed(() => stats.value.pending)
const employmentRate = computed(() => stats.value.rate)

function statusVariant(s) {
  if (s === '已签约') return 'success'
  if (s === '升学') return 'info'
  if (s === '创业') return 'warning'
  return 'default'
}

</script>

<style scoped>
.graduate-view { max-width: 1200px; margin: 0 auto; }
.grad-stats { display: flex; gap: 24px; margin-bottom: 16px; flex-wrap: wrap; align-items: baseline; }
.grad-stat { display: flex; align-items: baseline; gap: 6px; }
.grad-stat__value { font-size: 24px; font-weight: 700; color: var(--text-1); }
.grad-stat__label { font-size: 13px; color: var(--text-3); }
.grad-list { display: flex; flex-direction: column; gap: 8px; }
.grad-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.grad-item:hover { background: var(--card-2, #fafafa); }
.grad-item__info { flex: 1; min-width: 0; }
.grad-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.grad-item__company { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.grad-item__salary { font-size: 12px; color: var(--accent); font-weight: 600; }
.grad-item__actions { display: flex; gap: 4px; }
</style>
