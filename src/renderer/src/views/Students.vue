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

    <!-- 卡片视图：主视图。点卡片看全息档案，编辑/删除收进卡片角落 -->
    <div v-else class="card-grid">
      <el-card
        v-for="student in filteredStudents"
        :key="student.id"
        class="student-card"
        shadow="hover"
        @click="openProfile(student)"
      >
        <div class="student-card__header">
          <AvatarChip
            :name="student.name"
            :gender="student.gender"
            :photo="getStudentPhoto(student)"
            size="large"
            :show-info="false"
          />
          <div class="student-card__tags">
            <el-tag v-if="getFocusLevel(student)" :type="focusTagType(student)" size="small" effect="plain">
              {{ getFocusLevel(student) }}
            </el-tag>
            <el-tag v-if="isCrisis(student)" type="danger" size="small" effect="dark">危机</el-tag>
            <StatusBadge :label="student.status" :variant="statusVariant(student.status)" />
          </div>
        </div>
        <div class="student-card__info">
          <div class="student-card__name">
            {{ student.name }}
            <span v-if="student.gender" class="student-card__gender">{{ student.gender }}</span>
          </div>
          <div class="student-card__meta">{{ student.studentNo || '（未填学号）' }}</div>
          <div class="student-card__meta">{{ [student.class, student.major].filter(Boolean).join(' · ') || '（未填班级）' }}</div>
          <div class="student-card__talk">
            最近谈话：{{ lastTalkDate(student) || '无记录' }}
          </div>
        </div>
        <!-- @click.stop：卡片本身是"看档案"，这两个按钮不该跟着一起触发 -->
        <div class="student-card__ops" @click.stop>
          <el-button link size="small" @click="openEdit(student)">编辑</el-button>
          <el-button link size="small" type="danger" @click="confirmDelete(student)">删除</el-button>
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

    <!-- 全息档案 -->
    <StudentProfileDrawer
      v-model="profileOpen"
      :student-id="profileStudentId"
      @edit="openEdit"
    />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { normalizeStudent } from '../utils/normalize'
import { uid, toDateStr } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { pinyinMatch } from '../utils/pinyin'
import { importFromFile } from '../utils/importer'
import { mergeStudents } from '../utils/studentImport'
import { getStudentPhoto } from '../utils/studentProfile'
import SearchBox from '../components/input/SearchBox.vue'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import StudentProfileDrawer from '../components/student/StudentProfileDrawer.vue'

// keep-alive 的 include 按组件名匹配。`<script setup>` 虽然能从文件名推断出
// "Students"，显式写死一份更稳 —— 改名或换目录时不会静默失效。
defineOptions({ name: 'Students' })

const store = useAppStore()

const searchQuery = ref('')
// 卡片是主视图：一眼能看到谁需要关注。表格退为次要视图，用右上角切换。
const viewMode = ref('card')
const filterClass = ref('')
const filterStatus = ref('')
const filterFocus = ref('')
const selectedIds = ref(new Set())

// 全息档案抽屉
const profileOpen = ref(false)
const profileStudentId = ref('')

function openProfile(student) {
  profileStudentId.value = student.id
  profileOpen.value = true
}

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'students',
  idPrefix: 'stu',
  touch: true,
  messages: { added: '学生已添加', updated: '学生信息已更新' },
  confirmText: (s) => `确定删除学生「${s.name}」吗？相关谈话、考勤等记录不会删除。`,
  confirmOptions: { confirmButtonText: '删除', cancelButtonText: '取消' },
  mapCreate: (draft) => normalizeStudent(draft),
  defaults: {
    studentNo: '', name: '', gender: '', birthday: '', nation: '', idCard: '',
    class: '', major: '', department: '', grade: '',
    phone: '', email: '', qq: '',
    hometown: '', homeAddr: '', hukouLocation: '', hukouType: '',
    dormBuilding: '', dormRoom: '',
    parentName: '', parentPhone: '',
    emergencyContact: '', emergencyPhone: '',
    politicalStatus: '', status: '在读', photo: '', notes: ''
  },
  // 老数据是下划线命名，读的时候两者都认
  pick: (s) => ({
    studentNo: s.studentNo || '',
    name: s.name || '',
    gender: s.gender || '',
    birthday: s.birthday || '',
    nation: s.nation || '',
    idCard: s.idCard || s.id_card || '',
    class: s.class || '',
    major: s.major || '',
    department: s.department || '',
    grade: s.grade || '',
    phone: s.phone || '',
    email: s.email || '',
    qq: s.qq || '',
    hometown: s.hometown || '',
    homeAddr: s.homeAddr || s.home_addr || '',
    hukouLocation: s.hukouLocation || s.hukou_location || s.householdLocation || '',
    hukouType: s.hukouType || s.hukou_type || s.householdType || '',
    dormBuilding: s.dormBuilding || s.dorm_building || '',
    dormRoom: s.dormRoom || s.dorm_room || '',
    parentName: s.parentName || s.parent_name || '',
    parentPhone: s.parentPhone || s.parent_phone || '',
    emergencyContact: s.emergencyContact || s.emergency_contact || '',
    emergencyPhone: s.emergencyPhone || s.emergency_phone || '',
    politicalStatus: s.politicalStatus || s.political_status || '',
    status: s.status || '在读',
    photo: s.photo || '',
    notes: s.notes || ''
  })
})

const formFields = [
  { key: 'photo', label: '学生照片', type: 'photo' },
  { key: 'studentNo', label: '学号', type: 'input', placeholder: '请输入学号', maxlength: 20, required: true },
  { key: 'name', label: '姓名', type: 'input', placeholder: '请输入姓名', maxlength: 20, required: true },
  { key: 'gender', label: '性别', type: 'select', options: ['男', '女'] },
  { key: 'birthday', label: '出生日期', type: 'input', placeholder: 'YYYY-MM-DD' },
  { key: 'nation', label: '民族', type: 'input', placeholder: '如：汉族' },
  { key: 'idCard', label: '身份证号', type: 'input', placeholder: '18 位身份证号', maxlength: 18 },
  { key: 'class', label: '班级', type: 'input', placeholder: '请输入班级' },
  { key: 'major', label: '专业', type: 'input', placeholder: '请输入专业' },
  { key: 'department', label: '院系', type: 'input', placeholder: '请输入院系' },
  { key: 'grade', label: '年级', type: 'input', placeholder: '如：2024' },
  { key: 'phone', label: '手机号', type: 'input', placeholder: '请输入手机号', maxlength: 11 },
  { key: 'email', label: '邮箱', type: 'input', placeholder: '请输入邮箱' },
  { key: 'qq', label: 'QQ', type: 'input', placeholder: '请输入QQ号' },
  { key: 'hukouLocation', label: '户口所在地', type: 'input', placeholder: '如：河北省石家庄市长安区' },
  { key: 'hukouType', label: '户口性质', type: 'select', options: ['农业户口', '非农业户口', '城镇户口', '居民户口', '其他'] },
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
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.csv,.xlsx,.xls,.json'
  input.onchange = async (e) => {
    const file = e.target.files?.[0]
    if (file) await runImport(file)
  }
  input.click()
}

/**
 * 导入学生名单。
 *
 * 解析交给 importer.js（表头同义词映射 + 引号感知的 CSV 切分 + Excel），
 * 落库交给 studentImport.js（去重、跳过无效行、保住原 id）。这里只负责
 * "报给用户"这一段。
 *
 * 以前这里是自己写的 `split('\n')` + `split(',')`，且直接拿表头原名当字段名，
 * 而 normalizeStudent 只认 studentNo / name 这类英文键 —— 于是用应用自己下发的
 * 中文表头模板导入，每一条都变成空白学生，界面却报"成功导入"。已实测复现。
 */
async function runImport(file) {
  let rows
  try {
    rows = await importFromFile(file)
  } catch (err) {
    ElMessage.error(err.message || '导入失败：文件格式错误')
    return
  }

  if (!rows.length) {
    ElMessage.error('没有读出行数据，请确认文件表头与"下载导入模板"一致')
    return
  }

  // 先试跑一次，把"会发生什么"原样报给用户，再由他决定
  const preview = mergeStudents(store.students, rows, { dryRun: true })
  if (!preview.added && !preview.updated) {
    ElMessage.error(
      `读了 ${rows.length} 行，但没有一行认得出姓名或学号。` +
      '请对照"设置 → 下载导入模板"的表头（学号、姓名、手机号…）整理后再导入。'
    )
    return
  }

  const skippedText = preview.skipped ? `，跳过 ${preview.skipped} 行（缺姓名和学号）` : ''
  try {
    await ElMessageBox.confirm(
      `新增 ${preview.added} 条，更新 ${preview.updated} 条${skippedText}。确定导入吗？`,
      '导入确认',
      { type: 'info', confirmButtonText: '导入', cancelButtonText: '取消' }
    )
  } catch (_) {
    return // 用户取消，不是错误
  }

  const stat = mergeStudents(store.students, rows)
  store.markDirty('students')
  ElMessage.success(
    `导入完成：新增 ${stat.added} 条，更新 ${stat.updated} 条` +
    (stat.skipped ? `，跳过 ${stat.skipped} 行` : '')
  )
}

function exportStudents() {
  const data = JSON.stringify(store.students, null, 2)
  const blob = new Blob([data], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `学生档案-${toDateStr()}.json`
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
  position: relative;
  transition: all var(--dur-fast);
}
.student-card:hover {
  border-color: var(--accent);
  box-shadow: var(--sh);
}

/* 编辑/删除收进卡片右下角，平时淡出，hover 才显形 —— 卡片的主交互是"看档案" */
.student-card__ops {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  margin-top: 4px;
  opacity: 0;
  transition: opacity var(--dur-fast);
}
.student-card:hover .student-card__ops,
.student-card__ops:focus-within {
  opacity: 1;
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
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 16px;
  font-weight: 600;
  color: var(--text-1);
}

.student-card__gender {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-3);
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
