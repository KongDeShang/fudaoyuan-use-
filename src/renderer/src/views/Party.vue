<template>
  <div class="party-view">
    <div class="page-header">
      <h2 class="page-title">党团发展</h2>
      <div class="header-actions">
  <el-select v-if="activeKind === '党员发展'" v-model="filterClass" placeholder="班级" aria-label="班级" clearable size="small" style="width: 130px">
    <el-option v-for="c in store.classList" :key="c" :label="c" :value="c" />
  </el-select>
        <el-select v-model="filterStage" placeholder="阶段" aria-label="阶段" clearable size="small" style="width: 140px">
          <el-option v-for="s in stages" :key="s" :label="s" :value="s" />
        </el-select>
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增记录
        </el-button>
      </div>
    </div>

    <!-- C5：批量登记党团阶段（多选学生 → 同一次发展的同一阶段） -->
    <BatchBar
      :student-options="batchStudents"
      :fields="batchFields"
      title="批量登记党团记录"
      @submit="onBatchSubmit"
    />

    <!-- 党员 / 团员 切换 -->
    <el-tabs v-model="activeKind" class="party-tabs">
      <el-tab-pane label="党员发展" name="党员发展" />
      <el-tab-pane label="团员发展" name="团员发展" />
    </el-tabs>

    <!-- 流程进度条（两个 Tab 通用）：点击节点查看该阶段学生 -->
    <div class="party-pipeline">
      <div
        v-for="(s, i) in stages"
        :key="s"
        class="pipeline-step"
        :class="{ 'pipeline-step--active': i <= currentStageIdx, 'pipeline-step--selected': filterStage === s }"
        :title="`查看${s}阶段的学生`"
        v-activate @click="clickStage(s)"
      >
        <div class="pipeline-dot">{{ i + 1 }}</div>
        <div class="pipeline-label">{{ s }}</div>
      </div>
    </div>
    <div v-if="filterStage" class="stage-filter-bar">
      <span>当前显示：<b>{{ filterStage }}</b> 阶段的学生</span>
      <el-button link size="small" @click="filterStage = ''">清除筛选</el-button>
    </div>

    <el-card v-if="activeKind === '党员发展'" shadow="hover">
      <div v-if="filteredRecords.length" class="party-list">
        <div v-for="record in filteredRecords" :key="record.id" class="party-item party-item--clickable" v-activate @click="openTimeline(record.studentName)">
          <AvatarChip :name="record.studentName" size="small" />
          <div class="party-item__info">
            <div class="party-item__stage">{{ record.stage }} · {{ record.date }}</div>
            <div v-if="record.note" class="party-item__note">{{ record.note }}</div>
          </div>
          <StatusBadge :label="record.stage" :variant="stageVariant(record.stage)" />
          <div class="party-item__actions" @click.stop>
            <el-button link size="small" @click="openEdit(record)">编辑</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState v-else icon="Flag" :title="filterStage ? `暂无${filterStage}阶段的学生` : `暂无${activeKind}记录`" description="点击上方按钮新增记录">
        <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
      </EmptyState>
    </el-card>

    <!-- 团员发展：按班级分类卡片视图 -->
    <template v-else>
      <!-- 班级卡片 -->
      <div v-if="!leagueDrillIn" class="party-groups">
        <div
          v-for="g in leagueGroups"
          :key="g.key"
          class="party-group-card"
          v-activate @click="leagueDrillIn = g.key"
        >
          <div class="party-group-card__name">{{ g.label }}</div>
          <div class="party-group-card__count">{{ g.count }} 人</div>
          <div class="party-group-card__arrow">
            <el-icon><ArrowRight /></el-icon>
          </div>
        </div>
        <EmptyState v-if="!leagueGroups.length" icon="Flag" title="暂无团员发展记录" description="点击右上角按钮新增记录">
          <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
        </EmptyState>
      </div>

      <!-- 班内记录 -->
      <template v-else>
        <div class="sub-back">
          <el-button link @click="leagueDrillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回班级列表</el-button>
          <span class="sub-back__title">{{ leagueDrillIn }} · 团员发展记录</span>
        </div>
        <el-card shadow="hover">
          <div v-if="leagueRecords.length" class="party-list">
            <div v-for="record in leagueRecords" :key="record.id" class="party-item party-item--clickable" v-activate @click="openTimeline(record.studentName)">
              <AvatarChip :name="record.studentName" size="small" />
              <div class="party-item__info">
                <div class="party-item__stage">{{ record.stage }} · {{ record.date }}</div>
                <div v-if="record.note" class="party-item__note">{{ record.note }}</div>
              </div>
              <StatusBadge :label="record.stage" :variant="stageVariant(record.stage)" />
              <div class="party-item__actions" @click.stop>
                <el-button link size="small" @click="openEdit(record)">编辑</el-button>
                <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
              </div>
            </div>
          </div>
          <EmptyState v-else icon="Flag" title="暂无记录" description="该班级暂无团员发展记录">
            <template #action><el-button type="primary" @click="openAdd">新增记录</el-button></template>
          </EmptyState>
        </el-card>
      </template>
    </template>

    <EditorModal ref="editorRef" :title="editingId ? '编辑记录' : '新增记录'" :fields="formFields" :model-value="formData" @submit="onSubmit" />

    <!-- 学生阶段时间线抽屉 -->
    <el-drawer v-model="timelineOpen" size="440px" :title="timelineTitle">
      <div v-if="studentTimeline.length" class="honor-tl-list">
        <el-timeline>
          <el-timeline-item v-for="r in studentTimeline" :key="r.id" placement="top">
            <div class="honor-tl-card">
              <div class="honor-tl-top">
                <span class="honor-tl-title">{{ r.stage }}</span>
                <StatusBadge :label="r.stage" :variant="stageVariant(r.stage)" />
                <!-- 列表上只显示每名学生的**最新**一条（当前阶段），历史记录只有
                     这个抽屉里看得到 —— 所以抽屉里必须能改能删，否则录错了日期
                     或选错了阶段就永远改不掉：页面上找不到那一条。 -->
                <div class="honor-tl-actions">
                  <el-button link size="small" @click="openEdit(r)">编辑</el-button>
                  <el-button link size="small" type="danger" @click="confirmDelete(r)">删除</el-button>
                </div>
              </div>
              <div class="honor-tl-line">{{ r.date }}</div>
              <div v-if="r.note" class="honor-tl-notes">{{ r.note }}</div>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
      <EmptyState v-else icon="Flag" title="暂无阶段记录" description="该学生还没有发展记录" />
    </el-drawer>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { uid, today } from '../utils/dates'
import { useCrud } from '../utils/useCrud'
import { applyBatchEntry, batchStudentOptions } from '../utils/batchEntry'
import { PARTY_KINDS, PARTY_STAGES, LEAGUE_STAGES } from '../utils/constants/status'
import AvatarChip from '../components/input/AvatarChip.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import BatchBar from '../components/batch/BatchBar.vue'
import EditorModal from '../components/modal/EditorModal.vue'

const store = useAppStore()

const filterClass = ref('')
const filterStage = ref('')

// 党员发展 / 团员发展 两条流程。阶段词表来自 constants/status.js ——
// 抽屉（recordEditorFields）与演示数据（demo.js）用的是同一份，
// 页面上那个阶段筛选条也按它做"进行到第几阶段"的判断。
const activeKind = ref('党员发展')
const stages = computed(() => (activeKind.value === '团员发展' ? LEAGUE_STAGES : PARTY_STAGES))

// 切换 tab 时清空阶段筛选，新记录默认属于当前 tab 类别
watch(activeKind, () => { filterStage.value = '' })

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'party',
  idPrefix: 'party',
  subject: '党团记录',
  describe: (r) => [r.studentName, r.stage].filter(Boolean).join(' · '),
  defaults: () => ({ studentName: '', kind: activeKind.value, stage: stages.value[0], date: today(), note: '', notes: '' })
})
const formFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId' },
  { key: 'kind', label: '类别', type: 'select', options: PARTY_KINDS },
  { key: 'stage', label: '阶段', type: 'select', options: (form) => (form.kind === '团员发展' ? LEAGUE_STAGES : PARTY_STAGES) },
  { key: 'date', label: '日期', type: 'date' },
  { key: 'note', label: '说明', type: 'textarea', rows: 2 },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// ---- C5 批量登记党团记录 ----
// 字段取编辑弹窗那一份（去掉「学生」）。**类别与阶段都必填**，这是本页独有的
// 一步：`stage` 的候选项跟着 `kind` 变（团员与党员是两套阶段词），
// 而批量的表单是空着打开的 —— 类别留空时下拉里显示的是党员那套阶段，
// 在团员 tab 上照着选一个就会存出「团员发展 + 入党积极分子」这种没人能解释的记录。
// 不给默认值、也不替用户猜：这两个字段是这条记录的全部含义。
const batchStudents = computed(() => batchStudentOptions(store))
const batchFields = formFields
  .filter(f => f.key !== 'studentName')
  .map(f => (f.key === 'kind' || f.key === 'stage' ? { ...f, required: true } : f))

function onBatchSubmit({ names, values }) {
  const created = applyBatchEntry(store, {
    collection: 'party',
    names,
    values,
    make: (v) => ({ ...v, id: uid('party'), createdAt: today() })
  })
  ElMessage.success(`已为 ${created.length} 名学生登记${values.kind}`)
}

const filteredRecords = computed(() => {
  let list = latestList.value
  if (filterStage.value) list = list.filter(r => r.stage === filterStage.value)
  if (filterClass.value) list = list.filter(r => store.classOf(r.studentName) === filterClass.value)
  return list.sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// 每名学生只保留最新一条记录（当前阶段）
function latestOf(list) {
  const map = {}
  for (const r of list) {
    const prev = map[r.studentName]
    if (!prev || String(r.date) > String(prev.date)) map[r.studentName] = r
  }
  return Object.values(map)
}
const latestList = computed(() => latestOf([...store.party].filter(r => (r.kind || '党员发展') === activeKind.value)))
const allLatest = computed(() => latestList.value)

// 点击流程节点：查看该阶段学生（再点取消）
function clickStage(s) {
  filterStage.value = filterStage.value === s ? '' : s
}

// ===== 团员发展：按班级分类卡片视图 =====
const leagueDrillIn = ref('')
// 切 tab 时退出班级钻取
watch(activeKind, () => { leagueDrillIn.value = '' })
const leagueScoped = computed(() => {
  let list = latestOf([...store.party].filter(r => (r.kind || '党员发展') === '团员发展'))
  if (filterStage.value) list = list.filter(r => r.stage === filterStage.value)
  return list
})
const leagueGroups = computed(() => {
  const map = {}
  for (const r of leagueScoped.value) {
    const c = store.classOf(r.studentName) || '未分班'
    map[c] = (map[c] || 0) + 1
  }
  return Object.entries(map)
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})
const leagueRecords = computed(() => {
  if (!leagueDrillIn.value) return []
  return leagueScoped.value
    .filter(r => (store.classOf(r.studentName) || '未分班') === leagueDrillIn.value)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

// ===== 学生阶段时间线抽屉 =====
const timelineOpen = ref(false)
const timelineStudent = ref('')
const timelineTitle = computed(() => `${timelineStudent.value} · 阶段时间线`)
const studentTimeline = computed(() => {
  if (!timelineStudent.value) return []
  return [...store.party]
    .filter(r => r.studentName === timelineStudent.value && (r.kind || '党员发展') === activeKind.value)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
})
function openTimeline(name) {
  timelineStudent.value = name
  timelineOpen.value = true
}

const currentStageIdx = computed(() => {
  if (!allLatest.value.length) return -1
  const latest = allLatest.value[0]
  return stages.value.indexOf(latest.stage)
})

function stageVariant(s) {
  const idx = stages.value.indexOf(s)
  if (idx >= 3) return 'success'
  if (idx >= 1) return 'warning'
  return 'info'
}
</script>

<style scoped>
.party-view { max-width: 1200px; margin: 0 auto; }
.party-tabs { margin-bottom: 4px; }
.party-pipeline {
  display: flex; gap: 0; margin-bottom: 20px; position: relative;
  padding: 16px 0;
}
/* 连接线：用容器伪元素画一整条，再用 active 宽度覆盖 */
.party-pipeline::before {
  content: ''; position: absolute; top: 28px; left: 10%; right: 10%;
  height: 2px; background: var(--line); z-index: 0;
}
.pipeline-step { display: flex; flex-direction: column; align-items: center; flex: 1; position: relative; z-index: 1; cursor: pointer; }
.pipeline-step:hover .pipeline-dot { border-color: var(--accent); color: var(--accent); }
.pipeline-dot {
  width: 28px; height: 28px; border-radius: 50%;
  background: var(--card, #fff); border: 2px solid var(--line);
  color: var(--text-mute); display: flex; align-items: center; justify-content: center;
  font-size: 12px; font-weight: 700;
  transition: all 0.2s;
}
.pipeline-step--active .pipeline-dot {
  background: var(--accent-soft, rgba(107,138,255,0.15)); border-color: var(--accent); color: var(--accent);
}
.pipeline-step--selected .pipeline-dot {
  background: var(--accent); border-color: var(--accent); color: #fff;
  box-shadow: 0 0 0 4px var(--accent-soft, rgba(107,138,255,0.2));
}
.pipeline-step--selected .pipeline-label { color: var(--accent); font-weight: 700; }
.pipeline-label { font-size: 12px; color: var(--text-3); margin-top: 6px; text-align: center; }
.pipeline-step--active .pipeline-label { color: var(--text-1); font-weight: 600; }
.stage-filter-bar {
  display: flex; align-items: center; gap: 8px; margin: -8px 0 14px;
  font-size: 13px; color: var(--text-2);
  padding: 8px 14px; background: var(--accent-soft, rgba(107,138,255,0.08));
  border-radius: 8px;
}
.stage-filter-bar b { color: var(--accent); }
.party-list { display: flex; flex-direction: column; gap: 8px; }
.party-item { display: flex; align-items: center; gap: 16px; padding: 14px 16px; border-radius: var(--r-sm, 8px); transition: background var(--dur-fast), box-shadow var(--dur-fast); }
.party-item--clickable { cursor: pointer; }
.party-item--clickable:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0,0,0,.04); }
.party-item__info { flex: 1; min-width: 0; }
.party-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.party-item__stage { font-size: 13px; color: var(--text-2); margin-top: 2px; }
.party-item__note { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.party-item__actions { display: flex; gap: 4px; }

/* 学生阶段时间线抽屉 */
.honor-tl-list { padding-right: 4px; }
.honor-tl-card {
  border: 1px solid var(--line-2);
  border-radius: 10px;
  padding: 10px 12px;
  background: var(--card, #fff);
}
.honor-tl-top { display: flex; align-items: center; gap: 8px; }
.honor-tl-title { font-size: 14px; font-weight: 600; color: var(--text-1); }
/* 历史记录的编辑/删除：贴在这一行的右端（第 3 个元素，不需要占位符） */
.honor-tl-actions { margin-left: auto; display: flex; gap: 2px; }
.honor-tl-line { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.honor-tl-notes { font-size: 12px; color: var(--text-2); margin-top: 4px; }

/* 团员发展：班级分组卡片 */
.party-groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}
.party-group-card {
  background: var(--card, #fff);
  border: 1px solid var(--line-2);
  border-radius: 14px;
  padding: 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 12px;
  transition: box-shadow var(--dur-fast), transform var(--dur-fast), border-color var(--dur-fast);
}
.party-group-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  transform: translateY(-1px);
  border-color: var(--accent);
}
.party-group-card__name { font-size: 15px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.party-group-card__count { font-size: 12px; color: var(--text-3); }
.party-group-card__arrow { color: var(--text-mute); }

/* 返回条 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }
</style>
