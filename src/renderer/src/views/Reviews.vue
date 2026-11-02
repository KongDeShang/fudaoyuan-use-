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
      <section v-if="filteredRounds.length" class="review-board" aria-labelledby="review-timeline-title">
        <div class="review-board__head">
          <div>
            <span class="review-board__eyebrow">REVIEW LEDGER · {{ termFilter || '全部学期' }}</span>
            <h2 id="review-timeline-title">评议时间轴</h2>
            <p>按评议日期倒序排列，点击批次进入完整评议页。</p>
          </div>
          <div class="review-board__summary" aria-label="当前筛选范围">
            <span><b>{{ filteredRounds.length }}</b> 个批次</span>
            <span><b>{{ filteredLinkedTotal }}</b> 条关联</span>
            <span :class="{ 'is-warn': filteredMissingTotal > 0 }"><b>{{ filteredMissingTotal }}</b> 项待补</span>
          </div>
        </div>

        <ol class="review-timeline review-timeline--vertical" aria-label="评议批次时间线">
          <li v-for="(round, index) in filteredRounds" :key="round.id" class="review-timeline__item">
            <span class="review-timeline__stamp" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
            <button type="button" class="review-timeline-card" @click="openRound(round)">
              <span class="review-timeline-card__date">
                <time>{{ round.reviewDate || '未填日期' }}</time>
                <span>{{ round.term || '学期未填写' }}</span>
              </span>
              <span class="review-timeline-card__main">
                <span class="review-timeline-card__top">
                  <StatusBadge :label="moduleLabel(round.module)" :variant="round.module === 'honor' ? 'success' : 'warning'" size="small" />
                  <span v-if="index === 0" class="review-timeline-card__latest">最新</span>
                </span>
                <strong>{{ round.title || '未命名批次' }}</strong>
                <small>点击进入评议详情，查看参与学生、材料与结论</small>
              </span>
              <span class="review-timeline-card__side">
                <span class="review-timeline-card__metrics">
                  <span><b>{{ linkedCount(round.id) }}</b> 条关联记录</span>
                  <span><b>{{ materialCount(round.id) }}</b> 份材料</span>
                </span>
                <span v-if="materialMissing(round.id).length" class="review-timeline-card__missing">
                  待补：{{ materialMissing(round.id).map(m => m.label).join('、') }}
                </span>
                <span v-else class="review-timeline-card__complete">材料齐全</span>
              </span>
              <span class="review-timeline-card__arrow" aria-hidden="true">→</span>
            </button>
          </li>
        </ol>

        <div class="review-board__foot">
          <span>最近评议在前</span>
          <span v-if="filteredMissingTotal">有 {{ filteredMissingTotal }} 项材料待补充</span>
          <span v-else>当前范围材料齐全</span>
        </div>
      </section>
      <EmptyState v-else icon="Stamp" title="暂无评议批次" description="点击右上角「新建评议」，选择评优或资助评议" />

      <section v-if="unassigned.length" class="review-followup" aria-labelledby="review-followup-title">
        <div class="review-followup__copy">
          <span class="review-followup__eyebrow">NEXT TO ORGANIZE</span>
          <h2 id="review-followup-title"><b>{{ unassigned.length }}</b> 条记录尚未关联评议</h2>
          <p>荣誉和资助记录已经存在，补上所属评议批次后，会自动回到上方时间线。</p>
        </div>
        <div class="review-followup__actions">
          <button v-if="unassignedHonorCount" type="button" @click="openRecordPage('honor')">
            <span>查看评优记录</span><b>{{ unassignedHonorCount }}</b>
          </button>
          <button v-if="unassignedFinanceCount" type="button" @click="openRecordPage('finance')">
            <span>查看资助记录</span><b>{{ unassignedFinanceCount }}</b>
          </button>
        </div>
      </section>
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

    <ReviewRoundsDrawer v-model="roundDrawerOpen" :module="roundModule" :className="reviewsClassName" />
  </div>

</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import { useViewState } from '../utils/useViewState'
import { useWorkspaceCapabilities, cadreWorkspaceClassName } from '../utils/workspaceContext'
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
// F：班委端把绑定班名传给评议抽屉（新批次自动带班级上下文）。
const reviewsClassName = computed(() => (singleClass ? cadreWorkspaceClassName(store.settings) : ''))
const ui = useViewState('reviews', { viewMode: 'rounds', moduleFilter: '', classFilter: '', termFilter: '' })
const roundDrawerOpen = ref(false)
const roundModule = ref('honor')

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
  return [...list].sort((a, b) => String(b.reviewDate || '').localeCompare(String(a.reviewDate || '')))
})
const filteredLinkedTotal = computed(() => filteredRounds.value.reduce((sum, round) => sum + linkedCount(round.id), 0))
const filteredMissingTotal = computed(() => filteredRounds.value.reduce((sum, round) => sum + materialMissing(round.id).length, 0))
const unassignedHonorCount = computed(() => unassigned.value.filter(r => r._collection === 'honor').length)
const unassignedFinanceCount = computed(() => unassigned.value.filter(r => r._collection === 'finance').length)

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
.reviews-view { max-width: var(--content-max-wide); margin: 0 auto; }
.reviews-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.review-board {
  position: relative;
  padding: 28px 30px 18px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background:
    radial-gradient(620px 260px at 4% -12%, var(--accent-soft), transparent 66%),
    linear-gradient(180deg, var(--card), var(--card-2));
  box-shadow: var(--sh-sm);
  overflow: hidden;
}
.review-board::after {
  position: absolute;
  top: -44px;
  right: 24px;
  color: var(--accent-soft);
  content: '评议';
  font-size: 126px;
  font-weight: 800;
  letter-spacing: -.08em;
  line-height: 1;
  pointer-events: none;
}
.review-board__head {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 18px;
}
.review-board__eyebrow {
  color: var(--accent-ink);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: .12em;
}
.review-board__head h2 {
  margin: 7px 0 4px;
  color: var(--text-1);
  font-size: clamp(22px, 2.4vw, 30px);
  font-weight: var(--weight-bd);
  letter-spacing: -.035em;
}
.review-board__head p {
  color: var(--text-3);
  font-size: var(--fs-sm);
}
.review-board__summary {
  display: flex;
  align-items: center;
  gap: 16px;
  color: var(--text-3);
  font-size: var(--fs-2xs);
  white-space: nowrap;
}
.review-board__summary span + span { padding-left: 16px; border-left: 1px solid var(--line); }
.review-board__summary b {
  margin-right: 3px;
  color: var(--text-1);
  font-family: var(--font-mono);
  font-size: var(--fs-sm);
}
.review-board__summary .is-warn b,
.review-timeline-card__missing { color: var(--danger-ink); }
.review-board__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-top: 8px;
  color: var(--text-mute);
  font-size: var(--fs-2xs);
}
.review-timeline {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.review-timeline__item {
  position: relative;
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 14px;
  padding-left: 2px;
}
.review-timeline__item:not(:last-child)::before {
  position: absolute;
  top: 34px;
  bottom: -18px;
  left: 20px;
  width: 2px;
  border-radius: 2px;
  background: linear-gradient(180deg, var(--accent-line), var(--line));
  content: '';
}
.review-timeline__stamp {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  align-self: start;
  width: 40px;
  height: 40px;
  border: 1px solid var(--accent-line);
  border-radius: 50%;
  background: var(--card);
  box-shadow: 0 0 0 5px var(--card);
  color: var(--accent-ink);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  font-weight: var(--weight-bd);
}
.review-timeline__item:first-child .review-timeline__stamp {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
}
.review-timeline-card {
  display: grid;
  grid-template-columns: 118px minmax(0, 1fr) minmax(180px, 220px) 20px;
  align-items: center;
  gap: 22px;
  width: 100%;
  padding: 19px 20px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
  box-shadow: var(--sh-xs);
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;
  transition: transform var(--dur) var(--ease), border-color var(--dur) var(--ease), box-shadow var(--dur) var(--ease);
}
.review-timeline-card:hover {
  transform: translateX(4px);
  border-color: var(--accent-line);
  box-shadow: var(--sh-sm);
}
.review-timeline-card__date {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-right: 18px;
  border-right: 1px solid var(--line-2);
}
.review-timeline-card__date time {
  color: var(--text-1);
  font-family: var(--font-mono);
  font-size: var(--fs-sm);
  font-weight: var(--weight-bd);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.review-timeline-card__date span {
  color: var(--text-3);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}
.review-timeline-card__main { min-width: 0; }
.review-timeline-card__top { display: flex; align-items: center; gap: 8px; margin-bottom: 7px; }
.review-timeline-card__latest {
  padding: 2px 7px;
  border-radius: var(--r-pill);
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 10px;
  font-weight: var(--weight-sb);
}
.review-timeline-card__main strong {
  display: block;
  overflow: hidden;
  color: var(--text-1);
  font-size: 16px;
  font-weight: var(--weight-bd);
  letter-spacing: -.02em;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.review-timeline-card__main small {
  display: block;
  margin-top: 5px;
  color: var(--text-3);
  font-size: var(--fs-2xs);
}
.review-timeline-card__side {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
  padding-left: 20px;
  border-left: 1px solid var(--line-2);
}
.review-timeline-card__metrics { display: flex; gap: 16px; color: var(--text-3); font-size: var(--fs-2xs); }
.review-timeline-card__metrics b { margin-right: 2px; color: var(--text-1); font-family: var(--font-mono); font-size: var(--fs-sm); }
.review-timeline-card__missing,
.review-timeline-card__complete {
  display: -webkit-box;
  overflow: hidden;
  font-size: var(--fs-2xs);
  line-height: 1.55;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.review-timeline-card__complete { color: var(--success-ink); }
.review-timeline-card__arrow { color: var(--text-3); font-size: 18px; transition: color var(--dur) var(--ease), transform var(--dur) var(--ease); }
.review-timeline-card:hover .review-timeline-card__arrow { color: var(--accent-ink); transform: translateX(2px); }
@media (max-width: 1150px) {
  .review-timeline-card {
    grid-template-columns: 110px minmax(0, 1fr) 18px;
    align-items: start;
    gap: 16px;
  }
  .review-timeline-card__side {
    grid-column: 2;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    padding-top: 10px;
    padding-left: 0;
    border-top: 1px solid var(--line-2);
    border-left: 0;
  }
  .review-timeline-card__missing,
  .review-timeline-card__complete {
    -webkit-line-clamp: 1;
  }
  .review-timeline-card__arrow {
    grid-column: 3;
    grid-row: 1;
    align-self: center;
  }
}
.review-followup {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 28px;
  margin-top: 18px;
  padding: 24px 26px;
  border-radius: var(--r-lg);
  background:
    radial-gradient(420px 180px at 100% 0%, color-mix(in srgb, var(--feature-accent) 28%, transparent), transparent 68%),
    linear-gradient(120deg, var(--feature-panel), var(--feature-panel-2));
  color: var(--feature-ink);
  box-shadow: var(--sh-lg);
}
.review-followup__copy { max-width: 660px; }
.review-followup__eyebrow {
  color: color-mix(in srgb, var(--feature-ink) 62%, transparent);
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  letter-spacing: .12em;
}
.review-followup h2 { margin: 7px 0 5px; font-size: 19px; letter-spacing: -.02em; }
.review-followup h2 b { color: var(--feature-accent); font-family: var(--font-mono); font-size: 23px; }
.review-followup p { color: color-mix(in srgb, var(--feature-ink) 72%, transparent); font-size: var(--fs-sm); line-height: 1.65; }
.review-followup__actions { display: flex; gap: 10px; flex: none; }
.review-followup__actions button {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 138px;
  padding: 11px 14px;
  border: 1px solid color-mix(in srgb, var(--feature-ink) 20%, transparent);
  border-radius: var(--r-sm);
  background: color-mix(in srgb, var(--feature-ink) 8%, transparent);
  color: var(--feature-ink);
  cursor: pointer;
  font: inherit;
  font-size: var(--fs-xs);
  transition: background var(--dur) var(--ease), border-color var(--dur) var(--ease);
}
.review-followup__actions button:hover { border-color: color-mix(in srgb, var(--feature-ink) 44%, transparent); background: color-mix(in srgb, var(--feature-ink) 14%, transparent); }
.review-followup__actions button b {
  margin-left: auto;
  color: var(--feature-accent);
  font-family: var(--font-mono);
}
.rev-classes { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
.rev-class { border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
.rev-class__head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.rev-class__name { font-weight: 700; color: var(--text-1); }
.rev-class__meta { font-size: 12px; color: var(--text-3); }
.rev-class-rounds { display: flex; flex-direction: column; gap: 6px; }
.rev-class-round { text-align: left; border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; cursor: pointer; display: flex; justify-content: space-between; gap: 8px; }
.rev-class-round:hover { border-color: var(--accent); }
.rev-class-round__meta { font-size: 12px; color: var(--text-3); }
.rev-class-unassigned { margin-top: 10px; }
.rev-class-unassigned__title { font-size: 12px; font-weight: 700; color: var(--warn-ink); margin-bottom: 4px; }
.rev-class-unassigned__row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; color: var(--text-1); padding: 3px 0; }
.rev-class-empty { font-size: 12px; color: var(--text-3); padding: 8px 0; }
@media (max-width: 900px) {
  .review-board { padding: 24px 20px 16px; }
  .review-board__head { align-items: flex-start; flex-direction: column; gap: 14px; }
  .review-board::after { font-size: 96px; }
  .review-followup { align-items: flex-start; flex-direction: column; }
  .review-followup__actions { width: 100%; flex-wrap: wrap; }
  .review-followup__actions button { flex: 1 1 160px; }
}
@media (max-width: 560px) {
  .review-board__summary { width: 100%; gap: 10px; justify-content: space-between; }
  .review-board__summary span + span { padding-left: 10px; }
  .review-board__foot { align-items: flex-start; flex-direction: column; gap: 4px; }
  .review-timeline__item { grid-template-columns: 32px minmax(0, 1fr); gap: 8px; }
  .review-timeline__item:not(:last-child)::before { left: 15px; }
  .review-timeline__stamp { width: 30px; height: 30px; box-shadow: 0 0 0 3px var(--card); font-size: 10px; }
  .review-timeline-card { grid-template-columns: minmax(0, 1fr) 18px; gap: 10px; padding: 16px; }
  .review-timeline-card__date { grid-column: 1; padding: 0 0 10px; border-right: 0; border-bottom: 1px solid var(--line-2); }
  .review-timeline-card__main { grid-column: 1; }
  .review-timeline-card__main strong { white-space: normal; }
  .review-timeline-card__side { grid-column: 1; flex-direction: column; align-items: flex-start; }
  .review-timeline-card__arrow { grid-column: 2; grid-row: 1; }
  .review-followup { padding: 21px 18px; }
  .review-followup__actions { flex-direction: column; }
  .review-followup__actions button { width: 100%; }
}
</style>
