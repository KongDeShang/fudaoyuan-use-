<template>
  <div class="comp-view">
    <div class="page-header">
      <h2 class="page-title">科创竞赛</h2>
      <div class="header-actions">
  <el-select v-model="filterClass" placeholder="班级" clearable size="small" style="width: 130px">
    <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
  </el-select>
        <el-radio-group v-model="viewTab" size="small">
          <el-radio-button value="competitions">赛事</el-radio-button>
          <el-radio-button value="awards">获奖</el-radio-button>
        </el-radio-group>
        <el-button type="primary" @click="viewTab === 'competitions' ? openAddComp() : openAddAward()">
          <el-icon><Plus /></el-icon> {{ viewTab === 'competitions' ? '新增赛事' : '新增获奖' }}
        </el-button>
      </div>
    </div>

    <!-- 赛事列表 -->
    <el-card v-if="viewTab === 'competitions'" shadow="hover">
      <div v-if="store.comp.length" class="comp-list">
        <div v-for="record in sortedComps" :key="record.id" class="comp-item">
          <div class="comp-item__info">
            <div class="comp-item__name">{{ record.name }}</div>
            <div class="comp-item__meta">{{ record.level }} · {{ record.organizer || '未指定' }}</div>
            <div v-if="record.date" class="comp-item__date">{{ record.date }}</div>
          </div>
          <StatusBadge :label="record.status || '进行中'" :variant="record.status === '已结束' ? 'info' : 'warning'" />
          <div class="comp-item__actions">
            <el-button link size="small" @click="openEditComp(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDeleteComp(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Medal" title="暂无赛事" description="点击上方按钮新增赛事">
        <template #action><el-button type="primary" @click="openAddComp">新增赛事</el-button></template>
      </EmptyState>
    </el-card>

    <!-- 获奖列表 -->
    <el-card v-else shadow="hover">
      <div v-if="store.comp_awards.length" class="comp-list">
        <div v-for="record in sortedAwards" :key="record.id" class="comp-item">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="comp-item__info">
            <div class="comp-item__meta">{{ record.compName }} · {{ record.award }}</div>
          </div>
          <StatusBadge :label="record.award" variant="success" />
          <div class="comp-item__actions">
            <el-button link size="small" @click="openEditAward(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDeleteAward(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Trophy" title="暂无获奖记录" description="点击上方按钮新增获奖">
        <template #action><el-button type="primary" @click="openAddAward">新增获奖</el-button></template>
      </EmptyState>
    </el-card>

    <EditorModal ref="compEditorRef" :title="editingCompId ? '编辑赛事' : '新增赛事'" :fields="compFormFields" :model-value="compFormData" @submit="onCompSubmit" />
    <EditorModal ref="awardEditorRef" :title="editingAwardId ? '编辑获奖' : '新增获奖'" :fields="awardFormFields" :model-value="awardFormData" @submit="onAwardSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
const classList = computed(() => [...new Set(store.students.map(s => s.class).filter(Boolean))].sort())
function classOf(name) { return store.studentByName(name)?.class || '' }
const viewTab = ref('competitions')

// 一个页面两个实体，用解构重命名把两套 CRUD 分开
const {
  editorRef: compEditorRef, editingId: editingCompId, formData: compFormData,
  openAdd: openAddComp, openEdit: openEditComp, onSubmit: onCompSubmit, confirmDelete: confirmDeleteComp
} = useCrud(store, {
  collection: 'comp',
  idPrefix: 'comp',
  messages: { added: '赛事已添加', updated: '赛事已更新' },
  confirmText: () => '确定删除此赛事吗？',
  defaults: { name: '', level: '校级', organizer: '', date: '', status: '进行中', notes: '' }
})

const {
  editorRef: awardEditorRef, editingId: editingAwardId, formData: awardFormData,
  openAdd: openAddAward, openEdit: openEditAward, onSubmit: onAwardSubmit, confirmDelete: confirmDeleteAward
} = useCrud(store, {
  collection: 'comp_awards',
  idPrefix: 'caw',
  messages: { added: '获奖已添加', updated: '获奖已更新' },
  confirmText: () => '确定删除此获奖记录吗？',
  defaults: { studentName: '', compName: '', award: '', date: '', notes: '' }
})

const compFormFields = [
  { key: 'name', label: '赛事名称', type: 'input', placeholder: '赛事名称' },
  { key: 'level', label: '级别', type: 'select', options: ['国家级', '省级', '市级', '校级', '院级'] },
  { key: 'organizer', label: '主办方', type: 'input', placeholder: '主办单位' },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'status', label: '状态', type: 'select', options: ['进行中', '已结束', '已取消'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const awardFormFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'compName', label: '赛事', type: 'input', placeholder: '赛事名称' },
  { key: 'award', label: '奖项', type: 'select', options: ['特等奖', '一等奖', '二等奖', '三等奖', '优秀奖'] },
  { key: 'date', label: '获奖日期', type: 'date' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const sortedComps = computed(() => {
  let list = [...store.comp]
  if (filterClass.value) list = list.filter(c => classOf(c.studentName) === filterClass.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})
const sortedAwards = computed(() => {
  let list = [...store.comp_awards]
  if (filterClass.value) list = list.filter(a => classOf(a.studentName) === filterClass.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

</script>

<style scoped>
.comp-view { max-width: 1200px; margin: 0 auto; }
.comp-list { display: flex; flex-direction: column; gap: 8px; }
.comp-item { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-sm, 8px); }
.comp-item:hover { background: var(--card-2, #fafafa); }
.comp-item__info { flex: 1; min-width: 0; }
.comp-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.comp-item__meta { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.comp-item__date { font-size: 12px; color: var(--text-3); }
.comp-item__actions { display: flex; gap: 4px; }
</style>