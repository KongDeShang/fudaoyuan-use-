<!-- 班级评议总览页（C3）：按评议 / 按班级双视图 + 未归入评议 -->
<template>
  <div class="reviews-view">
    <PageHeader title="班级评议">
      <template #subtitle>评优与资助的评议批次、关联记录与材料缺项，都在这里汇总</template>
      <template #actions>
        <el-radio-group v-model="viewMode" size="small">
          <el-radio-button value="rounds">按评议</el-radio-button>
          <el-radio-button v-if="!singleClass" value="classes">按班级</el-radio-button>
        </el-radio-group>
      </template>
    </PageHeader>

    <div class="rev-kpis">
      <div class="rev-kpi">
        <div class="rev-kpi__num">{{ totalRounds }}</div>
        <div class="rev-kpi__label">评议批次</div>
      </div>
      <div class="rev-kpi">
        <div class="rev-kpi__num">{{ reviewedRounds }}</div>
        <div class="rev-kpi__label">已评议</div>
      </div>
      <div class="rev-kpi">
        <div class="rev-kpi__num">{{ missingRounds }}</div>
        <div class="rev-kpi__label">材料有缺项</div>
      </div>
      <div class="rev-kpi rev-kpi--warn">
        <div class="rev-kpi__num">{{ unassignedCount }}</div>
        <div class="rev-kpi__label">未归入评议的记录</div>
      </div>
    </div>

    <ListToolbar>
      <el-select v-if="viewMode === 'rounds'" v-model="moduleFilter" placeholder="模块" clearable size="small" style="width: 160px">
        <el-option label="全部模块" value="" />
        <el-option label="评优" value="honor" />
        <el-option label="资助" value="finance" />
      </el-select>
      <el-select v-if="viewMode === 'classes'" v-model="classFilter" placeholder="班级" clearable filterable size="small" style="width: 200px">
        <el-option v-for="c in allClasses" :key="c" :label="c || '未分班'" :value="c" />
      </el-select>
    </ListToolbar>

    <!-- 按评议 -->
    <template v-if="viewMode === 'rounds'">
      <el-card v-if="filteredRounds.length" shadow="hover">
        <div class="rev-rounds">
          <button
            v-for="r in filteredRounds"
            :key="r.id"
            type="button"
            class="rev-round"
            @click="openRound(r)"
          >
            <div class="rev-round__top">
              <span class="rev-round__title">{{ r.title || '未命名批次' }}</span>
              <StatusBadge :label="moduleLabel(r.module)" :variant="r.module === 'honor' ? 'success' : 'warning'" />
            </div>
            <div class="rev-round__meta">
              {{ r.className || '全部班级' }}<span v-if="r.term"> · {{ r.term }}</span> · {{ r.reviewDate || '未填日期' }}
            </div>
            <div class="rev-round__meta">
              {{ (r.committeeMembers || []).length }} 名成员 · 关联 {{ linkedCount(r.id) }} 条 · 材料 {{ materialCount(r.id) }}
              <span v-if="materialMissing(r.id).length" class="rev-round__missing">缺 {{ materialMissing(r.id).map(m => m.label).join('、') }}</span>
            </div>
          </button>
        </div>
      </el-card>
      <EmptyState v-else icon="Stamp" title="暂无评议批次" description="在「评优榜样」或「资助奖助」页面点「评议批次」新建" />
    </template>

    <!-- 按班级 -->
    <template v-else>
      <el-card v-if="classRoundGroups.length" shadow="hover">
        <div class="rev-classes">
          <div v-for="g in classRoundGroups" :key="g.name" class="rev-class">
            <div class="rev-class__head">
              <span class="rev-class__name">{{ g.name || '未分班' }}</span>
              <span class="rev-class__meta">{{ g.roundCount }} 个批次 · 未归入 {{ g.unassigned.length }} 条</span>
            </div>
            <div v-if="g.rounds.length" class="rev-class-rounds">
              <button v-for="r in g.rounds" :key="r.id" type="button" class="rev-class-round" @click="openRound(r)">
                <span>{{ r.title || '未命名批次' }}</span>
                <span class="rev-class-round__meta">{{ moduleLabel(r.module) }} · {{ r.reviewDate || '未填日期' }}</span>
              </button>
            </div>
            <div v-if="g.unassigned.length" class="rev-class-unassigned">
              <div class="rev-class-unassigned__title">未归入评议（{{ g.unassigned.length }}）</div>
              <div v-for="u in g.unassigned.slice(0, 8)" :key="u._collection + u.id" class="rev-class-unassigned__row">
                <span>{{ u.studentName || '未填学生' }} · {{ u.title || u.type || '记录' }}</span>
                <el-button link size="small" @click="openRecordPage(u._collection)">去归入</el-button>
              </div>
            </div>
            <div v-if="!g.rounds.length && !g.unassigned.length" class="rev-class-empty">该班暂无评议相关记录</div>
          </div>
        </div>
      </el-card>
      <EmptyState v-else icon="Stamp" title="暂无评议相关数据" description="评议批次与学生记录关联后，会按班级汇总在这里" />
    </template>

    <ReviewRoundsDrawer
      v-model="drawerOpen"
      :module="drawerModule"
      :className="drawerClass"
      :initial-round-id="drawerRoundId"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { useViewState } from '../utils/useViewState'
import { useWorkspaceCapabilities } from '../utils/workspaceContext'
import { roundsFor, linkedRecords, roundMaterialStats } from '../utils/reviewRounds'
import { classGroupSort, classNameOf } from '../utils/classList'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import StatusBadge from '../components/data-display/StatusBadge.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import ReviewRoundsDrawer from '../components/review/ReviewRoundsDrawer.vue'

const store = useAppStore()
const router = useRouter()
// S-1：班委端单班口径——不渲染「按班级」视图，只留「按评议」。
const { singleClass } = useWorkspaceCapabilities()
const ui = useViewState('reviews', { viewMode: 'rounds', moduleFilter: '', classFilter: '' })

const viewMode = computed({
  get: () => (singleClass ? 'rounds' : ui.viewMode),
  set: (v) => { ui.viewMode = v }
})
const moduleFilter = computed({
  get: () => ui.moduleFilter,
  set: (v) => { ui.moduleFilter = v }
})
const classFilter = computed({
  get: () => ui.classFilter,
  set: (v) => { ui.classFilter = v }
})

const allRounds = computed(() => roundsFor(store, {}))
const totalRounds = computed(() => allRounds.value.length)
const reviewedRounds = computed(() => allRounds.value.filter(r => (r.status || 'draft') === 'reviewed').length)
const missingRounds = computed(() => allRounds.value.filter(r => roundMaterialStats(store, r.id).missing.length).length)

function moduleLabel(m) { return m === 'honor' ? '评优' : m === 'finance' ? '资助' : m || '未分类' }
function linkedCount(id) { return linkedRecords(store, id).length }
function materialCount(id) { return roundMaterialStats(store, id).count }
function materialMissing(id) { return roundMaterialStats(store, id).missing }

// 未归入评议：荣誉/资助里没有 roundId 的记录
const unassigned = computed(() => {
  const out = []
  for (const key of ['honor', 'finance']) {
    for (const r of Array.isArray(store[key]) ? store[key] : []) {
      if (r && !r.roundId) out.push({ ...r, _collection: key })
    }
  }
  return out
})
const unassignedCount = computed(() => unassigned.value.length)

const filteredRounds = computed(() => {
  let list = allRounds.value
  if (ui.moduleFilter) list = list.filter(r => r.module === ui.moduleFilter)
  return list
})

const allClasses = computed(() => {
  const set = new Set()
  for (const r of allRounds.value) if (r.className) set.add(r.className)
  for (const u of unassigned.value) {
    const c = classNameOf(store, u.studentName)
    if (c) set.add(c)
  }
  return [...set].sort(classGroupSort)
})

const classRoundGroups = computed(() => {
  const groups = allClasses.value
    .filter(c => !ui.classFilter || c === ui.classFilter)
    .map(name => {
      const rounds = allRounds.value.filter(r => r.className === name)
      const loose = unassigned.value.filter(u => classNameOf(store, u.studentName) === name)
      return { name, roundCount: rounds.length, rounds, unassigned: loose }
    })
    .filter(g => g.roundCount > 0 || g.unassigned.length > 0)
  return groups
})

// 抽屉：打开某批次（query batch= 直接定位）
const drawerOpen = ref(false)
const drawerModule = ref('honor')
const drawerClass = ref('')
const drawerRoundId = ref('')
function openRound(round) {
  drawerModule.value = round.module === 'finance' ? 'finance' : 'honor'
  drawerClass.value = round.className || ''
  drawerRoundId.value = round.id
  drawerOpen.value = true
}
function openRecordPage(collection) {
  router.push({ path: collection === 'finance' ? '/finance' : '/honor' })
}

// 从详情抽屉「查看评议」跳来：?batch=<roundId> 直接定位
onMounted(() => {
  const batch = String(router.currentRoute.value.query.batch || '')
  if (!batch) return
  const round = allRounds.value.find(r => r.id === batch)
  if (round) openRound(round)
})
</script>

<style scoped>
.reviews-view { max-width: 1200px; margin: 0 auto; }
.rev-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
.rev-kpi { background: var(--card, #fff); border: 1px solid var(--line, #e4e3dd); border-radius: 10px; padding: 12px 16px; }
.rev-kpi--warn { border-color: rgba(214, 149, 36, .45); }
.rev-kpi__num { font-size: 22px; font-weight: 700; color: var(--text-1); }
.rev-kpi--warn .rev-kpi__num { color: var(--warn, #b26a00); }
.rev-kpi__label { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.rev-rounds { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; }
.rev-round { text-align: left; background: var(--card, #fff); border: 1px solid var(--line, #e4e3dd); border-radius: 10px; padding: 12px 14px; cursor: pointer; }
.rev-round:hover { border-color: var(--accent, #1f4f7a); }
.rev-round__top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.rev-round__title { font-weight: 700; color: var(--text-1); }
.rev-round__meta { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.rev-round__missing { color: var(--danger, #c0392b); }
.rev-classes { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
.rev-class { border: 1px solid var(--line, #e4e3dd); border-radius: 10px; padding: 12px 14px; }
.rev-class__head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.rev-class__name { font-weight: 700; color: var(--text-1); }
.rev-class__meta { font-size: 12px; color: var(--text-3); }
.rev-class-rounds { display: flex; flex-direction: column; gap: 6px; }
.rev-class-round { text-align: left; border: 1px solid var(--line, #e4e3dd); border-radius: 8px; padding: 6px 10px; cursor: pointer; display: flex; justify-content: space-between; gap: 8px; }
.rev-class-round:hover { border-color: var(--accent, #1f4f7a); }
.rev-class-round__meta { font-size: 12px; color: var(--text-3); }
.rev-class-unassigned { margin-top: 10px; }
.rev-class-unassigned__title { font-size: 12px; font-weight: 700; color: var(--warn, #b26a00); margin-bottom: 4px; }
.rev-class-unassigned__row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; color: var(--text-1); padding: 3px 0; }
.rev-class-empty { font-size: 12px; color: var(--text-3); padding: 8px 0; }
@media (max-width: 900px) { .rev-kpis { grid-template-columns: repeat(2, 1fr); } }
</style>
