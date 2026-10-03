<template>
  <div class="org-view">
    <div class="page-header">
      <h2 class="page-title">班团组织</h2>
      <div class="header-actions">
        <el-radio-group v-model="viewMode" size="small" style="margin-right: 8px">
          <el-radio-button value="class">按班级</el-radio-button>
          <el-radio-button value="position">按职务</el-radio-button>
        </el-radio-group>
        <el-select v-if="viewMode === 'position' && !drillIn" v-model="filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
          <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增任职
        </el-button>
      </div>
    </div>

    <!-- 分组卡片 -->
    <div v-if="!drillIn" class="org-groups">
      <div
        v-for="g in groups"
        :key="g.key"
        class="org-group-card"
        @click="drillIn = g.key"
      >
        <div class="org-group-card__name">{{ g.label }}</div>
        <div class="org-group-card__count">{{ g.count }} 人</div>
        <div class="org-group-card__arrow"><el-icon><ArrowRight /></el-icon></div>
      </div>
      <EmptyState v-if="!groups.length" icon="UserFilled" title="暂无班团任职" description="点击右上角按钮新增任职记录">
        <template #action><el-button type="primary" @click="openAdd">新增任职</el-button></template>
      </EmptyState>
    </div>

    <!-- 钻取详情 -->
    <template v-else>
      <div class="sub-back">
        <el-button link @click="drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ drillIn }} · 任职记录</span>
      </div>
      <el-card shadow="hover">
        <div v-if="detailRecords.length" class="org-student-grid">
          <div
            v-for="record in detailRecords"
            :key="record.id"
            class="org-student-card"
            :title="`查看 ${record.studentName} 的档案`"
            @click="goProfile(record)"
          >
            <AvatarChip :name="record.studentName" size="large" />
            <div class="org-student-card__role">{{ record.position }}</div>
            <div class="org-student-card__org">{{ record.org || '' }}</div>
            <div class="org-student-card__term">{{ record.startDate }} → {{ record.endDate || '至今' }}</div>
            <StatusBadge :label="record.endDate ? '已卸任' : '在任'" :variant="record.endDate ? 'default' : 'success'" />
            <div class="org-student-card__actions" @click.stop>
              <el-button link size="small" @click="openEdit(record)">编辑</el-button>
              <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="UserFilled" title="暂无任职记录" description="该分组暂无任职记录">
          <template #action><el-button type="primary" @click="openAdd">新增任职</el-button></template>
        </EmptyState>
      </el-card>
    </template>

    <EditorModal ref="editorRef" :title="editingId ? '编辑任职' : '新增任职'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { useCrud } from '../utils/useCrud'
import { ORG_POSITIONS } from '../utils/constants/school'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()
const router = useRouter()

// 点击学生 → 跳转学生档案并自动打开档案抽屉
function goProfile(record) {
  const stu = store.studentByName(record.studentName)
  router.push({ path: '/students', query: { profile: stu ? stu.id : record.studentName } })
}

const filterClass = ref('')
const classList = computed(() => [...new Set(store.students.map(s => s.class).filter(Boolean))].sort())
function classOf(name) { return store.studentByName(name)?.class || '' }

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'org',
  idPrefix: 'org',
  defaults: { studentName: '', position: '', org: '', startDate: '', endDate: '', notes: '' }
})
const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'position', label: '职务', type: 'select', options: ORG_POSITIONS },
  { key: 'org', label: '组织', type: 'input', placeholder: '如：2024级计算机1班' },
  { key: 'startDate', label: '开始日期', type: 'date' },
  { key: 'endDate', label: '结束日期', type: 'date' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 双视图：按班级 / 按同一职务
const viewMode = ref('class')
const drillIn = ref('')
// 切换视图时清空钻取与班级筛选，保证两视图数据同步
watch(viewMode, () => { drillIn.value = ''; filterClass.value = '' })
const scopedRecords = computed(() => {
  let list = [...store.org]
  if (filterClass.value) list = list.filter(r => classOf(r.studentName) === filterClass.value)
  return list
})
function groupKey(r) {
  return viewMode.value === 'class' ? (classOf(r.studentName) || '未分班') : (r.position || '未分类')
}
const groups = computed(() => {
  const map = {}
  for (const r of scopedRecords.value) {
    const k = groupKey(r)
    map[k] = (map[k] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})
const detailRecords = computed(() => {
  if (!drillIn.value) return []
  return scopedRecords.value
    .filter(r => groupKey(r) === drillIn.value)
    .sort((a, b) => (a.endDate || 'z').localeCompare(b.endDate || 'z'))
})

</script>

<style scoped>
.org-view { max-width: 1200px; margin: 0 auto; }
.org-list { display: flex; flex-direction: column; gap: 8px; }
.org-item { display: flex; align-items: center; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.org-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.org-item__info { flex: 1; min-width: 0; }
.org-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.org-item__role { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.org-item__term { font-size: 12px; color: var(--text-3); }
.org-item__actions { display: flex; gap: 4px; }

/* 详情学生卡片 */
.org-student-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
}
.org-student-card {
  background: var(--card, #fff);
  border: 1px solid var(--line-soft, #f0efec);
  border-radius: 14px;
  padding: 16px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  text-align: center;
  transition: box-shadow var(--dur-fast), transform var(--dur-fast), border-color var(--dur-fast);
}
.org-student-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  transform: translateY(-1px);
  border-color: var(--accent);
}
.org-student-card__role { font-size: 14px; font-weight: 600; color: var(--accent); }
.org-student-card__org { font-size: 12px; color: var(--text-3); }
.org-student-card__term { font-size: 12px; color: var(--text-2); }
.org-student-card__actions { display: flex; gap: 4px; margin-top: 4px; }

/* 分组卡片 */
.org-groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}
.org-group-card {
  background: var(--card, #fff);
  border: 1px solid var(--line-soft, #f0efec);
  border-radius: 14px;
  padding: 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 12px;
  transition: box-shadow var(--dur-fast), transform var(--dur-fast), border-color var(--dur-fast);
}
.org-group-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  transform: translateY(-1px);
  border-color: var(--accent);
}
.org-group-card__name { font-size: 15px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.org-group-card__count { font-size: 12px; color: var(--text-3); }
.org-group-card__arrow { color: var(--text-mute); }

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }
</style>