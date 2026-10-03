<template>
  <div class="pcontact-view">
    <div class="page-header">
      <h2 class="page-title">家长联系</h2>
      <div class="header-actions">
        <!-- 同往届毕业生页：占位文案不是可访问名 -->
        <el-input v-model="searchName" placeholder="搜索学生姓名" aria-label="搜索学生姓名" clearable size="small" style="width: 180px">
          <template #prefix><el-icon aria-hidden="true"><Search /></el-icon></template>
        </el-input>
        <el-select v-model="filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增记录
        </el-button>
      </div>
    </div>

    <!-- 班级卡片 -->
    <div v-if="classGroups.length" class="pcontact-groups">
      <div
        v-for="g in classGroups"
        :key="g.className"
        class="pcontact-card"
        @click="openClass(g.className)"
      >
        <div class="pcontact-card__head">
          <span class="pcontact-card__name">{{ g.className }}</span>
        </div>
        <div class="pcontact-card__stats">
          <span class="pcontact-card__stat">联系 {{ g.records.length }} 次</span>
          <span class="pcontact-card__stat">学生 {{ g.students.length }} 人</span>
        </div>
        <div class="pcontact-card__last">最近联系 {{ g.lastDate }}</div>
      </div>
    </div>
    <EmptyState v-else icon="Phone" title="暂无家长联系记录" description="点击上方按钮新增记录">
      <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
    </EmptyState>

    <!-- 班级抽屉：该班学生列表 -->
    <el-drawer v-model="classDrawer" :title="classDrawerName" size="420px">
      <div v-if="classStudents.length" class="pcontact-student-list">
        <div
          v-for="s in classStudents"
          :key="s.studentName"
          class="pcontact-student"
          :class="{ 'pcontact-student--hit': s.hit }"
          @click="openStudent(s.studentName)"
        >
          <AvatarChip :name="s.studentName" size="small" />
          <div class="pcontact-student__info">
            <div class="pcontact-student__meta">联系 {{ s.count }} 次 · 最近 {{ s.lastDate }}</div>
          </div>
          <el-icon class="pcontact-student__arrow"><ArrowRight /></el-icon>
        </div>
      </div>
      <EmptyState v-else icon="Phone" title="该班暂无记录" description="点击上方「新增记录」录入" />
    </el-drawer>

    <!-- 学生抽屉：联系记录时间线 -->
    <el-drawer v-model="studentDrawer" size="520px">
      <template #header>
        <div class="pcontact-student-drawer-head">
          <AvatarChip :name="studentDrawerName" size="small" />
          <div class="pcontact-student-drawer-head__info">
            <div class="pcontact-student-drawer-head__meta">共联系 {{ studentRecords.length }} 次</div>
          </div>
          <el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">
            <el-icon><Plus /></el-icon> 新增记录
          </el-button>
        </div>
      </template>
      <div v-if="studentRecords.length" class="pcontact-timeline">
        <el-timeline>
          <el-timeline-item
            v-for="r in studentRecords"
            :key="r.id"
            :timestamp="r.date"
            placement="top"
            :type="r.result === '已解决' ? 'success' : r.result === '待跟进' ? 'warning' : 'primary'"
          >
            <div class="tl-card">
              <div class="tl-card__head">
                <span class="tl-tag">{{ r.way || '电话' }}</span>
                <StatusBadge :label="r.result || '已联系'" :variant="r.result === '已解决' ? 'success' : r.result === '待跟进' ? 'warning' : 'info'" />
                <span class="tl-card__topic">{{ r.topic || '未填写话题' }}</span>
                <div class="tl-card__actions">
                  <el-button link size="small" @click="openEdit(r)">编辑</el-button>
                  <el-button link size="small" type="danger" @click="confirmDelete(r)">删除</el-button>
                </div>
              </div>
              <div v-if="r.content" class="tl-card__content">{{ r.content }}</div>
              <div v-if="r.feedback" class="tl-card__feedback">家长反馈：{{ r.feedback }}</div>
              <div v-if="r.notes" class="tl-card__notes">备注：{{ r.notes }}</div>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
      <EmptyState v-else icon="Phone" title="该生暂无联系记录" description="点击上方按钮新增记录">
        <template #action><el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">新增记录</el-button></template>
      </EmptyState>
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
const searchName = ref('')
const classList = computed(() => [...new Set(store.students.map(s => s.class).filter(Boolean))].sort())
function classOf(name) { return store.studentByName(name)?.class || '' }

// date 默认取当天，所以用函数形式，每次「新增」重新求值
const BASE_DEFAULTS = { studentName: '', date: today(), way: '电话', topic: '', content: '', feedback: '', result: '已联系', notes: '' }
const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'pcontact',
  idPrefix: 'pct',
  touch: true,
  messages: { added: '记录已添加', updated: '记录已更新' },
  confirmText: () => '确定删除此记录吗？',
  defaults: () => ({ ...BASE_DEFAULTS })
})

// 预填学生新增
function openAddFor(name) {
  editingId.value = null
  Object.assign(formData, { ...BASE_DEFAULTS, studentName: name })
  editorRef.value?.open()
}

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'way', label: '方式', type: 'select', options: ['电话', '微信', '家访', '家长会', '其他'] },
  { key: 'topic', label: '话题', type: 'input', placeholder: '沟通话题' },
  { key: 'content', label: '内容', type: 'textarea', rows: 3, placeholder: '沟通内容' },
  { key: 'feedback', label: '家长反馈', type: 'textarea', rows: 2 },
  { key: 'result', label: '结果', type: 'select', options: ['已联系', '已解决', '待跟进', '无法联系'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 按班级分组（卡片）
const classGroups = computed(() => {
  const map = new Map()
  for (const r of store.pcontact) {
    const c = classOf(r.studentName) || '未分班'
    if (!map.has(c)) map.set(c, { className: c, records: [], students: new Set() })
    const g = map.get(c)
    g.records.push(r)
    if (r.studentName) g.students.add(r.studentName)
  }
  return [...map.values()]
    .map(g => ({
      ...g,
      students: [...g.students],
      lastDate: g.records.map(r => r.date).sort().pop() || ''
    }))
    .filter(g => !filterClass.value || g.className === filterClass.value)
    .filter(g => !searchName.value.trim() || g.records.some(r => r.studentName.includes(searchName.value.trim())))
    .sort((a, b) => a.className.localeCompare(b.className))
})

// 班级抽屉
const classDrawer = ref(false)
const classDrawerName = ref('')
const classStudents = computed(() => {
  const g = classGroups.value.find(x => x.className === classDrawerName.value)
  if (!g) return []
  const q = searchName.value.trim()
  return g.students
    .map(name => {
      const recs = g.records.filter(r => r.studentName === name)
      return {
        studentName: name,
        count: recs.length,
        lastDate: recs.map(r => r.date).sort().pop() || '',
        hit: q && name.includes(q)
      }
    })
    .sort((a, b) => (b.hit ? 1 : 0) - (a.hit ? 1 : 0) || b.count - a.count)
})
function openClass(className) {
  classDrawerName.value = className
  classDrawer.value = true
}

// 学生抽屉（时间线）
const studentDrawer = ref(false)
const studentDrawerName = ref('')
const studentRecords = computed(() =>
  store.pcontact
    .filter(r => r.studentName === studentDrawerName.value)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
)
function openStudent(name) {
  studentDrawerName.value = name
  studentDrawer.value = true
}
</script>

<style scoped>
.pcontact-view { max-width: 1200px; margin: 0 auto; }
/* 班级卡片 */
.pcontact-groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 14px; }
.pcontact-card { padding: 14px 16px; background: var(--card, #fff); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-lg, 12px); cursor: pointer; transition: all .15s; }
.pcontact-card:hover { transform: translateY(-2px); box-shadow: 0 6px 18px rgba(0,0,0,.07); border-color: var(--accent, #6B8AFF); }
.pcontact-card__head { display: flex; align-items: center; justify-content: space-between; }
.pcontact-card__name { font-size: 15px; font-weight: 700; color: var(--text-1); }
.pcontact-card__stats { display: flex; gap: 12px; margin-top: 10px; }
.pcontact-card__stat { font-size: 12px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 3px 10px; border-radius: 999px; }
.pcontact-card__last { margin-top: 10px; font-size: 12px; color: var(--text-mute); }
/* 班级抽屉学生列表 */
.pcontact-student-list { display: flex; flex-direction: column; gap: 6px; }
.pcontact-student { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: var(--r-sm, 8px); cursor: pointer; border: 1px solid transparent; }
.pcontact-student:hover { background: var(--card-2, #f6f5f2); }
.pcontact-student--hit { background: rgba(107,138,255,.1); border-color: var(--accent, #6B8AFF); }
.pcontact-student__info { flex: 1; min-width: 0; }
.pcontact-student__meta { font-size: 13px; color: var(--text-2); }
.pcontact-student__arrow { color: var(--text-mute); }
/* 学生抽屉头部 */
.pcontact-student-drawer-head { display: flex; align-items: center; gap: 12px; width: 100%; padding-right: 8px; }
.pcontact-student-drawer-head__info { flex: 1; min-width: 0; }
.pcontact-student-drawer-head__meta { font-size: 14px; color: var(--text-2); }
/* 联系时间线 */
.pcontact-timeline { padding: 4px 2px; }
.tl-card { background: var(--card-2, #f8f7f5); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-sm, 10px); padding: 10px 12px; }
.tl-card__head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tl-tag { font-size: 11px; color: var(--accent-ink, #4a5fd4); background: rgba(107,138,255,.1); padding: 1px 8px; border-radius: 999px; white-space: nowrap; }
.tl-card__topic { font-size: 13px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.tl-card__actions { display: flex; gap: 2px; }
.tl-card__content { font-size: 13px; color: var(--text-2); margin-top: 6px; line-height: 1.5; }
.tl-card__feedback { font-size: 12px; color: #8a6d1a; margin-top: 5px; background: rgba(250,173,20,.08); padding: 3px 8px; border-radius: 6px; }
.tl-card__notes { font-size: 12px; color: var(--text-3); margin-top: 5px; }
</style>
