<template>
  <div class="students-view">
    <div class="page-header">
      <h2 class="page-title">学生档案</h2>
      <div class="header-actions">
        <SearchBox v-model="searchQuery" placeholder="搜索姓名/学号/班级…" style="width: 260px" />
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 添加学生
        </el-button>
        <el-button @click="openImport">
          <el-icon><Upload /></el-icon> 导入
        </el-button>
        <el-button @click="exportStudents">
          <el-icon><Download /></el-icon> 导出
        </el-button>
      </div>
    </div>

    <!-- 统计条 -->
    <div class="stat-bar">
      <div class="stat-item">
        <span class="stat-value">{{ store.students.length }}</span>
        <span class="stat-label">全部学生</span>
      </div>
      <div class="stat-item">
        <span class="stat-value">{{ activeCount }}</span>
        <span class="stat-label">在读</span>
      </div>
      <div class="stat-item">
        <span class="stat-value text-warn">{{ focusStudents.length }}</span>
        <span class="stat-label">重点关注</span>
      </div>
      <div class="stat-item">
        <span class="stat-value text-danger">{{ crisisStudents.length }}</span>
        <span class="stat-label">心理危机</span>
      </div>
      <div class="stat-item">
        <span class="stat-value">{{ classList.length }}</span>
        <span class="stat-label">班级数</span>
      </div>
    </div>

    <!-- 视图切换 + 筛选 -->
    <div class="view-tabs">
      <el-radio-group v-model="viewMode" size="small">
        <el-radio-button value="table">表格</el-radio-button>
        <el-radio-button value="card">卡片</el-radio-button>
      </el-radio-group>
      <div class="view-filters">
        <el-select v-model="filterClass" placeholder="班级" clearable size="small" style="width: 140px">
          <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-select v-model="filterStatus" placeholder="状态" clearable size="small" style="width: 120px">
          <el-option label="在读" value="在读" />
          <el-option label="休学" value="休学" />
          <el-option label="毕业" value="毕业" />
          <el-option label="退学" value="退学" />
        </el-select>
        <el-select v-model="filterFocus" placeholder="关注级别" clearable size="small" style="width: 130px">
          <el-option label="重点关注" value="any" />
          <el-option label="心理危机" value="crisis" />
          <el-option label="无关注" value="none" />
        </el-select>
      </div>
    </div>

    <!-- 批量操作栏 -->
    <div v-if="selectedIds.size > 0" class="batch-bar">
      <span class="batch-info">已选择 {{ selectedIds.size }} 名学生</span>
      <el-button size="small" @click="batchSetFocus">设置关注</el-button>
      <el-button size="small" type="danger" @click="batchDelete">批量删除</el-button>
      <el-button size="small" link @click="selectedIds.clear()">取消选择</el-button>
    </div>

    <!-- 表格视图 -->
    <el-card v-if="viewMode === 'table'" shadow="hover">
      <el-table
        :data="filteredStudents"
        stripe
        style="width: 100%"
        max-height="600"
        @selection-change="onSelectionChange"
      >
        <el-table-column type="selection" width="40" />
        <el-table-column prop="studentNo" label="学号" width="120" sortable />
        <el-table-column prop="name" label="姓名" width="110">
          <template #default="{ row }">
            <div class="name-cell">
              <AvatarChip :name="row.name" :gender="row.gender" size="small" :show-info="false" />
              <span>{{ row.name }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="gender" label="性别" width="60" />
        <el-table-column prop="class" label="班级" width="140" sortable />
        <el-table-column prop="major" label="专业" width="130" show-overflow-tooltip />
        <el-table-column label="关注" width="120">
          <template #default="{ row }">
            <div class="tag-cell">
              <el-tag v-if="getFocusLevel(row)" :type="focusTagType(row)" size="small" effect="plain">
                {{ getFocusLevel(row) }}
              </el-tag>
              <el-tag v-if="isCrisis(row)" type="danger" size="small" effect="dark">危机</el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="最近谈话" width="110">
          <template #default="{ row }">
            <span :class="{ 'text-warn': daysSinceLastTalk(row) > 30 }">
              {{ lastTalkDate(row) || '无记录' }}
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="80">
          <template #default="{ row }">
            <StatusBadge :label="row.status" :variant="statusVariant(row.status)" />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="150" fixed="right">
          <template #default="{ row }">
            <el-button link size="small" @click="openEdit(row)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div v-if="!filteredStudents.length" style="padding: 40px 0">
        <EmptyState icon="User" title="暂无学生数据" description="点击上方按钮添加或导入学生" />
      </div>
    </el-card>

    <!-- 卡片视图 -->
    <div v-else class="card-grid">
      <el-card
        v-for="student in filteredStudents"
        :key="student.id"
        class="student-card"
        shadow="hover"
        @click="openEdit(student)"
      >
        <div class="student-card__header">
          <AvatarChip :name="student.name" :gender="student.gender" size="large" />
          <div class="student-card__tags">
            <el-tag v-if="getFocusLevel(student)" :type="focusTagType(student)" size="small" effect="plain">
              {{ getFocusLevel(student) }}
            </el-tag>
            <el-tag v-if="isCrisis(student)" type="danger" size="small" effect="dark">危机</el-tag>
            <StatusBadge :label="student.status" :variant="statusVariant(student.status)" />
          </div>
        </div>
        <div class="student-card__info">
          <div class="student-card__name">{{ student.name }}</div>
          <div class="student-card__meta">{{ student.studentNo }} · {{ student.class }}</div>
          <div v-if="student.major" class="student-card__meta">{{ student.major }}</div>
          <div class="student-card__talk">
            最近谈话：{{ lastTalkDate(student) || '无记录' }}
          </div>
        </div>
      </el-card>
      <div v-if="!filteredStudents.length" style="grid-column: 1/-1; padding: 40px 0">
        <EmptyState icon="User" title="暂无学生数据" />
      </div>
    </div>

    <!-- 编辑弹窗 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑学生' : '添加学生'"
      :fields="formFields"
      :model-value="formData"
      @submit="onSubmit"
    />
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { normalizeStudent } from '../utils/normalize'
import { uid } from '../utils/dates'
import { pinyinMatch } from '../utils/pinyin'
import SearchBox from '../components/input/SearchBox.vue'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const searchQuery = ref('')
const viewMode = ref('table')
const filterClass = ref('')
const filterStatus = ref('')
const filterFocus = ref('')
const editorRef = ref(null)
const editingId = ref(null)
const selectedIds = ref(new Set())

const formData = reactive({
  studentNo: '', name: '', gender: '', birthday: '', nation: '',
  class: '', major: '', department: '', grade: '',
  phone: '', email: '', qq: '',
  hometown: '', homeAddr: '',
  dormBuilding: '', dormRoom: '',
  parentName: '', parentPhone: '',
  emergencyContact: '', emergencyPhone: '',
  politicalStatus: '', status: '在读', notes: ''
})

const formFields = [
  { key: 'studentNo', label: '学号', type: 'input', placeholder: '请输入学号', maxlength: 20, required: true },
  { key: 'name', label: '姓名', type: 'input', placeholder: '请输入姓名', maxlength: 20, required: true },
  { key: 'gender', label: '性别', type: 'select', options: ['男', '女'] },
  { key: 'birthday', label: '出生日期', type: 'input', placeholder: 'YYYY-MM-DD' },
  { key: 'nation', label: '民族', type: 'input', placeholder: '如：汉族' },
  { key: 'class', label: '班级', type: 'input', placeholder: '请输入班级' },
  { key: 'major', label: '专业', type: 'input', placeholder: '请输入专业' },
  { key: 'department', label: '院系', type: 'input', placeholder: '请输入院系' },
  { key: 'grade', label: '年级', type: 'input', placeholder: '如：2024' },
  { key: 'phone', label: '手机号', type: 'input', placeholder: '请输入手机号', maxlength: 11 },
  { key: 'email', label: '邮箱', type: 'input', placeholder: '请输入邮箱' },
  { key: 'qq', label: 'QQ', type: 'input', placeholder: '请输入QQ号' },
  { key: 'hometown', label: '生源地', type: 'input', placeholder: '请输入生源地' },
  { key: 'homeAddr', label: '家庭住址', type: 'input', placeholder: '请输入家庭住址' },
  { key: 'dormBuilding', label: '宿舍楼', type: 'input', placeholder: '如：1号楼' },
  { key: 'dormRoom', label: '宿舍号', type: 'input', placeholder: '如：301' },
  { key: 'parentName', label: '家长姓名', type: 'input', placeholder: '请输入家长姓名' },
  { key: 'parentPhone', label: '家长电话', type: 'input', placeholder: '请输入家长电话' },
  { key: 'emergencyContact', label: '紧急联系人', type: 'input', placeholder: '请输入紧急联系人' },
  { key: 'emergencyPhone', label: '紧急联系电话', type: 'input', placeholder: '请输入紧急联系电话' },
  { key: 'politicalStatus', label: '政治面貌', type: 'select', options: ['群众', '共青团员', '中共预备党员', '中共党员', '民主党派'] },
  { key: 'status', label: '学籍状态', type: 'select', options: ['在读', '休学', '毕业', '退学', '结业', '肄业', '转学', '开除', '保留学籍'] },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// ===== 计算属性 =====
const classList = computed(() => {
  const classes = new Set(store.students.map(s => s.class).filter(Boolean))
  return [...classes].sort()
})

const activeCount = computed(() => store.students.filter(s => s.status === '在读').length)
const focusStudents = computed(() => store.focus.filter(f => f.level && f.level !== 'L0'))
const crisisStudents = computed(() => store.psych.filter(p => p.level === '危机' && !p.relieved))

// 谈话日期索引
const talkDateMap = computed(() => {
  const map = new Map()
  for (const t of store.talks) {
    const name = t.studentName
    if (name && (!map.has(name) || t.date > map.get(name))) {
      map.set(name, t.date)
    }
  }
  return map
})

const filteredStudents = computed(() => {
  let list = store.students
  if (filterClass.value) list = list.filter(s => s.class === filterClass.value)
  if (filterStatus.value) list = list.filter(s => s.status === filterStatus.value)
  if (filterFocus.value === 'any') {
    const focusNames = new Set(store.focus.filter(f => f.level && f.level !== 'L0').map(f => f.studentName || f.student_name))
    list = list.filter(s => focusNames.has(s.name))
  } else if (filterFocus.value === 'crisis') {
    const crisisNames = new Set(store.psych.filter(p => p.level === '危机' && !p.relieved).map(p => p.studentName || p.student_name))
    list = list.filter(s => crisisNames.has(s.name))
  } else if (filterFocus.value === 'none') {
    const focusNames = new Set(store.focus.filter(f => f.level && f.level !== 'L0').map(f => f.studentName || f.student_name))
    list = list.filter(s => !focusNames.has(s.name))
  }
  if (searchQuery.value) {
    const q = searchQuery.value
    list = list.filter(s =>
      (s.name || '').includes(q) ||
      (s.studentNo || '').includes(q) ||
      (s.class || '').includes(q) ||
      (s.major || '').includes(q) ||
      pinyinMatch(q, s.name || '')
    )
  }
  return list
})

// ===== 辅助函数 =====
function statusVariant(status) {
  if (status === '在读') return 'success'
  if (status === '休学') return 'warning'
  if (status === '毕业') return 'info'
  if (status === '退学') return 'danger'
  return 'default'
}

function getFocusLevel(student) {
  const f = store.focus.find(f => f.studentId === student.id || f.studentName === student.name)
  return f?.level || ''
}

function isCrisis(student) {
  return store.psych.some(p => (p.studentId === student.id || p.studentName === student.name) && p.level === '危机' && !p.relieved)
}

function focusTagType(student) {
  if (isCrisis(student)) return 'danger'
  const level = getFocusLevel(student)
  if (level === 'L1') return 'danger'
  if (level === 'L2') return 'warning'
  return 'info'
}

function lastTalkDate(student) {
  return talkDateMap.value.get(student.name) || ''
}

function daysSinceLastTalk(student) {
  const date = lastTalkDate(student)
  if (!date) return 999
  return Math.floor((Date.now() - new Date(date).getTime()) / 86400000)
}

// ===== 操作 =====
function onSelectionChange(rows) {
  selectedIds.value = new Set(rows.map(r => r.id))
}

function openAdd() {
  editingId.value = null
  Object.assign(formData, {
    studentNo: '', name: '', gender: '', birthday: '', nation: '',
    class: '', major: '', department: '', grade: '',
    phone: '', email: '', qq: '',
    hometown: '', homeAddr: '',
    dormBuilding: '', dormRoom: '',
    parentName: '', parentPhone: '',
    emergencyContact: '', emergencyPhone: '',
    politicalStatus: '', status: '在读', notes: ''
  })
  editorRef.value?.open()
}

function openEdit(student) {
  editingId.value = student.id
  Object.assign(formData, {
    studentNo: student.studentNo || '',
    name: student.name || '',
    gender: student.gender || '',
    birthday: student.birthday || '',
    nation: student.nation || '',
    class: student.class || '',
    major: student.major || '',
    department: student.department || '',
    grade: student.grade || '',
    phone: student.phone || '',
    email: student.email || '',
    qq: student.qq || '',
    hometown: student.hometown || '',
    homeAddr: student.homeAddr || student.home_addr || '',
    dormBuilding: student.dormBuilding || student.dorm_building || '',
    dormRoom: student.dormRoom || student.dorm_room || '',
    parentName: student.parentName || student.parent_name || '',
    parentPhone: student.parentPhone || student.parent_phone || '',
    emergencyContact: student.emergencyContact || student.emergency_contact || '',
    emergencyPhone: student.emergencyPhone || student.emergency_phone || '',
    politicalStatus: student.politicalStatus || student.political_status || '',
    status: student.status || '在读',
    notes: student.notes || ''
  })
  editorRef.value?.open()
}

function onSubmit(data) {
  if (editingId.value) {
    const idx = store.students.findIndex(s => s.id === editingId.value)
    if (idx >= 0) {
      Object.assign(store.students[idx], data, { updatedAt: new Date().toISOString() })
    }
    ElMessage.success('学生信息已更新')
  } else {
    const student = normalizeStudent({ ...data, id: uid('stu') })
    store.students.push(student)
    ElMessage.success('学生已添加')
  }
  store.markDirty('students')
}

async function confirmDelete(student) {
  try {
    await ElMessageBox.confirm(`确定删除学生「${student.name}」吗？相关谈话、考勤等记录不会删除。`, '确认删除', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
    const idx = store.students.findIndex(s => s.id === student.id)
    if (idx >= 0) {
      store.students.splice(idx, 1)
      store.markDirty('students')
      ElMessage.success('已删除')
    }
  } catch (_) {}
}

async function batchDelete() {
  try {
    await ElMessageBox.confirm(`确定删除选中的 ${selectedIds.value.size} 名学生吗？`, '批量删除', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
    store.students = store.students.filter(s => !selectedIds.value.has(s.id))
    selectedIds.value.clear()
    store.markDirty('students')
    ElMessage.success('批量删除完成')
  } catch (_) {}
}

async function batchSetFocus() {
  try {
    const { value } = await ElMessageBox.prompt('设置关注级别（L1/L2/L3）', '批量设置关注', {
      inputPattern: /^L[123]$/,
      inputErrorMessage: '请输入 L1、L2 或 L3',
      confirmButtonText: '确定',
      cancelButtonText: '取消'
    })
    for (const id of selectedIds.value) {
      const student = store.students.find(s => s.id === id)
      if (!student) continue
      const existing = store.focus.find(f => f.studentId === id)
      if (existing) {
        existing.level = value
      } else {
        store.focus.push({
          id: uid('focus'),
          studentId: id,
          studentName: student.name,
          studentNumber: student.studentNo,
          level: value,
          category: '',
          tags: [],
          reason: '',
          measure: '',
          createdAt: new Date().toISOString()
        })
      }
    }
    store.markDirty('focus')
    ElMessage.success(`已设置 ${selectedIds.value.size} 名学生的关注级别为 ${value}`)
  } catch (_) {}
}

function openImport() {
  // 创建隐藏的文件输入
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,.csv'
  input.onchange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      let data
      if (file.name.endsWith('.json')) {
        data = JSON.parse(text)
        if (!Array.isArray(data)) data = data.students || data.data || []
      } else {
        // CSV 简单解析
        const lines = text.split('\n').filter(l => l.trim())
        if (lines.length < 2) { ElMessage.error('CSV 文件为空'); return }
        const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''))
        data = lines.slice(1).map(line => {
          const values = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''))
          const obj = {}
          headers.forEach((h, i) => { obj[h] = values[i] || '' })
          return obj
        })
      }
      if (!data.length) { ElMessage.error('未找到有效数据'); return }
      await ElMessageBox.confirm(`即将导入 ${data.length} 条学生记录，确定继续吗？`, '导入确认', { type: 'info' })
      let imported = 0
      for (const raw of data) {
        const student = normalizeStudent(raw)
        const existing = store.students.findIndex(s => s.studentNo === student.studentNo && s.studentNo)
        if (existing >= 0) {
          Object.assign(store.students[existing], student, { updatedAt: new Date().toISOString() })
        } else {
          store.students.push(student)
        }
        imported++
      }
      store.markDirty('students')
      ElMessage.success(`成功导入 ${imported} 条学生记录`)
    } catch (err) {
      ElMessage.error('导入失败：' + (err.message || '文件格式错误'))
    }
  }
  input.click()
}

function exportStudents() {
  const data = JSON.stringify(store.students, null, 2)
  const blob = new Blob([data], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `学生档案-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  ElMessage.success('导出成功')
}
</script>

<style scoped>
.students-view {
  max-width: 1400px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  flex-wrap: wrap;
  gap: 12px;
}

.page-title {
  font-size: 20px;
  font-weight: 700;
  color: var(--text-1);
  margin: 0;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

/* 统计条 */
.stat-bar {
  display: flex;
  gap: 24px;
  padding: 12px 20px;
  background: var(--card, #fff);
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 8px);
  margin-bottom: 16px;
}

.stat-item {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.stat-value {
  font-size: 22px;
  font-weight: 700;
  color: var(--text-1);
}

.stat-label {
  font-size: 12px;
  color: var(--text-3);
  margin-top: 2px;
}

.text-warn { color: var(--warn-ink, #8a5d0a); }
.text-danger { color: var(--danger-ink, #b33431); }

/* 视图切换 */
.view-tabs {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  flex-wrap: wrap;
  gap: 12px;
}

.view-filters {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

/* 批量操作 */
.batch-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  background: var(--accent-soft, rgba(107,138,255,0.08));
  border: 1px solid var(--accent-line, rgba(107,138,255,0.2));
  border-radius: var(--r-sm, 8px);
  margin-bottom: 16px;
}

.batch-info {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-1);
}

/* 表格 */
.name-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tag-cell {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

/* 卡片视图 */
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.student-card {
  cursor: pointer;
  transition: all var(--dur-fast);
}
.student-card:hover {
  border-color: var(--accent);
  box-shadow: var(--sh);
}

.student-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 12px;
}

.student-card__tags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.student-card__name {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-1);
}

.student-card__meta {
  font-size: 13px;
  color: var(--text-3);
  margin-top: 2px;
}

.student-card__talk {
  font-size: 12px;
  color: var(--text-mute);
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--line-2);
}

@media (max-width: 768px) {
  .stat-bar {
    flex-wrap: wrap;
    gap: 16px;
  }

  .view-tabs {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
