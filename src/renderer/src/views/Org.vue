/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="org-view">
    <PageHeader title="班团组织" />
    <ListToolbar>
      <template #filters>
          <el-radio-group v-if="!singleClass" v-model="effectiveViewMode" size="small" style="margin-right: 8px">
                    <el-radio-button v-if="!singleClass" value="class">按班级</el-radio-button>
                    <el-radio-button value="position">按职务</el-radio-button>
                  </el-radio-group>
          <el-select v-if="canPickClass && effectiveViewMode === 'position' && !ui.drillIn" v-model="ui.filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
                    <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
                  </el-select>
      </template>
      <template v-if="canEdit" #actions>
          <el-button type="primary" @click="openAdd">
                    <el-icon><Plus /></el-icon> 新增任职
                  </el-button>
      </template>
    </ListToolbar>

    <!-- C5：批量登记任职（多选学生 → 同一批班委/团干） -->
    <BatchBar
      v-if="canEdit"
      :student-options="batchStudents"
      :fields="batchFields"
      title="批量登记任职"
      @submit="onBatchSubmit"
    />

    <!-- 分组卡片 -->
    <ClassGrid v-if="!singleClass && !ui.drillIn" class="org-groups">
      <ClassCard
        v-for="g in groups"
        :key="g.key"
        v-activate
        v-bind="cardProps(g, effectiveViewMode === 'class')"
        @click="ui.drillIn = g.key"
      />
      <EmptyState v-if="!groups.length" icon="UserFilled" title="暂无班团任职" :description="canEdit ? '点击右上角按钮新增任职记录' : '当前为浏览模式，暂无公开的班团任职记录'">
        <template v-if="canEdit" #action><el-button type="primary" @click="openAdd">新增任职</el-button></template>
      </EmptyState>
    </ClassGrid>

    <!-- 钻取详情 -->
    <template v-else>
      <div v-if="!singleClass" class="sub-back">
        <el-button link @click="ui.drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ ui.drillIn }} · 任职记录</span>
        <!-- 钻进某个职务之后班级筛选还在生效（detailRecords 走的是收窄过的
             scopedRecords），但那个下拉只在分组页画 —— 标出来才能清掉 -->
        <ActiveFilterTag label="班级" :value="ui.drillIn ? ui.filterClass : ''" @clear="ui.filterClass = ''" />
      </div>
      <div v-if="detailRecords.length" class="org-student-grid">
        <StudentIdentityCard
          v-for="record in detailRecords"
          :key="record.id"
          :identity="studentIdentityOf(record)"
          :status-text="record.endDate ? '已卸任' : '在任'"
          :status-tone="record.endDate ? 'neutral' : 'success'"
          @open="goProfile(record)"
        >
          <template #detail>
            {{ record.position }} · {{ record.org || '未填组织' }} · {{ record.startDate }} → {{ record.endDate || '至今' }}
          </template>
          <template v-if="canEdit" #actions>
            <RowMore label="更多任职操作" @command="(cmd) => onRecordMore(cmd, record)">
              <el-dropdown-item command="edit">编辑任职</el-dropdown-item>
              <el-dropdown-item command="delete">删除任职</el-dropdown-item>
            </RowMore>
          </template>
        </StudentIdentityCard>
      </div>
      <EmptyState v-else icon="UserFilled" title="暂无任职记录" description="该分组暂无任职记录">
        <template v-if="canEdit" #action><el-button type="primary" @click="openAdd">新增任职</el-button></template>
      </EmptyState>
    </template>

    <EditorModal ref="editorRef" :title="editingId ? '编辑任职' : '新增任职'" :fields="formFields" :model-value="formData" @submit="onSubmit" />
  </div>
</template>

<script setup>
import { computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { groupCount, byLabel } from '../utils/group'
import { useViewState } from '../utils/useViewState'
import { normalizeSingleClassViewMode, useWorkspaceClassSync, useWorkspaceCapabilities } from '../utils/workspaceContext'
import { useCrud } from '../utils/useCrud'
import { uid, today } from '../utils/dates'
import { applyBatchEntry, batchStudentOptions } from '../utils/batchEntry'
import { ORG_POSITIONS } from '../utils/constants/school'
import { syncCadreAccountFromOrgRecord } from '../utils/cadreAccountStore'
import StudentIdentityCard from '../components/student/StudentIdentityCard.vue'
import RowMore from '../components/common/RowMore.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import ActiveFilterTag from '../components/data-display/ActiveFilterTag.vue'
import BatchBar from '../components/batch/BatchBar.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import ClassCard from '../components/class/ClassCard.vue'
import ClassGrid from '../components/class/ClassGrid.vue'
import { classStats, classGroupSort, classNameOf, EMPTY_STATS } from '../utils/classList'
import { canWriteRecords } from '../features/accessControl'

const store = useAppStore()
// 普通学生浏览身份只读：除综测本人材料外不显示任何新增/编辑/删除入口
const canEdit = computed(() => canWriteRecords({ collection: 'org' }))

// 视图状态走共享存储（模块 B）：跨「按班级/按等级」等双视图一致、切页回来不丢。
// 一律用 ui.xxx（reactive 属性），不要解构成普通变量 —— 解构是一次性快照。
// C-5：班委端单班——默认按职务，不提供按班级视图。
const { singleClass, canManageCadre } = useWorkspaceCapabilities()
const ui = useViewState('org', { viewMode: singleClass ? 'position' : 'class', drillIn: '', filterClass: '' })
const { canPickClass } = useWorkspaceClassSync(ui)
const effectiveViewMode = computed({
  get: () => normalizeSingleClassViewMode(ui.viewMode, ['class', 'position'], 'position', singleClass),
  set: (value) => { ui.viewMode = value }
})
watch(effectiveViewMode, (mode) => {
  if (ui.viewMode !== mode) ui.viewMode = mode
}, { immediate: true })
const router = useRouter()

// 点击学生 → 跳转学生档案并自动打开档案抽屉
function goProfile(record) {
  const stu = store.studentByName(record.studentName)
  router.push({ path: '/students', query: { profile: stu ? stu.id : record.studentName } })
}

function studentIdentityOf(record) {
  const stu = store.studentByName(record.studentName)
  return {
    name: record.studentName,
    className: record.className || stu?.class || '',
    studentNo: stu?.studentNo || '',
    gender: stu?.gender || '',
    photo: stu?.photo || ''
  }
}

function onRecordMore(cmd, record) {
  if (cmd === 'edit') openEdit(record)
  if (cmd === 'delete') confirmDelete(record)
}

/**
 * 任职台账 → 班干部登录账号的联动（仅在导员端生效）：
 * 在任任职自动指定/更新账号，任职结束或删除自动停用；失败不打断页面。
 */
async function syncOrgToCadre(record, action) {
  if (!canManageCadre || !record) return
  try {
    const result = await syncCadreAccountFromOrgRecord(store, record, action)
    if (result && result.ok === false && result.reason) {
      ElMessage.info(result.reason)
    }
  } catch (_) {
    // 联动失败不阻塞任职登记；需要时可在操作日志里复核
  }
}

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'org',
  idPrefix: 'org',
  subject: '任职记录',
  describe: (r) => [r.studentName, r.position].filter(Boolean).join(' · '),
  defaults: { studentName: '', position: '', org: '', startDate: '', endDate: '', notes: '' },
  onAfterCreate: (r) => syncOrgToCadre(r, 'upsert'),
  onAfterUpdate: (r) => syncOrgToCadre(r, 'upsert'),
  onAfterDelete: (r) => syncOrgToCadre(r, 'delete')
})
const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'position', label: '职务', type: 'select', options: ORG_POSITIONS },
  { key: 'org', label: '组织', type: 'input', placeholder: '如：2024级计算机1班' },
  { key: 'startDate', label: '开始日期', type: 'date' },
  { key: 'endDate', label: '结束日期', type: 'date' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// ---- C5 批量登记任职 ----
// 字段取编辑弹窗那一份（去掉「学生」）。「职务」必填：本页就是按职务分组的，
// 批量漏填会让这一批全落到「未分类」里去，而分组页上看不出是哪一批。
const batchStudents = computed(() => batchStudentOptions(store))
const batchFields = formFields
  .filter(f => f.key !== 'studentName')
  .map(f => (f.key === 'position' ? { ...f, required: true } : f))

function onBatchSubmit({ names, ids, values }) {
  const created = applyBatchEntry(store, {
    collection: 'org',
    names,
    ids,
    values,
    make: (v) => ({ ...v, id: uid('org'), createdAt: today() })
  })
  ElMessage.success(`已为 ${created.length} 名学生登记任职`)
  for (const record of created) {
    syncOrgToCadre(record, 'upsert')
  }
}

// 双视图：按班级 / 按同一职务
// 切换视图时清空钻取与班级筛选，保证两视图数据同步
watch(effectiveViewMode, () => { ui.drillIn = ''; ui.filterClass = '' })
const scopedRecords = computed(() => {
  let list = [...store.org]
  // 班级筛选只在「按职务」视图里适用：在「按班级」视图里这就是分组维度本身，
  // 再筛一次只会剩一张卡片。所以这里按视图判定，不只看值有没有 ——
  // 光靠 watch 清空还不够，值一旦以别的路径留下（比如旧状态恢复），
  // 就会变成"卡片少了一半，但页面上没有任何筛选控件"。
  if (ui.filterClass && effectiveViewMode.value === 'position') {
    list = list.filter(r => store.classOf(r.studentName) === ui.filterClass)
  }
  return list
})
function groupKey(r) {
  return effectiveViewMode.value === 'class' ? classNameOf(store, r.studentName) : (r.position || '未分类')
}
const groups = computed(() => groupCount(scopedRecords.value, groupKey, {
  // 按班分组时用班名自然序（「未分班」垫底）；按职务分组沿用按名升序
  sort: effectiveViewMode.value === 'class' ? classGroupSort : byLabel
}))
const detailRecords = computed(() => {
  // Q-3：班委端不分层——本班全部任职按学号平铺（在任在前）。
  if (singleClass) {
    const noOf = (/** @type {any} */ r) => String(store.studentByName(r.studentName)?.studentNo || 'zzzz')
    return [...scopedRecords.value].sort((a, b) => {
      const byNo = noOf(a).localeCompare(noOf(b), 'zh-Hans-CN', { numeric: true })
      if (byNo !== 0) return byNo
      return (a.endDate || 'z').localeCompare(b.endDate || 'z')
    })
  }
  if (!ui.drillIn) return []
  return scopedRecords.value
    .filter(r => groupKey(r) === ui.drillIn)
    .sort((a, b) => (a.endDate || 'z').localeCompare(b.endDate || 'z'))
})

/**
 * 卡片的入参：按班级分的那一层给足班级级数字（人数 / 男女 / 关注来自学生
 * 档案），按职务分的那一层只有「有几人」。画法统一在 ClassCard（本页此前
 * 那份 `.org-group-card` 与另外七页逐字相同）。
 */
const classStatsMap = computed(() => classStats(store))
function cardProps(g, isClass) {
  if (!isClass) return { name: g.label, count: g.count, countLabel: '人', variant: 'group' }
  const st = classStatsMap.value.get(g.key) || EMPTY_STATS
  return {
    name: g.key,
    count: st.total,
    countLabel: '人',
    statusText: `任职 ${g.count} 条`,
    statusTone: 'info'
  }
}

</script>

<style scoped>
.org-view { max-width: var(--content-max-wide); margin: 0 auto; }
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
  grid-template-columns: repeat(auto-fill, minmax(248px, 280px));
  gap: 12px;
  justify-content: start;
}

/* .org-groups / .org-group-card 于 2026-10-07 删除：换成共享的
   ClassGrid + ClassCard（本页此前那份与另外七页逐字相同）。 */

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }
</style>
