/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="meeting-view">
    <PageHeader title="主题班会" />
    <ListToolbar>
      <template #filters>
          <el-radio-group v-model="meetType" size="small" style="margin-right: 8px">
                    <el-radio-button value="全部">全部</el-radio-button>
                    <el-radio-button v-for="t in MEETING_TYPES" :key="t" :value="t">{{ t }}</el-radio-button>
                  </el-radio-group>
      </template>
      <template v-if="canEdit" #actions>
          <el-button type="primary" @click="openAdd">
                    <el-icon><Plus /></el-icon> 新增班会
                  </el-button>
      </template>
    </ListToolbar>

    <el-card shadow="never" class="meeting-flat">
      <div v-if="flatRecords.length" class="honor-tl-list">
        <el-timeline>
          <el-timeline-item v-for="record in flatRecords" :key="record.id" placement="top">
            <div class="honor-tl-card">
              <div class="honor-tl-top">
                <span class="honor-tl-title">{{ record.title }}</span>
                <StatusBadge :label="record.type || '辅导员主题班会'" :variant="(record.type || '辅导员主题班会') === '团日活动' ? 'warning' : 'success'" />
                <AttachmentCountButton owner-type="meeting" :owner-id="record.id" @open="openMeetingMaterials(record)" />
              </div>
              <div class="honor-tl-line">{{ record.date }} <span v-if="record.host">· 主持人：{{ record.host }}</span></div>
              <div v-if="record.content" class="honor-tl-notes">{{ record.content }}</div>
              <div v-if="record.attend" class="honor-tl-notes">出勤：{{ record.attend }}</div>
              <div class="meet-item__actions" style="margin-top: 8px">
                <el-button link size="small" @click="openDetail(record)">详情</el-button>
                <template v-if="canEdit">
                  <el-button link size="small" @click="openEdit(record)">编辑</el-button>
                  <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
                </template>
              </div>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
      <EmptyState v-else icon="Notebook" title="暂无班会记录" :description="canEdit ? '点击右上角按钮新增班会记录' : '当前为浏览模式，暂无公开的班会记录'">
        <template v-if="canEdit" #action><el-button type="primary" @click="openAdd">新增班会</el-button></template>
      </EmptyState>
    </el-card>
    <RecordMaterialsDrawer
      v-model="materialsOpen"
      :owner-type="materialsOwnerType"
      :owner-id="materialsOwnerId"
      :title="materialsTitle"
      :meta="materialsMeta"
    />
    <RecordDetailDrawer
      v-model="detailOpen"
      collection="meeting"
      :record-id="detailRecord?.id || ''"
      :record="detailRecord"
      title="班会详情"
      :headline="detailRecord?.title || '班会'"
      :badge="detailRecord?.type || ''"
      :fields="detailFields"
      :readonly="!canEdit"
      @edit="detailRecord && openEdit(detailRecord)"
      @delete="detailRecord && confirmDelete(detailRecord)"
    />

    <EditorModal ref="editorRef" :title="editingId ? '编辑班会' : '新增班会'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { MEETING_TYPES } from '../utils/constants/status'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import AttachmentCountButton from '../components/attachments/AttachmentCountButton.vue'
import RecordMaterialsDrawer from '../components/attachments/RecordMaterialsDrawer.vue'
import RecordDetailDrawer from '../components/record/RecordDetailDrawer.vue'
import { useMaterialsDrawer } from '../utils/attachments/useMaterialsDrawer'
import { canWriteRecords } from '../features/accessControl'

const store = useAppStore()
// 普通学生浏览身份只读：除综测本人材料外不显示任何新增/编辑/删除入口
const canEdit = computed(() => canWriteRecords({ collection: 'meeting' }))

// 记录详情（C0）
const detailOpen = ref(false)
const detailRecord = ref(null)
const detailFields = [
  { key: 'title', label: '主题' },
  { key: 'type', label: '类型' },
  { key: 'date', label: '日期' },
  { key: 'host', label: '主持人' },
  { key: 'attend', label: '出勤' },
  { key: 'content', label: '内容' }
]
function openDetail(record) {
  detailRecord.value = record
  detailOpen.value = true
}

// date 默认取当天，所以用函数形式，每次「新增」重新求值
const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'meeting',
  idPrefix: 'meet',
  subject: '班会记录',
  describe: (r) => r.title,
  defaults: () => ({ title: '', date: today(), type: MEETING_TYPES[0], class: '', host: '', content: '', attend: '', notes: '' })
})
const formFields = [
  // 主题与日期必填：班级卡片按日期分组排序，日期为空的班会没有归属的月份，
  // 主题为空则在卡片上完全认不出是哪一次。
  { key: 'title', label: '主题', type: 'input', placeholder: '班会主题', required: true },
  { key: 'date', label: '日期', type: 'date', required: true },
  { key: 'type', label: '类型', type: 'select', options: MEETING_TYPES },
  { key: 'class', label: '班级', type: 'input', placeholder: '适用班级' },
  { key: 'host', label: '主持人', type: 'input', placeholder: '主持人姓名' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '班会内容摘要' },
  { key: 'attend', label: '出勤', type: 'input', placeholder: '如：应到45人，实到43人' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// B-10：去掉班级卡片层级，直接平铺；班会按日期倒序（班级活动，无学生学号）。
const meetType = ref('全部')
const scopedRecords = computed(() => {
  let list = [...store.meeting]
  if (meetType.value !== '全部') list = list.filter(r => (r.type || '辅导员主题班会') === meetType.value)
  return list
})
const flatRecords = computed(() => [...scopedRecords.value].sort((a, b) =>
  String(b.date || '').localeCompare(String(a.date || ''))))

const {
  open: materialsOpen,
  ownerType: materialsOwnerType,
  ownerId: materialsOwnerId,
  title: materialsTitle,
  meta: materialsMeta,
  openMaterials
} = useMaterialsDrawer()

function openMeetingMaterials(record) {
  openMaterials('meeting', record, record.title, [
    `${record.date || '未填日期'} · ${record.class || '未填班级'}`,
    record.type || '辅导员主题班会'
  ].filter(Boolean))
}

</script>

<style scoped>
.meeting-view { max-width: var(--content-max-wide); margin: 0 auto; }
.meeting-list { display: flex; flex-direction: column; gap: 12px; }
.meeting-item { display: flex; align-items: flex-start; gap: 16px; padding: 16px; border-radius: var(--r-sm, 8px); background: var(--card-2, #fafafa); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.meeting-item:hover { background: var(--card, #fff); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.meeting-item__date-badge { min-width: 48px; text-align: center; background: var(--accent-soft, rgba(107,138,255,0.1)); border-radius: var(--r-sm, 8px); padding: 8px; }
.meeting-item__day { font-size: 20px; font-weight: 700; color: var(--accent); }
.meeting-item__month { font-size: 11px; color: var(--text-3); }
.meeting-item__info { flex: 1; min-width: 0; }
.meeting-item__title { font-size: 16px; font-weight: 600; color: var(--text-1); }
.meeting-item__meta { font-size: 13px; color: var(--text-2); margin-top: 4px; display: flex; gap: 12px; }
.meeting-item__content { font-size: 13px; color: var(--text-3); margin-top: 8px; line-height: 1.5; }
.meeting-item__attend { font-size: 12px; color: var(--text-mute); margin-top: 6px; }
.meeting-item__actions { display: flex; gap: 4px; flex-shrink: 0; }

/* .meet-groups / .meet-group-card 于 2026-10-07 删除：换成共享的
   ClassGrid + ClassCard（本页此前那份与另外七页逐字相同）。 */

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }

/* 时间线卡片 */
.honor-tl-list { padding-right: 4px; }
.honor-tl-card {
  border: 1px solid var(--line-2);
  border-radius: 10px;
  padding: 10px 12px;
  background: var(--card, #fff);
}
.honor-tl-top { display: flex; align-items: center; gap: 8px; }
.honor-tl-title { font-size: 14px; font-weight: 600; color: var(--text-1); }
.honor-tl-line { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.honor-tl-notes { font-size: 12px; color: var(--text-2); margin-top: 4px; }
</style>
