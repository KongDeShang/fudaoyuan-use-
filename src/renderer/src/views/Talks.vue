<template>
  <div class="talks-view">
    <div class="page-header">
      <h2 class="page-title">谈心谈话</h2>
      <div class="header-actions">
        <SearchBox v-model="searchQuery" placeholder="搜索学生/主题/内容…" style="width: 200px" />
        <el-select v-model="filterWay" placeholder="方式" clearable size="small" style="width: 100px">
          <el-option v-for="w in TALK_WAYS" :key="w" :label="w" :value="w" />
        </el-select>
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          range-separator="至"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          value-format="YYYY-MM-DD"
          size="small"
          style="width: 260px"
        />
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增谈话
        </el-button>
      </div>
    </div>

    <!-- 统计 -->
    <div class="talk-stats">
      <div class="talk-stat">
        <span class="talk-stat__value">{{ totalCount }}</span>
        <span class="talk-stat__label">总记录</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value">{{ monthCount }}</span>
        <span class="talk-stat__label">本月</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value text-warn">{{ followUpCount }}</span>
        <span class="talk-stat__label">待回访</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value text-danger">{{ overdueFollowUpCount }}</span>
        <span class="talk-stat__label">回访逾期</span>
      </div>
      <div class="talk-stat">
        <span class="talk-stat__value">{{ uniqueStudentCount }}</span>
        <span class="talk-stat__label">覆盖学生</span>
      </div>
    </div>

    <!-- 列表 -->
    <el-card shadow="hover">
      <div v-if="filteredTalks.length" class="talk-list">
        <div v-for="talk in filteredTalks" :key="talk.id" class="talk-item" :class="{ 'talk-item--overdue-follow': isFollowUpOverdue(talk) }">
          <div class="talk-item__left">
            <AvatarChip :name="talk.studentName" size="default" />
          </div>
          <div class="talk-item__content">
            <div class="talk-item__header">
              <span class="talk-item__name">{{ talk.studentName }}</span>
              <StatusBadge :label="talk.way || '面谈'" variant="info" size="small" />
              <el-tag v-if="talk.followUp && !talk.followUpDone" type="warning" size="small" effect="plain">
                <el-icon><Bell /></el-icon> 待回访
              </el-tag>
              <el-tag v-if="isFollowUpOverdue(talk)" type="danger" size="small" effect="dark">
                逾期 {{ followUpOverdueDays(talk) }} 天
              </el-tag>
              <el-tag v-if="talk.followUpDone" type="success" size="small" effect="plain">已回访</el-tag>
            </div>
            <div class="talk-item__topic">{{ talk.topic || '未填写主题' }}</div>
            <div v-if="talk.content" class="talk-item__content-text">{{ truncateContent(talk.content) }}</div>
            <div v-if="talk.assessment" class="talk-item__assessment">
              <strong>研判：</strong>{{ truncateContent(talk.assessment) }}
            </div>
          </div>
          <div class="talk-item__right">
            <div class="talk-item__date">{{ talk.date }}</div>
            <div v-if="talk.followUpDate && !talk.followUpDone" class="talk-item__follow-date">
              回访：{{ talk.followUpDate }}
            </div>
            <div class="talk-item__actions">
              <el-button v-if="talk.followUp && !talk.followUpDone" link size="small" type="success" @click="markFollowUpDone(talk)">
                完成回访
              </el-button>
              <el-button link size="small" @click="openEdit(talk)">编辑</el-button>
              <el-button link size="small" type="danger" @click="confirmDelete(talk)">删除</el-button>
            </div>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="ChatDotRound" title="暂无谈话记录" description="点击上方按钮新增谈话记录">
        <template #action>
          <el-button type="primary" @click="openAdd">新增谈话</el-button>
        </template>
      </EmptyState>
    </el-card>

    <!-- 编辑弹窗 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑谈话' : '新增谈话'"
      :fields="formFields"
      :model-value="formData"
      width="600px"
      @submit="onSubmit"
    />
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { normalizeTalk } from '../utils/normalize'
import { uid, today } from '../utils/dates'
import { TALK_WAYS } from '../utils/constants/status'
import { pinyinMatch } from '../utils/pinyin'
import SearchBox from '../components/input/SearchBox.vue'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const dateRange = ref(null)
const searchQuery = ref('')
const filterWay = ref('')
const editorRef = ref(null)
const editingId = ref(null)

const formData = reactive({
  date: today(), studentName: '', way: '面谈', topic: '',
  content: '', assessment: '', measures: '', followUp: false, followUpDate: ''
})

const formFields = [
  { key: 'date', label: '日期', type: 'date' },
  { key: 'studentName', label: '学生', type: 'input', placeholder: '学生姓名', required: true },
  { key: 'way', label: '方式', type: 'select', options: TALK_WAYS },
  { key: 'topic', label: '主题', type: 'input', placeholder: '谈话主题' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '谈话内容' },
  { key: 'assessment', label: '研判', type: 'textarea', rows: 2, placeholder: '研判分析' },
  { key: 'measures', label: '措施', type: 'textarea', rows: 2, placeholder: '后续措施' },
  { key: 'followUp', label: '需回访', type: 'switch' },
  { key: 'followUpDate', label: '回访日期', type: 'date' }
]

// 统计
const totalCount = computed(() => store.talks.length)
const followUpCount = computed(() => store.talks.filter(t => t.followUp && !t.followUpDone).length)
const overdueFollowUpCount = computed(() => store.talks.filter(t => isFollowUpOverdue(t)).length)
const monthCount = computed(() => {
  const thisMonth = new Date().toISOString().slice(0, 7)
  return store.talks.filter(t => (t.date || '').startsWith(thisMonth)).length
})
const uniqueStudentCount = computed(() => new Set(store.talks.map(t => t.studentName).filter(Boolean)).size)

// 筛选
const filteredTalks = computed(() => {
  let list = [...store.talks]
  if (dateRange.value?.[0] && dateRange.value?.[1]) {
    list = list.filter(t => t.date >= dateRange.value[0] && t.date <= dateRange.value[1])
  }
  if (filterWay.value) {
    list = list.filter(t => t.way === filterWay.value)
  }
  if (searchQuery.value) {
    const q = searchQuery.value
    list = list.filter(t =>
      (t.studentName || '').includes(q) ||
      (t.topic || '').includes(q) ||
      (t.content || '').includes(q) ||
      (t.studentNo || '').includes(q) ||
      pinyinMatch(q, t.studentName || '')
    )
  }
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// 回访逾期判断
function isFollowUpOverdue(talk) {
  if (!talk.followUp || talk.followUpDone || !talk.followUpDate) return false
  return talk.followUpDate < new Date().toISOString().slice(0, 10)
}

function followUpOverdueDays(talk) {
  if (!talk.followUpDate) return 0
  return Math.floor((Date.now() - new Date(talk.followUpDate).getTime()) / 86400000)
}

function truncateContent(text) {
  if (!text) return ''
  return text.length > 80 ? text.slice(0, 80) + '…' : text
}

function markFollowUpDone(talk) {
  talk.followUpDone = true
  talk.followUpDoneDate = new Date().toISOString().slice(0, 10)
  store.markDirty('talks')
  ElMessage.success('已标记回访完成')
}

function openAdd() {
  editingId.value = null
  Object.assign(formData, {
    date: today(), studentName: '', way: '面谈', topic: '',
    content: '', assessment: '', measures: '', followUp: false, followUpDate: ''
  })
  editorRef.value?.open()
}

function openEdit(talk) {
  editingId.value = talk.id
  Object.assign(formData, {
    date: talk.date, studentName: talk.studentName, way: talk.way,
    topic: talk.topic, content: talk.content, assessment: talk.assessment,
    measures: talk.measures, followUp: talk.followUp, followUpDate: talk.followUpDate
  })
  editorRef.value?.open()
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.talks.findIndex(t => t.id === editingId.value)
    if (idx >= 0) Object.assign(store.talks[idx], data, { updatedAt: new Date().toISOString() })
    ElMessage.success('谈话记录已更新')
  } else {
    store.talks.push(normalizeTalk({ ...data, id: uid('talk') }))
    ElMessage.success('谈话记录已添加')
  }
  store.markDirty('talks')
}

async function confirmDelete(talk) {
  try {
    await ElMessageBox.confirm('确定删除此谈话记录吗？', '确认删除', { type: 'warning' })
    const idx = store.talks.findIndex(t => t.id === talk.id)
    if (idx >= 0) {
      store.talks.splice(idx, 1)
      store.markDirty('talks')
      ElMessage.success('已删除')
    }
  } catch (_) {}
}
</script>

<style scoped>
.talks-view { max-width: 1200px; margin: 0 auto; }

.page-header {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 16px; flex-wrap: wrap; gap: 12px;
}
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.talk-stats {
  display: flex; gap: 24px; margin-bottom: 16px;
  padding: 12px 20px; background: var(--card, #fff);
  border: 1px solid var(--line); border-radius: var(--r-sm, 8px);
}
.talk-stat { display: flex; flex-direction: column; align-items: center; }
.talk-stat__value { font-size: 22px; font-weight: 700; color: var(--text-1); }
.talk-stat__label { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.text-warn { color: var(--warn-ink, #8a5d0a); }
.text-danger { color: var(--danger-ink, #b33431); }

.talk-list { display: flex; flex-direction: column; gap: 12px; }
.talk-item {
  display: flex; align-items: flex-start; gap: 16px; padding: 16px;
  border-radius: var(--r-sm, 8px); background: var(--card-2, #fafafa);
  transition: border-color var(--dur-fast);
  border-left: 3px solid transparent;
}
.talk-item--overdue-follow {
  border-left-color: var(--danger, #F87171);
  background: rgba(248,113,113,0.03);
}
.talk-item__content { flex: 1; min-width: 0; }
.talk-item__header { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; flex-wrap: wrap; }
.talk-item__name { font-weight: 600; font-size: 15px; color: var(--text-1); }
.talk-item__topic { font-size: 14px; color: var(--text-2); margin-bottom: 6px; }
.talk-item__content-text { font-size: 13px; color: var(--text-3); line-height: 1.5; }
.talk-item__assessment { font-size: 12px; color: var(--text-mute); margin-top: 4px; line-height: 1.4; }
.talk-item__right { text-align: right; flex-shrink: 0; }
.talk-item__date { font-size: 13px; color: var(--text-3); margin-bottom: 4px; }
.talk-item__follow-date { font-size: 12px; color: var(--warn-ink, #8a5d0a); margin-bottom: 8px; }
.talk-item__actions { display: flex; gap: 4px; justify-content: flex-end; }
</style>