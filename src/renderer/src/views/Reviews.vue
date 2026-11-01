<!-- 班级评议总览页（C3）：按评议 / 按班级双视图 + 未归入评议 -->
<template>
  <div class="reviews-view">
    <PageHeader title="班级评议">
      <template #subtitle>评优与资助的评议批次、关联记录与材料缺项，都在这里汇总</template>
      <template #actions>
        <div class="reviews-actions">
          <el-radio-group v-if="!singleClass" v-model="viewMode" size="small">
            <el-radio-button value="rounds">按评议</el-radio-button>
            <el-radio-button v-if="!singleClass" value="classes">按班级</el-radio-button>
          </el-radio-group>
          <el-dropdown trigger="click" @command="openCreateRound">
            <el-button type="primary" size="small">新建评议</el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="honor">评优评议</el-dropdown-item>
                <el-dropdown-item command="finance">资助评议</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </template>
    </PageHeader>

    <!-- Q-7：顶部四张 KPI 卡已按用户要求删除（双端）。 -->

    <ListToolbar>
      <el-select v-if="viewMode === 'rounds'" v-model="moduleFilter" placeholder="模块" clearable size="small" style="width: 160px">
        <el-option label="全部模块" value="" />
        <el-option label="评优" value="honor" />
        <el-option label="资助" value="finance" />
      </el-select>
      <el-select v-model="termFilter" placeholder="学期" clearable size="small" style="width: 200px">
        <el-option label="全部学期" value="" />
        <el-option v-for="t in termOptions" :key="t" :label="t" :value="t" />
      </el-select>
      <el-select v-if="viewMode === 'classes'" v-model="classFilter" placeholder="班级" clearable filterable size="small" style="width: 200px">
        <el-option v-for="c in allClasses" :key="c" :label="c || '未分班'" :value="c" />
      </el-select>
    </ListToolbar>

    <!-- 按评议：P-4 长条卡片 + 左侧时间线（日期最新在最上），点击进全页 -->
    <template v-if="viewMode === 'rounds'">
      <HorizontalTimelineRail
        v-if="filteredRounds.length"
        :items="roundTimelineItems"
        v-model="selectedRailRoundId"
        aria-label="评议批次时间线"
        @activate="openRoundById"
      >
        <template #item="{ item }">
          <span class="rev-rail__date">{{ item.round.reviewDate || '未填日期' }}</span>
          <span class="rev-rail__title">{{ item.round.title || '未命名批次' }}</span>
          <span class="rev-rail__meta">
            <StatusBadge :label="moduleLabel(item.round.module)" :variant="item.round.module === 'honor' ? 'success' : 'warning'" size="small" />
            <span>{{ linkedCount(item.round.id) }} 条记录</span>
            <span>材料 {{ materialCount(item.round.id) }}</span>
          </span>
          <span v-if="materialMissing(item.round.id).length" class="rev-rail__missing">
            缺 {{ materialMissing(item.round.id).map(m => m.label).join('、') }}
          </span>
        </template>
      </HorizontalTimelineRail>
      <EmptyState v-else icon="Stamp" title="暂无评议批次" description="点击右上角「新建评议」，选择评优或资助评议" />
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

    <ReviewRoundsDrawer v-model="roundDrawerOpen" :module="roundModule" />
  </div>

</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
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
import HorizontalTimelineRail from '../components/common/HorizontalTimelineRail.vue'

const store = useAppStore()
const router = useRouter()
// S-1：班委端单班口径——不渲染「按班级」视图，只留「按评议」。
const { singleClass } = useWorkspaceCapabilities()
const ui = useViewState('reviews', { viewMode: 'rounds', moduleFilter: '', classFilter: '', termFilter: '' })
const roundDrawerOpen = ref(false)
const roundModule = ref('honor')
const selectedRailRoundId = ref('')

/** B-4：本页直接新建评优/资助评议，复用 ReviewRoundsDrawer，不新造创建逻辑。 */
function openCreateRound(module) {
  roundModule.value = module === 'finance' ? 'finance' : 'honor'
  roundDrawerOpen.value = true
}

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
const termFilter = computed({
  get: () => ui.termFilter,
  set: (v) => { ui.termFilter = v }
})

const allRounds = computed(() => roundsFor(store, {}))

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

const termOptions = computed(() => [...new Set(allRounds.value.map(r => r.term).filter(Boolean))].sort())

const filteredRounds = computed(() => {
  let list = allRounds.value
  if (ui.moduleFilter) list = list.filter(r => r.module === ui.moduleFilter)
  if (ui.termFilter) list = list.filter(r => (r.term || '') === ui.termFilter)
  return list
})
const roundTimelineItems = computed(() => filteredRounds.value.map(round => ({
  key: String(round.id || ''),
  label: round.title || '未命名批次',
  round
})))
function openRoundById(id) {
  const round = filteredRounds.value.find(r => r && r.id === id)
  if (round) openRound(round)
}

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

// P-4：点击批次直接进全页（不再打开右侧抽屉）
function openRound(round) {
  const moduleName = round.module === 'finance' ? 'finance' : 'honor'
  router.push({ name: 'ReviewRound', params: { module: moduleName, id: round.id } })
}
function openRecordPage(collection) {
  router.push({ path: collection === 'finance' ? '/finance' : '/honor' })
}

// 从详情抽屉「查看评议」跳来：?batch=<roundId> 直接定位到全页
onMounted(() => {
  const batch = String(router.currentRoute.value.query.batch || '')
  if (!batch) return
  const round = allRounds.value.find(r => r.id === batch)
  if (round) openRound(round)
})
</script>

<style scoped>
.reviews-view { max-width: 1200px; margin: 0 auto; }
.reviews-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
/* P-4：长条卡片 + 左侧时间线 */
.rev-timeline { display: flex; flex-direction: column; gap: 0; }
.rev-tl-card {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 100%;
  padding: 12px 8px 12px 26px;
  border: 0;
  border-bottom: 1px solid var(--line-2, #eee);
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.rev-tl-card::before {
  content: '';
  position: absolute;
  left: 7px;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--line, #e4e3dd);
}
.rev-tl-card:last-child::before { bottom: 50%; }
.rev-tl-dot {
  position: absolute;
  left: 2px;
  top: 18px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--accent, #1f4f7a);
  border: 2px solid var(--card, #fff);
  box-shadow: 0 0 0 1px var(--accent, #1f4f7a);
}
.rev-tl-card:hover .rev-tl__title { color: var(--accent, #1f4f7a); }
.rev-tl-body { flex: 1; min-width: 0; }
.rev-tl__top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.rev-tl__date { font-variant-numeric: tabular-nums; font-size: 12px; color: var(--text-3); }
.rev-tl__title { font-weight: 700; color: var(--text-1); }
.rev-tl__meta { margin-top: 4px; font-size: 12px; color: var(--text-3); }
.rev-tl__missing { color: var(--danger, #c0392b); }
.rev-tl-arrow { margin-left: auto; align-self: center; color: var(--text-3); font-size: 20px; }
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
