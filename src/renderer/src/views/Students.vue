<template>
  <div class="students-view">
    <div class="page-header">
      <h2 class="page-title">学生档案</h2>
      <div class="header-actions">
        <SearchBox v-model="searchQuery" :placeholder="view === 'classes' ? '搜索班级…' : '搜索姓名/学号/班级…'" style="width: 260px" />
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 添加学生
        </el-button>
        <el-button @click="openImport">
          <el-icon><Upload /></el-icon> 导入
        </el-button>
        <el-button :type="compareMode ? 'primary' : 'default'" @click="toggleCompareMode">
          <el-icon><DataAnalysis /></el-icon> 对比
          <el-badge v-if="compareSel.length" :value="compareSel.length" class="cv-badge" />
        </el-button>
        <el-button
          v-if="compareSel.length"
          type="success"
          @click="goCompare"
        >对比所选（{{ compareSel.length }}）</el-button>
        <el-dropdown trigger="click" @command="onExport">
          <el-button>
            <el-icon><Download /></el-icon> 导出
            <el-icon class="el-icon--right"><ArrowDown /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="json">JSON（完整数据）</el-dropdown-item>
              <el-dropdown-item command="csv">CSV（Excel 表格）</el-dropdown-item>
              <el-dropdown-item command="xls">Excel（.xls 带样式）</el-dropdown-item>
              <el-dropdown-item command="html">打印模板（可存 PDF）</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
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

    <!-- 刚导入的那一份名单可以整体撤销（D2）。只在导入后出现，点掉或撤销后消失；
         更久之后仍想回退，去「操作日志」找那次导入，那一条上也挂着同一个撤销。 -->
    <div v-if="lastImport" class="import-undo">
      <span class="import-undo__text">
        刚刚导入了 {{ lastImport.total }} 条（新增 {{ lastImport.added }}、更新 {{ lastImport.updated }}）。
        如果选错了文件或表头串了列，可以整体撤销。
      </span>
      <el-button size="small" type="primary" plain @click="undoLastImport">撤销这次导入</el-button>
      <el-button size="small" link @click="lastImport = null">知道了</el-button>
    </div>

    <!-- 班级卡片视图：以班级分类总览 -->
    <div v-if="view === 'classes'" class="class-grid">
      <div v-for="g in classCards" :key="g.className" class="class-card" v-activate @click="openClass(g.className)">
        <div class="class-card__head">
          <span class="class-card__name">{{ g.className }}</span>
          <span v-if="g.focus" class="class-card__focus">重点 {{ g.focus }} 人</span>
        </div>
        <div class="class-card__stats">
          <span class="class-card__stat">学生 {{ g.students.length }} 人</span>
          <span v-if="g.male" class="class-card__stat">男 {{ g.male }}</span>
          <span v-if="g.female" class="class-card__stat">女 {{ g.female }}</span>
        </div>
      </div>
      <div v-if="!classCards.length" style="grid-column: 1/-1; padding: 40px 0">
        <EmptyState icon="User" title="暂无班级数据" />
      </div>
    </div>

    <!-- 班级视图：返回 + 筛选 + 该班学生卡片 -->
    <template v-else>
      <div class="class-view-bar">
        <el-button link @click="backToClasses">
          <el-icon><ArrowLeft /></el-icon> 全部班级
        </el-button>
        <span class="class-view-title">{{ activeClass }}</span>
      </div>

      <!-- 筛选 -->
      <div class="view-tabs">
        <div class="view-filters">
          <el-select v-model="filterStatus" placeholder="状态" aria-label="状态" clearable size="small" style="width: 120px">
            <!-- 原先只列了 4 档，而表单/导入用的是 ENROLL_STATUS 的 9 档 ——
                按学籍筛「结业/肄业/转学/开除/保留学籍」的学生，在这里选不出来。
                筛选比的是 s.status === filterStatus（见 filteredStudents），
                所以值域必须与那个常量同源。 -->
            <el-option v-for="s in ENROLL_STATUS" :key="s" :label="s" :value="s" />
          </el-select>
          <el-select v-model="filterFocus" placeholder="关注级别" aria-label="关注级别" clearable size="small" style="width: 130px">
            <el-option label="重点关注" value="any" />
            <el-option label="心理危机" value="crisis" />
            <el-option label="无关注" value="none" />
          </el-select>
          <el-select v-model="filterTag" placeholder="画像标签" aria-label="画像标签" clearable size="small" style="width: 140px">
            <el-option v-for="t in TAG_DEFS" :key="t.key" :label="t.label" :value="t.key" />
          </el-select>
        </div>
      </div>

    <!-- 卡片视图：唯一视图。点卡片看全息档案，编辑/删除收进卡片角落 -->
    <div class="card-grid">
      <el-card
        v-for="student in visibleStudents"
        :key="student.id"
        class="student-card"
        :class="{ 'student-card--picked': compareSel.includes(student.id), 'student-card--male': student.gender === '男', 'student-card--female': student.gender === '女' }"
        shadow="hover"
        @click="compareMode ? toggleComparePick(student.id) : openProfile(student)"
      >
        <div v-if="compareMode" class="student-card__pick" @click.stop>
          <el-checkbox
            :model-value="compareSel.includes(student.id)"
            @change="toggleComparePick(student.id)"
            :aria-label="`对比勾选 ${student.name}`"
          >对比</el-checkbox>
        </div>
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
              {{ focusLevelLabel(getFocusLevel(student)) }}
            </el-tag>
            <el-tag v-if="isCrisis(student)" type="danger" size="small" effect="dark">危机</el-tag>
            <StatusBadge :label="student.status" :variant="statusVariant(student.status)" />
          </div>
          <div class="student-card__tags student-card__tags--portrait">
            <template v-for="t in tagsOf(student)" :key="t.key">
              <el-tag :type="t.type" size="small" effect="light">{{ t.label }}</el-tag>
            </template>
          </div>
        </div>
        <div class="student-card__info">
          <div class="student-card__name">
            {{ student.name }}
            <span v-if="student.gender" class="student-card__gender">{{ student.gender }}</span>
          </div>
          <div class="student-card__meta">{{ student.studentNo || '（未填学号）' }}</div>
          <!-- P1-9：班级上下文由顶部班级 tab 提供，卡片里的班级·专业弱化
              为更轻的一行（信息保留，只是不再抢视线） -->
          <div class="student-card__meta student-card__meta--class">{{ [student.class, student.major].filter(Boolean).join(' · ') || '（未填班级）' }}</div>
          <div class="student-card__talk">
            <template v-if="recentDynamics(student).length">
              <div
                v-for="(d, i) in recentDynamics(student)"
                :key="i"
                class="student-card__dyn student-card__dyn--clickable"
                title="打开档案定位到这条记录"
                v-activate @click.stop="openProfileAt(student, d.section)"
              >
                <span class="student-card__dyn-date">{{ d.date }}</span>
                <span class="student-card__dyn-title">{{ d.sectionLabel }} · {{ d.title }}</span>
              </div>
            </template>
            <span v-else class="student-card__dyn-empty">暂无近期动态</span>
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
      <!-- 虚拟滚动/分页（模块 F）：卡片网格只渲染前 N 张，滚到底由哨兵触发追加。
           240 人全量渲染会让首屏和滚动一起卡；分页后每次只画 60 张，体感跟手。
           哨兵在卡片耗尽时不再增高，避免空转。 -->
      <div v-if="renderedCount < filteredStudents.length" ref="loadMoreEl" style="grid-column: 1/-1; height: 1px"></div>
    </div>
    </template>

    <!-- 编辑弹窗 -->
    <EditorModal
      ref="editorRef"
      :title="editingId ? '编辑学生' : '添加学生'"
      :fields="formFields"
      :model-value="formData"
      :width="'720px'"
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
import { ref, computed, watch, onMounted, onActivated, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { normalizeStudent, normalizeGrade, normalizeNation, optionsWith } from '../utils/normalize'
import { useCrud } from '../utils/useCrud'
import { pinyinMatch } from '../utils/pinyin'
import { studentTags, studentHasTag, TAG_DEFS } from '../utils/studentTags'
import { exportCSV, exportJSON, exportXLS, exportPrintHTML } from '../utils/exportSheets'
import { importFromFile } from '../utils/importer'
import { mergeStudents } from '../utils/studentImport'
import { logChangeTo } from '../utils/operationLog'
import { getStudentPhoto, buildStudentProfile } from '../utils/studentProfile'
import { syncStudentRename, detachStudent } from '../utils/studentDataHealth'
import { isPsychCrisis } from '../utils/psych'
import { focusLevelLabel } from '../utils/focusLevel'
import { GENDER, POLITICS, GRADES, ETHNICITIES } from '../utils/constants/dict'
import { ENROLL_STATUS, HUKOU_TYPES } from '../utils/constants/status'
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
const route = useRoute()
const router = useRouter()

const searchQuery = ref('')
const filterClass = ref('')
const filterStatus = ref('')
const filterFocus = ref('')
const filterTag = ref('')

// 刚完成的那次导入（D2）：{ logId, total, added, updated }，用于页面顶部的
// "撤销这次导入"提示条。null = 没有可撤的导入。
const lastImport = ref(null)

// 视图：classes = 班级卡片总览；class = 某班学生卡片
const view = ref('classes')
const activeClass = ref('')
const classCards = computed(() => {
  const map = new Map()
  store.students.forEach(s => {
    const c = s.class || '未分班'
    if (!map.has(c)) map.set(c, { className: c, students: [], male: 0, female: 0, focus: 0 })
    const g = map.get(c)
    g.students.push(s)
    if (s.gender === '男') g.male++
    if (s.gender === '女') g.female++
    if (getFocusLevel(s) || isCrisis(s)) g.focus++
  })
  return [...map.values()]
    .filter(g => !searchQuery.value.trim() || g.className.includes(searchQuery.value.trim()))
    .sort((a, b) => a.className.localeCompare(b.className, 'zh'))
})
// P14：画像标签（最多 4 个）
function tagsOf (student) {
  return studentTags(store, student).slice(0, 4)
}
function openClass(className) {
  activeClass.value = className
  filterClass.value = className
  view.value = 'class'
}
function backToClasses() {
  activeClass.value = ''
  filterClass.value = ''
  view.value = 'classes'
}

// 全息档案抽屉
const profileOpen = ref(false)
const profileStudentId = ref('')

// 2.5 学生对比：对比模式 + 勾选集合 + 跳转 /compare
const compareMode = ref(false)
const compareSel = ref([])
function toggleCompareMode() {
  compareMode.value = !compareMode.value
  if (!compareMode.value) compareSel.value = []
}
function toggleComparePick(id) {
  const i = compareSel.value.indexOf(id)
  if (i >= 0) compareSel.value.splice(i, 1)
  else compareSel.value.push(id)
}
function goCompare() {
  if (!compareSel.value.length) return
  router.push({ path: '/compare', query: { ids: compareSel.value.join(',') } })
}

function openProfile(student) {
  profileStudentId.value = student.id
  profileOpen.value = true
}

// 模块 M：从卡片动态行进入 —— 打开档案抽屉并定位到对应栏目页签
function openProfileAt(student, section) {
  if (section) store.profileSection = section
  openProfile(student)
}

// 其他模块（宿舍管理等）点击学生姓名 → requestProfile → 此处自动打开档案
// immediate：从其他页跳转过来时组件才挂载，挂载后立即消费已存在的请求
watch(() => store.profileRequest, (req) => {
  if (req && req.id) {
    profileStudentId.value = req.id
    profileOpen.value = true
    store.profileRequest = null
  }
}, { immediate: true })

// 路由 query 携带 profile=学生id（宿舍管理等跨模块跳转的确定性入口）：
// 无论组件是新挂载还是 keep-alive 激活，query 变化都会触发本 watch → 打开对应档案抽屉
watch(
  () => route.query.profile,
  (id) => {
    if (id && id !== profileStudentId.value) {
      profileStudentId.value = id
      profileOpen.value = true
    }
  },
  { immediate: true }
)

// 批次一 1D：AI 结论里的「看「X班」全班」跳到本页并带 ?class=X → 直接展开那个班。
// 与 profile 那条同理：新挂载与 keep-alive 激活都要能消费（本页在 keep-alive 白名单里）。
// 消费完 replace 掉 query，否则用户手动返回班级总览后再进本页，会被那条旧 query
// 又拽进同一个班 —— 界面上表现为"我明明退出来了，又自己跳进去"。
watch(
  () => route.query.class,
  (cls) => {
    if (!cls) return
    if (String(cls) !== activeClass.value) openClass(String(cls))
    router.replace({ query: { ...route.query, class: undefined } })
  },
  { immediate: true }
)

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'students',
  idPrefix: 'stu',
  touch: true,
  messages: { added: '学生已添加', updated: '学生信息已更新' },
  subject: '学生',
  describe: (s) => s.name,
  // 影响说全三件：记录留着（不连坐删除）、但会和这个学生**脱钩**、
  // 宿舍床位会被摘掉。以前只写了第一句，用户以为删完一切照旧 ——
  // 而实际发生的是"记录变无主 + 床位空出来"，两件都不是"没影响"。
  //
  // 撤销这件事也得说清是**半个**：日志里存的是学生这条记录，放得回来的只有
  // 学生本人；被 detachStudent 摘掉的关联（记录上的 studentId、宿舍成员里
  // 那个名字）不在快照里，不会自己长回来。所以这里自己把话说全，
  // 而不是让 useCrud 补那句通用的"可以在操作日志里撤销"。
  confirmText: (s) => `确定删除学生「${s.name}」吗？他的谈话、考勤、成绩等记录会保留，`
    + '但会与该学生脱钩（不再出现在他的档案里）；如果住宿舍，床位也会空出来。'
    + '在「操作日志」里可以撤销这次删除，但只能把学生本人放回来，'
    + '已经脱钩的记录不会自动重新挂上。',
  confirmOptions: { confirmButtonText: '删除', cancelButtonText: '取消' },
  mapCreate: (draft) => normalizeStudent(draft),
  // 改名级联：学生姓名变了，所有挂在他名下的记录 studentName 一起同步
  onAfterUpdate: (record, prev) => {
    if (prev.name && record.name && prev.name !== record.name) {
      const n = syncStudentRename(store, record, prev.name)
      if (n > 0) ElMessage.success(`已同步 ${n} 条关联记录中的姓名`)
    }
  },
  // 删除级联：保留关联记录、只清除指向（记录变无主，姓名仍留作线索）。
  // 宿舍成员的姓名会被摘掉（房间是"当下住着谁"，留着只会让床位算错），
  // 所以这里单独报一句，避免用户以为床位没动。
  //
  // 措辞只说实际发生的事：这里以前写"可在「设置-数据体检」中清理"，但应用里
  // 根本没有这个页面（utils/studentDataHealth.js 里的 audit/backfill 没有任何
  // 界面入口），等于把一个不存在的去处指给用户。
  onAfterDelete: (record) => {
    const { affected, rooms } = detachStudent(store, record, { cascade: false })
    const parts = []
    if (affected > 0) parts.push(`已保留 ${affected} 条关联记录，未随学生一起删除`)
    if (rooms.length) parts.push(`已从宿舍 ${rooms.join('、')} 的成员中移除`)
    if (parts.length) ElMessage({ type: 'info', message: parts.join('；') })
  },
  // 用函数形式：family 是嵌套对象，每次「新增」都要全新副本，防止上次编辑残留
  defaults: () => ({
    studentNo: '', name: '', gender: '', birthday: '', nation: '', idCard: '',
    class: '', major: '', department: '', grade: '',
    phone: '', email: '', qq: '',
    hometown: '', homeAddr: '', hukouLocation: '', hukouType: '',
    dormBuilding: '', dormRoom: '',
    emergencyContact: '', emergencyPhone: '', emergencyRelation: '',
    family: { count: '', members: [] },
    politicalStatus: '', status: '在读', photo: '', notes: ''
  }),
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
    emergencyContact: s.emergencyContact || s.emergency_contact || '',
    emergencyPhone: s.emergencyPhone || s.emergency_phone || '',
    emergencyRelation: s.emergencyRelation || s.emergency_relation || '',
    family: s.family && (s.family.members || s.family.count)
      ? { count: s.family.count ?? '', members: s.family.members || [] }
      : { count: '', members: [] },
    politicalStatus: s.politicalStatus || s.political_status || '',
    status: s.status || '在读',
    photo: s.photo || '',
    notes: s.notes || ''
  })
})

// 全局档案抽屉「编辑资料」按钮 → /students?edit=id：自动打开该学生的编辑表单，
// 保存后走 useCrud.onAfterUpdate → 改名级联同步（syncStudentRename）。
// 放在 useCrud 解构之后：openEdit 此时已就绪，immediate 首次同步触发不会踩 TDZ。
watch(
  () => route.query.edit,
  (id) => {
    if (id) {
      const st = store.students.find(s => s.id === id)
      if (st) openEdit(st)
      // 消费掉 query，避免 keep-alive 激活或重复跳转时再次触发
      router.replace({ query: { ...route.query, edit: undefined } })
    }
  },
  { immediate: true }
)

/**
 * 学号唯一性。
 *
 * 学号是跨模块认人的依据之一（studentDataHealth、成绩/考勤的按学号匹配都用它），
 * 两条同学号的记录会让 `.find()` 永远只命中排在前面那一个 ——
 * 另一个人的成绩、考勤会被算到别人头上，而且从界面上完全看不出来。
 * 编辑时排除自己（editingId），否则改别的字段会被自己挡住。
 */
function studentNoUnique(value) {
  const no = String(value ?? '').trim()
  if (!no) return true // 必填由 required 规则管，这里不重复报
  const clash = store.students.find(s => s.id !== editingId.value && String(s.studentNo ?? '').trim() === no)
  return !clash || `学号 ${no} 已被「${clash.name || '未命名学生'}」占用`
}

/**
 * 民族 / 年级的下拉选项 = 字典 ∪ 本机数据里已经出现的值。
 *
 * 为什么不能只用字典：字典一定会过期（明年就有新的年级），而**已经存在的值
 * 必须留在选项里** —— 否则打开一个用旧写法的学生，下拉显示成空、顺手一保存
 * 就把值抹了。为什么还要允许手输（allowCreate）：转专业、预科、教工子弟
 * 这类写法字典里没有，不能因为下拉而写不进去。
 *
 * `normalize` 是选中即归一：写下「汉」当场变成「汉族」（见 EditorModal.onSelect），
 * 与 normalizeStudent 走的是同一份规则（utils/normalize/dict.js）。
 */
const nationOptions = computed(() => optionsWith(ETHNICITIES, store.students.map(s => s.nation)))
const gradeOptions = computed(() => optionsWith(GRADES, store.students.map(s => s.grade)))

const formFields = computed(() => [
  { type: 'group', label: '基本信息' },
  { key: 'photo', label: '学生照片', type: 'photo' },
  { key: 'studentNo', label: '学号', type: 'input', placeholder: '请输入学号', maxlength: 20, required: true, validator: studentNoUnique },
  { key: 'name', label: '姓名', type: 'input', placeholder: '请输入姓名', maxlength: 20, required: true },
  { key: 'gender', label: '性别', type: 'select', options: GENDER },
  { key: 'birthday', label: '出生日期', type: 'input', placeholder: 'YYYY-MM-DD' },
  { key: 'nation', label: '民族', type: 'select', options: nationOptions.value, allowCreate: true, normalize: normalizeNation, placeholder: '选择或输入民族，如：汉族' },
  { key: 'idCard', label: '身份证号', type: 'input', placeholder: '18 位身份证号', maxlength: 18 },
  { key: 'politicalStatus', label: '政治面貌', type: 'select', options: POLITICS },
  { key: 'status', label: '学籍状态', type: 'select', options: ENROLL_STATUS },
  { type: 'group', label: '学籍信息' },
  { key: 'class', label: '班级', type: 'input', placeholder: '请输入班级' },
  { key: 'major', label: '专业', type: 'input', placeholder: '请输入专业' },
  { key: 'department', label: '院系', type: 'input', placeholder: '请输入院系' },
  { key: 'grade', label: '年级', type: 'select', options: gradeOptions.value, allowCreate: true, normalize: normalizeGrade, placeholder: '选择或输入年级，如：2024级' },
  { type: 'group', label: '联系方式' },
  { key: 'phone', label: '手机号', type: 'input', placeholder: '请输入手机号', maxlength: 11 },
  { key: 'email', label: '邮箱', type: 'input', placeholder: '请输入邮箱' },
  { key: 'qq', label: 'QQ', type: 'input', placeholder: '请输入QQ号' },
  { key: 'emergencyContact', label: '紧急联系人', type: 'input', placeholder: '请输入紧急联系人姓名' },
  { key: 'emergencyRelation', label: '与本人关系', type: 'input', placeholder: '如：父亲、母亲、哥哥等' },
  { key: 'emergencyPhone', label: '紧急联系电话', type: 'input', placeholder: '请输入紧急联系电话' },
  { type: 'group', label: '家庭情况' },
  { key: 'hukouLocation', label: '户口所在地', type: 'input', placeholder: '如：河北省石家庄市长安区' },
  { key: 'hukouType', label: '户口性质', type: 'select', options: HUKOU_TYPES },
  { key: 'hometown', label: '生源地', type: 'input', placeholder: '请输入生源地' },
  { key: 'homeAddr', label: '家庭住址', type: 'input', placeholder: '请输入家庭住址' },
  { key: 'family', label: '家庭成员', type: 'family' },
  { type: 'group', label: '住宿信息' },
  { key: 'dormBuilding', label: '宿舍楼', type: 'input', placeholder: '如：1号楼' },
  { key: 'dormRoom', label: '宿舍号', type: 'input', placeholder: '如：301' },
  { type: 'group', label: '备注' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
])

// ===== 计算属性 =====
const classList = computed(() => {
  const classes = new Set(store.students.map(s => s.class).filter(Boolean))
  return [...classes].sort()
})

const activeCount = computed(() => store.students.filter(s => s.status === '在读').length)
// 重点关注 / 心理危机统计：与首页 useDashboard 同一口径——按**姓名去重**（一个人
// 多条记录只算 1 人），且该学生仍在校名册中（studentByName 查得到）。
const markedNames = (list, keep) => {
  const names = new Set()
  for (const r of list) {
    if (!keep(r)) continue
    const n = r.studentName || r.student_name
    if (n && store.studentByName(n)) names.add(n)
  }
  return [...names]
}
const focusStudents = computed(() => markedNames(store.focus, f => f.level && f.level !== 'L0'))
// 心理危机走共用口径（utils/psych.js）：表单写的是 riskLevel，判 level 恒为假
const crisisStudents = computed(() => markedNames(store.psych, isPsychCrisis))

// 卡片下方展示的近期动态（与档案抽屉「近期动态」同口径：带日期的各域记录，
// 倒序取前 2 条）。用 map 按姓名缓存，避免每张卡片重复聚合。
const recentDynamicsMap = computed(() => {
  const map = new Map()
  for (const s of store.students) {
    const tl = buildStudentProfile(s, store).timeline
    if (tl.length) map.set(s.name, tl.slice(0, 2))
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
    const crisisNames = new Set(store.psych.filter(isPsychCrisis).map(p => p.studentName || p.student_name))
    list = list.filter(s => crisisNames.has(s.name))
  } else if (filterFocus.value === 'none') {
    const focusNames = new Set(store.focus.filter(f => f.level && f.level !== 'L0').map(f => f.studentName || f.student_name))
    list = list.filter(s => !focusNames.has(s.name))
  }
  if (filterTag.value) {
    list = list.filter(s => studentHasTag(store, s, filterTag.value))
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

// ===== 虚拟滚动 / 分页（模块 F）=====
// 只渲染前 CARD_PAGE_SIZE 张，底部哨兵进入视口就追加一页；筛选/班级/搜索变化时
// 回到第一页。keep-alive 下每次激活也从第一页开始（onActivated），
// 避免"上次滚到底、这次进来直接渲染 240 张"。
const CARD_PAGE_SIZE = 60
const renderedCount = ref(CARD_PAGE_SIZE)
const visibleStudents = computed(() => filteredStudents.value.slice(0, renderedCount.value))
const loadMoreEl = ref(null)
let loadMoreObserver = null

function resetPaging() {
  renderedCount.value = CARD_PAGE_SIZE
}
// 哨兵可能因"结果 ≤ 一页"而没渲染出来；结果一变又要从头数 ——
// 每次筛选变化后重连观察器，避免"哨兵出现了却没人看它"。
function ensureObserve() {
  nextTick(() => {
    if (loadMoreEl.value && loadMoreObserver) {
      loadMoreObserver.disconnect()
      loadMoreObserver.observe(loadMoreEl.value)
    }
  })
}
watch(filteredStudents, () => { resetPaging(); ensureObserve() })

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return
  loadMoreObserver = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting && renderedCount.value < filteredStudents.value.length) {
        renderedCount.value = Math.min(renderedCount.value + CARD_PAGE_SIZE, filteredStudents.value.length)
      }
    }
  }, { rootMargin: '200px 0px' })
  ensureObserve()
})
onActivated(() => { resetPaging(); ensureObserve() })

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
  return store.psych.some(p => (p.studentId === student.id || p.studentName === student.name) && isPsychCrisis(p))
}

function focusTagType(student) {
  if (isCrisis(student)) return 'danger'
  const level = getFocusLevel(student)
  if (level === 'L1') return 'danger'
  if (level === 'L2') return 'warning'
  return 'info'
}

function recentDynamics(student) {
  return recentDynamicsMap.value.get(student.name) || []
}

// ===== 操作 =====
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

  // journal:true → 这次导入的台账（新增了哪些 id、覆盖了哪些记录的原样），
  // 撤销要靠它。没它就只能"再导一份对的"—— 新增的那些还留在库里。
  const stat = mergeStudents(store.students, rows, { journal: true })
  store.markDirty('students')
  const summary = `新增 ${stat.added} 条，更新 ${stat.updated} 条` +
    (stat.skipped ? `，跳过 ${stat.skipped} 行` : '')
  ElMessage.success(`导入完成：${summary}`)

  // 记一条日志，把台账挂在上面（D2）。挂在日志上而不是只放在这个页面的内存里，
  // 是因为"导错了"往往当场看不出来 —— 用户翻完名单才发觉，那时页面早关了。
  // 台账随日志落盘，之后在「操作日志」里仍能整体回退。
  const log = logChangeTo(store, {
    collection: 'students',
    action: '导入',
    count: stat.added + stat.updated,
    source: 'import',
    detail: `学生名单导入：${summary}`,
    extra: stat.undo ? { undoImport: { collection: 'students', journal: stat.undo } } : undefined
  })
  lastImport.value = log && stat.undo
    ? { logId: log.id, total: stat.added + stat.updated, added: stat.added, updated: stat.updated }
    : null
}

/**
 * 撤销刚做的这次导入。
 *
 * 走 `store.restoreImport` 而不是在这里直接改数组：同一条日志上还挂着一个
 * 「撤销导入」入口（操作日志页），两条路必须是同一套回退逻辑，而且回退完
 * 都要在那条日志上盖"已撤销"的戳 —— 不然日志页那个按钮会一直点得动，
 * 再点一次只会得到一句"已经不在了"。
 */
function undoLastImport() {
  const cur = lastImport.value
  if (!cur) return
  const r = store.restoreImport(cur.logId)
  if (!r.ok) {
    ElMessage.warning(r.reason || '撤销失败')
    // 失败也从这条提示上撤掉：用户已经知道结果了，留着一个按不动的按钮只会让人再点
    lastImport.value = null
    return
  }
  lastImport.value = null
  ElMessage.success(
    `已撤销这次导入：删掉新增 ${r.removed} 条、还原 ${r.restored} 条`
  )
}

// P15：导出多样化（JSON / CSV / Excel / 打印 HTML）
function onExport (cmd) {
  if (cmd === 'json') {
    exportJSON('学生档案', store.students)
    ElMessage.success('JSON 已导出')
    return
  }
  const headers = ['学号', '姓名', '性别', '班级', '专业', '状态', '关注级别', '画像标签', '宿舍', '联系电话', '紧急联系人', '家庭住址']
  const rows = store.students.map(s => [
    s.studentNo || '', s.name || '', s.gender || '', s.class || '', s.major || '', s.status || '',
    getFocusLevel(s) ? focusLevelLabel(getFocusLevel(s)) : '',
    studentTags(store, s).map(t => t.label).join('、'),
    s.dorm || '', s.phone || '', s.emergencyContact || '', s.homeAddress || ''
  ])
  if (cmd === 'csv') {
    exportCSV('学生档案', headers, rows)
  } else if (cmd === 'xls') {
    exportXLS('学生档案', `学生档案（${store.students.length} 人）`, headers, rows,
      [`共 ${store.students.length} 名学生 · ${store.classList.length} 个班级`])
  } else if (cmd === 'html') {
    exportPrintHTML('学生档案打印模板', `学生档案（${store.students.length} 人）`, [
      { title: '学生名册', headers, rows }
    ])
  }
  ElMessage.success('导出成功')
}
</script>

<style scoped>
.students-view {
  max-width: 1400px;
  margin: 0 auto;
}

/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */
/* 导入后的撤销提示条（D2）：贴在统计条下面，用警示色是因为它是一条
   "还可以反悔"的限时提醒，跟普通信息不同 */
.import-undo {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 14px;
  margin: -8px 0 16px;   /* 上边距收掉，贴着统计条 */
  background: var(--warn-soft, #fff8e6);
  border: 1px solid var(--warn-line, #f0d79a);
  border-radius: var(--r-sm, 8px);
  font-size: 13px;
  color: var(--text-2);
}
.import-undo__text { flex: 1; min-width: 240px; }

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

/* 视图切换（保留筛选区） */
.view-tabs {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  margin-bottom: 16px;
  flex-wrap: wrap;
  gap: 12px;
}

.view-filters {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

/* 班级卡片视图 */
.class-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 14px;
}
.class-card {
  padding: 16px;
  background: var(--card, #fff);
  border: 1px solid var(--line, #e5e3de);
  border-radius: var(--r-lg, 12px);
  cursor: pointer;
  transition: all .15s;
}
.class-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 18px rgba(0,0,0,.07);
  border-color: var(--accent, #6B8AFF);
}
.class-card__head { display: flex; align-items: center; justify-content: space-between; }
.class-card__name { font-size: 15px; font-weight: 700; color: var(--text-1); }
.class-card__focus { font-size: 12px; color: var(--danger-ink, #b33431); background: rgba(217, 48, 48, .08); padding: 2px 8px; border-radius: 999px; }
.class-card__stats { display: flex; gap: 12px; margin-top: 10px; flex-wrap: wrap; }
.class-card__stat { font-size: 12px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 3px 10px; border-radius: 999px; }

.class-view-bar { display: flex; align-items: center; gap: 12px; margin-bottom: 4px; }
.class-view-title { font-size: 15px; font-weight: 600; color: var(--text-1); }

/* 卡片视图 */
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.cv-badge { margin-left: 4px; transform: translateY(-1px); }
.student-card--picked { border-color: var(--accent-line) !important; box-shadow: 0 0 0 1px var(--accent-line); }
.student-card__pick { position: absolute; top: 8px; right: 8px; z-index: 2; }
.student-card {
  cursor: pointer;
  position: relative;
  transition: box-shadow var(--dur-fast), border-color var(--dur-fast), transform var(--dur-fast);
  overflow: hidden;
}
/* v2.9 档案袋记忆点：左侧性别色条，扫一眼识别性别 */
.student-card::before {
  content: '';
  position: absolute;
  left: 0; top: 0; bottom: 0;
  width: 4px;
  background: var(--accent);
  opacity: 0.9;
}
.student-card--female::before { background: #E07A9E; }
.student-card--male::before { background: var(--accent); }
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
  font-size: 17px;
  font-weight: 600;
  color: var(--text-1);
  font-family: var(--font-display);
  letter-spacing: 0.02em;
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
.student-card__meta--class {
  font-size: 11px;
  color: var(--text-mute);
}

.student-card__talk {
  font-size: 12px;
  color: var(--text-mute);
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--line-2);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.student-card__dyn {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

/* 模块 M：动态行可点击，hover 给出"可点"反馈 */
.student-card__dyn--clickable {
  cursor: pointer;
  border-radius: 6px;
  padding: 2px 4px;
  margin: 0 -4px;
  transition: background 0.15s;
}
.student-card__dyn--clickable:hover {
  background: rgba(64, 158, 255, 0.1);
}

.student-card__dyn-date {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--text-3);
}

.student-card__dyn-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
}

.student-card__dyn-empty {
  color: var(--text-mute);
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
