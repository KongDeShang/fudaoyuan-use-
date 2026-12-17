/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="stay-view">
    <PageHeader title="校外住宿" />
    <ListToolbar>
      <template #filters>
          <el-select v-if="canPickClass" v-model="filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
                    <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
                  </el-select>
          <el-select v-model="filterStatus" placeholder="状态" aria-label="状态" clearable size="small" style="width: 120px">
                    <!-- value 必须是 stayStatusLabel() 的返回值（下面按它筛），label 是给人看的 -->
                    <el-option v-for="o in STAY_STATUS_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
                  </el-select>
      </template>
      <template #actions>
          <el-button type="primary" @click="openAdd">
                    <el-icon><Plus /></el-icon> 新增记录
                  </el-button>
      </template>
    </ListToolbar>

    <el-card shadow="hover">
      <div v-if="filteredRecords.length" class="stay-list">
        <div v-for="record in filteredRecords" :key="record.id" class="stay-item" v-activate @click="openDetail(record)">
          <AvatarChip :name="record.studentName" :gender="store.genderOf(record.studentName)" size="small" />
          <div class="stay-item__info">
            <div class="stay-item__address">
              住址：<SensitiveText :value="record.address" field="address" label="住址" module="stay" module-label="校外住宿" />
            </div>
            <div class="stay-item__range">{{ record.startDate }} ~ {{ record.endDate || '至今' }}</div>
          </div>
          <StatusBadge :label="stayStatusLabel(record)" :variant="stayStatusVariant(record)" />
          <div class="stay-item__actions" @click.stop>
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="House" title="暂无校外住宿记录" description="点击上方按钮新增记录">
        <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
      </EmptyState>
    </el-card>

    <!-- 详情抽屉：该学生的校外住宿时间线（外出 → 返回 → 再外出） -->
    <el-drawer v-model="detailOpen" title="校外住宿记录" size="520px">
      <template v-if="detailSegments.length">
        <div class="stay-detail__head">
          <AvatarChip :name="detailName" :gender="store.genderOf(detailName)" size="large" :show-info="false" />
          <div class="stay-detail__ident">
            <div class="stay-detail__name">{{ detailName }}</div>
            <div class="stay-detail__meta">{{ [store.classOf(detailName), store.genderOf(detailName)].filter(Boolean).join(' · ') }}</div>
          </div>
        </div>
        <div class="stay-timeline">
          <div v-for="(seg, i) in detailSegments" :key="seg.id" class="stay-tl-item">
            <div class="stay-tl-item__rail">
              <span class="stay-tl-item__dot" :class="{ 'is-live': stayStatusLabel(seg) === STAY_LIVING }"></span>
              <span v-if="i < detailSegments.length - 1" class="stay-tl-item__line"></span>
            </div>
            <div class="stay-tl-item__body">
              <div class="stay-tl-item__head">
                <span class="stay-tl-item__range">{{ seg.startDate }} ~ {{ seg.endDate || '至今' }}</span>
                <StatusBadge :label="stayStatusLabel(seg)" :variant="stayStatusVariant(seg)" />
              </div>
              <div class="stay-tl-item__row">
                住址：<SensitiveText :value="seg.address" field="address" label="住址" module="stay" module-label="校外住宿" />
              </div>
              <div v-if="seg.reason" class="stay-tl-item__row">
                原因：<SensitiveText :value="seg.reason" field="reason" label="原因" module="stay" module-label="校外住宿" sensitive />
              </div>
              <div v-if="seg.emergencyContact" class="stay-tl-item__row">
                紧急联系人：<SensitiveText :value="seg.emergencyContact" field="emergencyContact" label="紧急联系人" module="stay" module-label="校外住宿" />
                <template v-if="seg.emergencyPhone">
                  <SensitiveText :value="seg.emergencyPhone" field="emergencyPhone" label="紧急联系电话" module="stay" module-label="校外住宿" />
                </template>
              </div>
              <div v-if="seg.notes" class="stay-tl-item__row">
                备注：<SensitiveText :value="seg.notes" field="notes" label="备注" module="stay" module-label="校外住宿" sensitive />
              </div>
            </div>
          </div>
        </div>
        <p v-if="detailSegments.length > 1" class="stay-detail__hint">共 {{ detailSegments.length }} 段校外住宿记录，按时间先后排列。</p>
      </template>
      <EmptyState v-else icon="House" title="暂无记录" description="该学生没有校外住宿记录" />
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import { useWorkspaceClassSync } from '../utils/workspaceContext'
import { naturalCompare } from '../utils/classList'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import SensitiveText from '../components/common/SensitiveText.vue'

const store = useAppStore()

const filterClass = ref('')
const { canPickClass } = useWorkspaceClassSync(filterClass)
const filterStatus = ref('')

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'stay',
  idPrefix: 'stay',
  touch: true,
  messages: { added: '记录已添加', updated: '记录已更新' },
  subject: '住宿记录',
  describe: (r) => [r.studentName, r.address].filter(Boolean).join(' · '),
  defaults: {
    studentName: '', address: '', emergencyContact: '', emergencyPhone: '', startDate: '', endDate: '', reason: '', notes: ''
  }
})

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'address', label: '校外住址', type: 'input', placeholder: '详细住址' },
  { key: 'startDate', label: '开始住宿日期', type: 'date' },
  { key: 'endDate', label: '返回宿舍日期（住宿中可留空）', type: 'date' },
  { key: 'emergencyContact', label: '紧急联系人', type: 'input', placeholder: '联系人姓名' },
  { key: 'emergencyPhone', label: '联系电话', type: 'input', placeholder: '联系人电话' },
  { key: 'reason', label: '原因', type: 'textarea', rows: 2 },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 状态由日期推导：有返回日期（且已到）→ 已返回；否则住宿中。
// 旧版本审批式的「已取消」记录已废弃：校外住宿是记录制，不存在申请取消，
// 这类残留记录直接过滤（视为从未发生的住宿段，不展示）。
//
// 这两个字面量**必须只有一份**：筛选栏按 stayStatusLabel() 的返回值筛
// （见下面 filteredRecords），时间线圆点也比它 —— 就地各写一份时，
// 改了一处就会变成"筛选什么结果都没有"，不报错、不提示。
// label 比 value 长（下拉开合时给人看的是「已返回宿舍」）所以两者分开写。
const STAY_LIVING = '住宿中'
const STAY_RETURNED = '已返回'
const STAY_STATUS_OPTIONS = [
  { value: STAY_LIVING, label: '住宿中' },
  { value: STAY_RETURNED, label: '已返回宿舍' }
]

function todayStr() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
function stayStatusLabel(r) {
  if (r.endDate && r.endDate <= todayStr()) return STAY_RETURNED
  return STAY_LIVING
}
function stayStatusVariant(r) {
  return stayStatusLabel(r) === STAY_LIVING ? 'warning' : 'success'
}

const filteredRecords = computed(() => {
  let list = store.stay.filter(r => r.status !== '已取消')
  if (filterStatus.value) list = list.filter(r => stayStatusLabel(r) === filterStatus.value)
  if (filterClass.value) list = list.filter(r => store.classOf(r.studentName) === filterClass.value)
  const studentNoOf = (name) => String(store.studentByName?.(name)?.studentNo || '')
  return [...list].sort((a, b) =>
    naturalCompare(studentNoOf(a.studentName), studentNoOf(b.studentName)) ||
    String(b.startDate || '').localeCompare(String(a.startDate || '')))
})

// 详情时间线：按学生聚合全部住宿段，按开始日期正序（外出 → 返回 → 再外出）
const detailOpen = ref(false)
const detailName = ref('')
const detailSegments = computed(() => {
  if (!detailName.value) return []
  return store.stay
    .filter(r => r.studentName === detailName.value && r.status !== '已取消')
    .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))
})
function openDetail(record) {
  detailName.value = record.studentName
  detailOpen.value = true
}
</script>

<style scoped>
.stay-view { max-width: var(--content-max-wide); margin: 0 auto; }
.stay-list { display: flex; flex-direction: column; gap: 8px; }
.stay-item { display: flex; align-items: center; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); cursor: pointer; transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.stay-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.stay-item__info { flex: 1; min-width: 0; }
.stay-item__address { font-size: 13px; color: var(--text-2); }
.stay-item__range { font-size: 12px; color: var(--text-mute); margin-top: 2px; }
.stay-item__actions { display: flex; gap: 4px; }

/* 详情时间线 */
.stay-detail__head { display: flex; align-items: center; gap: 12px; padding: 4px 0 16px; border-bottom: 1px solid var(--line-2); margin-bottom: 18px; }
.stay-detail__name { font-size: 17px; font-weight: 600; color: var(--text-1); }
.stay-detail__meta { font-size: 12px; color: var(--text-3); margin-top: 2px; }

.stay-timeline { display: flex; flex-direction: column; }
.stay-tl-item { display: flex; gap: 12px; }
.stay-tl-item__rail { display: flex; flex-direction: column; align-items: center; width: 14px; flex-shrink: 0; }
.stay-tl-item__dot { width: 10px; height: 10px; border-radius: 50%; background: var(--line-strong); margin-top: 6px; flex-shrink: 0; }
.stay-tl-item__dot.is-live { background: var(--warn); box-shadow: 0 0 0 3px var(--warn-soft); }
.stay-tl-item__line { flex: 1; width: 2px; background: var(--line-2); min-height: 18px; margin-top: 4px; }
.stay-tl-item__body { flex: 1; padding-bottom: 18px; min-width: 0; }
.stay-tl-item__head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.stay-tl-item__range { font-size: 14px; font-weight: 600; color: var(--text-1); }
.stay-tl-item__row { font-size: 13px; color: var(--text-2); margin-top: 4px; line-height: 1.5; }
.stay-detail__hint { font-size: 12px; color: var(--text-3); margin-top: 8px; }
</style>
