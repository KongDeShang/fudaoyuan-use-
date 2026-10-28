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
          <el-button size="small" :type="onlyMissingMaterials ? 'primary' : ''" plain @click="onlyMissingMaterials = !onlyMissingMaterials">
            缺材料筛选
          </el-button>
      </template>
      <template #actions>
          <el-button type="primary" @click="openAdd">
                    <el-icon><Plus /></el-icon> 新增班会
                  </el-button>
      </template>
    </ListToolbar>

    <!-- 班级分类卡片 -->
    <ClassGrid v-if="!drillIn" class="meet-groups">
      <ClassCard
        v-for="g in groups"
        :key="g.className"
        v-activate
        v-bind="cardProps(g)"
        @click="drillIn = g.className"
      />
      <EmptyState v-if="!groups.length" icon="Notebook" title="暂无班会记录" description="点击右上角按钮新增班会记录">
        <template #action><el-button type="primary" @click="openAdd">新增班会</el-button></template>
      </EmptyState>
    </ClassGrid>

    <!-- 班内时间线 -->
    <template v-else>
      <div class="sub-back">
        <el-button link @click="drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ drillIn }} · 班会记录</span>
      </div>
      <el-card shadow="hover">
        <div v-if="detailRecords.length" class="honor-tl-list">
          <el-timeline>
            <el-timeline-item v-for="record in detailRecords" :key="record.id" placement="top">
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
                  <el-button link size="small" @click="openEdit(record)">编辑</el-button>
                  <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
                </div>
              </div>
            </el-timeline-item>
          </el-timeline>
        </div>
        <EmptyState v-else icon="Notebook" title="暂无班会记录" description="该班级暂无班会记录">
          <template #action><el-button type="primary" @click="openAdd">新增班会</el-button></template>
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
        @edit="detailRecord && openEdit(detailRecord)"
        @delete="detailRecord && confirmDelete(detailRecord)"
      />
    </template>

    <EditorModal ref="editorRef" :title="editingId ? '编辑班会' : '新增班会'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { useGroupDrill } from '../utils/useGroupDrill'
import { MEETING_TYPES } from '../utils/constants/status'
import { sortClasses, UNKNOWN_CLASS } from '../utils/classList'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import ClassCard from '../components/class/ClassCard.vue'
import ClassGrid from '../components/class/ClassGrid.vue'
import AttachmentCountButton from '../components/attachments/AttachmentCountButton.vue'
import RecordMaterialsDrawer from '../components/attachments/RecordMaterialsDrawer.vue'
import RecordDetailDrawer from '../components/record/RecordDetailDrawer.vue'
import { useMaterialsDrawer } from '../utils/attachments/useMaterialsDrawer'
import { hasMissingMaterials } from '../utils/attachments/filter'

const store = useAppStore()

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

// 分类 + 班级卡片视图
const meetType = ref('全部')
const drillIn = ref('')
const scopedRecords = computed(() => {
  let list = [...store.meeting]
  if (meetType.value !== '全部') list = list.filter(r => (r.type || '辅导员主题班会') === meetType.value)
  if (onlyMissingMaterials.value) list = list.filter(r => hasMissingMaterials(store, 'meeting', r.id))
  return list
})
const onlyMissingMaterials = ref(false)

/**
 * 分组骨架走 useGroupDrill —— 与其他分组页同一份实现。
 *
 * 本页只声明"按什么分组"：班会没有学生（它是一场开给某个班的活动），
 * 所以外键是记录自己的 `class` 字段，不是从学生档案反查班名。
 *
 * 排序换成 `sortClasses`：以前是 `localeCompare`，于是「计算机10班」排在
 * 「计算机2班」前面，而「未分班」按拼音插在十个真班中间 —— 后者不是一个班，
 * 是"记录里的班名没填"的兜底分组，它应该在最后。
 */
const { classGroups } = useGroupDrill(store, {
  collection: 'meeting',
  source: () => scopedRecords.value,
  keyOf: (r) => r.class || UNKNOWN_CLASS
})

const groups = computed(() => {
  const byName = new Map(classGroups.value.map(g => [g.className, g]))
  return sortClasses([...byName.keys()]).map(n => byName.get(n))
})

const detailRecords = computed(() => {
  const g = classGroups.value.find(x => x.className === drillIn.value)
  return [...(g?.records || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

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

/**
 * 卡片的入参。
 *
 * 与另外七个栏目有一点不同：这里大数字是**班会的次数**，不是班级人数。
 * 班名在本页是手填的（表单里是个输入框，占位是「适用班级」），不一定对得上
 * 花名册 —— 拿它去查学生档案，查不到就会在卡片上写一个「0 人」，那比不写更糟。
 * 班主任照旧能显示：班名若正好是设置里登记过的班，就把班主任挂上；不是就留空。
 */
function cardProps(g) {
  return {
    name: g.className,
    count: g.records.length,
    countLabel: '次',
    statusText: g.lastDate ? `最近 ${g.lastDate}` : '',
    statusTone: 'neutral'
  }
}
</script>

<style scoped>
.meeting-view { max-width: 1200px; margin: 0 auto; }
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
