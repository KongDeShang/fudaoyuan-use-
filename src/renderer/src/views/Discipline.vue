<template>
  <div class="discipline-view">
    <div class="page-header">
      <h2 class="page-title">记过处分</h2>
      <div class="header-actions">
        <el-select v-model="ui.filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增处分
        </el-button>
      </div>
    </div>

    <!-- 班级卡片：卡片与栅格都是共享组件（components/class/），
         本页只声明"这个栏目多给哪几个数"（处分条数 + 最近一次） -->
    <ClassGrid v-if="classGroups.length">
      <ClassCard
        v-for="g in classCards"
        :key="g.className"
        v-activate
        :name="g.className"
        :count="g.total"
        :male="g.male"
        :female="g.female"
        :focus="g.focus"
        :extra-chips="[{ text: `处分 ${g.records.length} 条` }]"
        :clue="g.lastDate ? `最近处分 ${g.lastDate}` : ''"
        :head-teacher="g.headTeacher"
        @click="openClass(g.className)"
      />
    </ClassGrid>
    <EmptyState v-else icon="Warning" title="暂无处分记录" description="点击上方按钮新增处分记录">
      <template #action><el-button type="primary" @click="openAdd">新增处分</el-button></template>
    </EmptyState>

    <!-- 班级抽屉：学生列表 -->
    <el-drawer v-model="classDrawer" :title="classDrawerName" size="420px">
      <div class="drawer-toolbar">
        <el-button type="primary" size="small" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增处分
        </el-button>
      </div>
      <div v-if="classStudents.length" class="disc-student-list">
        <div
          v-for="s in classStudents"
          :key="s.studentName"
          class="disc-student"
          v-activate @click="openStudent(s.studentName)"
        >
          <AvatarChip :name="s.studentName" :gender="store.genderOf(s.studentName)" size="small" />
          <div class="disc-student__info">
            <div class="disc-student__meta">处分 {{ s.count }} 次 · 最近 {{ s.lastType }} {{ s.lastDate }}</div>
          </div>
          <el-icon class="disc-student__arrow"><ArrowRight /></el-icon>
        </div>
      </div>
      <EmptyState v-else icon="Warning" title="该班暂无处分" description="点击「新增处分」录入" />
    </el-drawer>

    <!-- 学生抽屉：处分时间线 -->
    <el-drawer v-model="studentDrawer" size="520px">
      <template #header>
        <div class="disc-drawer-head">
          <AvatarChip :name="studentDrawerName" :gender="store.genderOf(studentDrawerName)" size="small" />
          <div class="disc-drawer-head__info">
            <div class="disc-drawer-head__meta">共处分 {{ studentRecords.length }} 次</div>
          </div>
          <el-button type="primary" size="small" @click="openAddFor(studentDrawerName)">
            <el-icon><Plus /></el-icon> 新增处分
          </el-button>
        </div>
      </template>
      <div v-if="studentRecords.length" class="disc-timeline">
        <el-timeline>
          <el-timeline-item
            v-for="r in studentRecords"
            :key="r.id"
            :timestamp="r.date"
            placement="top"
          >
            <div class="tl-card">
              <div class="tl-card__head">
                <span class="tl-card__type">{{ r.type }}</span>
                <StatusBadge :label="r.status || '生效中'" :variant="statusVariant(r.status)" />
                <StatusBadge v-if="r.reportStatus && r.reportStatus !== '不要求'" :label="'改过报告：' + r.reportStatus" :variant="reportVariant(r.reportStatus)" />
              </div>
              <div v-if="r.reason" class="tl-card__reason">原因：{{ r.reason }}</div>
              <div v-if="r.description" class="tl-card__desc">{{ r.description }}</div>
              <div v-if="r.measures" class="tl-card__row">处理措施：{{ r.measures }}</div>
              <div v-if="r.notes" class="tl-card__row">备注：{{ r.notes }}</div>
              <div class="tl-card__actions">
                <el-button link size="small" @click="openEdit(r)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDelete(r)">删除</el-button>
              </div>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
      <EmptyState v-else icon="Warning" title="该生暂无处分" description="点击「新增处分」录入" />
    </el-drawer>

    <EditorModal ref="editorRef" :title="editingId ? '编辑处分' : '新增处分'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import { useViewState } from '../utils/useViewState'
import { useGroupDrill } from '../utils/useGroupDrill'
import { DISCIPLINE_TYPES, DISCIPLINE_REFLECTION, DISCIPLINE_STATUS } from '../utils/constants/status'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import ClassCard from '../components/class/ClassCard.vue'
import ClassGrid from '../components/class/ClassGrid.vue'
import { classStats, classInfoOf, EMPTY_STATS } from '../utils/classList'

const store = useAppStore()

// 筛选状态走共享存储（模块 E）：切页回来筛选不丢。一律用 ui.xxx（reactive 属性）。
const ui = useViewState('discipline', { filterClass: '' })

const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'type', label: '处分类型', type: 'select', options: DISCIPLINE_TYPES },
  { key: 'date', label: '处分日期', type: 'date' },
  { key: 'reason', label: '原因', type: 'input', placeholder: '违纪原因' },
  { key: 'description', label: '详细描述', type: 'textarea', rows: 3 },
  { key: 'measures', label: '处理措施', type: 'textarea', rows: 2 },
  { key: 'reportStatus', label: '改过报告', type: 'select', options: DISCIPLINE_REFLECTION },
  { key: 'status', label: '状态', type: 'select', options: DISCIPLINE_STATUS },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const { editorRef, editingId, formData, openAdd, openEdit, openAddFor, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'discipline',
  idPrefix: 'disc',
  touch: true,
  messages: { added: '处分已添加', updated: '处分已更新' },
  subject: '处分记录',
  describe: (r) => [r.studentName, r.type].filter(Boolean).join(' · '),
  defaults: {
    studentName: '', type: '警告', date: '', reason: '', description: '', measures: '', reportStatus: '不要求', status: '生效中', notes: ''
  }
})

function statusVariant(s) {
  if (s === '已撤销') return 'success'
  if (s === '已到期') return 'info'
  return 'danger'
}
function reportVariant(s) {
  if (s === '已按时上交') return 'success'
  if (s === '逾期未交') return 'danger'
  if (s === '待上交') return 'warning'
  return 'info'
}

// 班级卡片 → 班级抽屉 → 学生抽屉：骨架在 useGroupDrill 里，
// 这里只声明这个栏目自己的部分（按班级筛选、学生行上的「最近一次处分类型」）
const {
  classGroups, classDrawer, classDrawerName, classStudents, openClass,
  studentDrawer, studentDrawerName, studentRecords, openStudent
} = useGroupDrill(store, {
  collection: 'discipline',
  filterGroups: (g) => !ui.filterClass || g.className === ui.filterClass,
  studentExtra: (desc) => ({ lastType: desc[0].type })
})

// 卡片上的班级级数字（人数 / 男女 / 重点关注）来自学生表，**不是**来自处分记录 ——
// 原来卡片上那个「学生 N 人」数是"有处分记录的学生数"，与"班上共多少人"
// 是两个意思，摆在人数位置上会让人以为这个班只有 5 个人。
const classStatsMap = computed(() => classStats(store))
const classCards = computed(() => classGroups.value.map(g => ({
  ...(classStatsMap.value.get(g.className) || EMPTY_STATS),
  ...g,
  headTeacher: classInfoOf(store, g.className).headTeacher || ''
})))
</script>

<style scoped>
.discipline-view { max-width: 1200px; margin: 0 auto; }
/* .disc-class-grid / .disc-class-card 于 2026-10-06 删除：换成共享的
   ClassGrid + ClassCard（本页此前那份与其他三页逐字相同，只是圆角与列宽
   各写各的）。本栏目真正独有的部分只有"处分条数 + 最近一次"两个数，
   现在传进 ClassCard 的 extra-chips / clue。 */

.drawer-toolbar { margin-bottom: 12px; }
.disc-student-list { display: flex; flex-direction: column; gap: 8px; }
.disc-student { display: flex; align-items: center; gap: 14px; padding: 12px 14px; border-radius: var(--r-sm, 8px); cursor: pointer; transition: background var(--dur-fast); }
.disc-student:hover { background: var(--card-2, #fafafa); }
.disc-student__info { flex: 1; min-width: 0; }
.disc-student__meta { font-size: 13px; color: var(--text-2); }
.disc-student__arrow { color: var(--text-mute); }

.disc-drawer-head { display: flex; align-items: center; gap: 12px; width: 100%; padding-right: 8px; }
.disc-drawer-head__info { flex: 1; min-width: 0; }
.disc-drawer-head__meta { font-size: 14px; color: var(--text-2); }

.disc-timeline { padding: 4px 2px; }
.tl-card { background: var(--card-2, #f8f7f5); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-sm, 10px); padding: 10px 12px; }
.tl-card__head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tl-card__type { font-size: 14px; font-weight: 700; color: var(--danger-ink, #b33431); }
.tl-card__reason { font-size: 13px; color: var(--text-1); margin-top: 8px; }
.tl-card__desc { font-size: 12px; color: var(--text-2); margin-top: 4px; line-height: 1.6; }
.tl-card__row { font-size: 12px; color: var(--text-2); margin-top: 4px; }
.tl-card__actions { margin-top: 8px; display: flex; gap: 4px; }
</style>
