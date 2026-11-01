<!-- ProfileTabPane：画像页签（B-2 拆出）。纯展示层——所有数据由抽屉编排后传入，
     交互经事件回抛（跳模块/跳栏目/跑规则动作/时间线跳转）。 -->
<script setup>
import { computed } from 'vue'
import StudentProfileRiskRadar from './StudentProfileRiskRadar.vue'
import StudentProfileRiskAlerts from './StudentProfileRiskAlerts.vue'
import StudentProfileActions from './StudentProfileActions.vue'
import TimelineFilterBar from './TimelineFilterBar.vue'
import TimelineView from './TimelineView.vue'
import EmptyState from '../feedback/EmptyState.vue'

const props = defineProps({
  student: { type: Object, default: null },
  profileTags: { type: Array, default: () => [] },
  metrics: { type: Array, default: () => [] },
  moduleSummaries: { type: Array, default: () => [] },
  radar: { type: Object, default: null },
  radarShape: { type: Object, default: () => ({}) },
  alertRankEntry: { type: Object, default: null },
  comboAlerts: { type: Array, default: () => [] },
  ruleHitAlerts: { type: Array, default: () => [] },
  ruleActions: { type: Array, default: () => [] },
  nextActions: { type: Array, default: () => [] },
  recentTimeline: { type: Array, default: () => [] },
  trajectoryFiltered: { type: Array, default: () => [] },
  visibleTimelineCount: { type: Number, default: 0 },
  hasTimelineFilter: { type: Boolean, default: false },
  module: { type: String, default: '' },
  range: { type: String, default: 'all' },
  view: { type: String, default: 'recent' },
  visible: { type: Boolean, default: true },
  tabLabelOfSection: { type: Function, default: () => String }
})
const emit = defineEmits(['jump-module', 'jump-section', 'run-rule-action', 'timeline-jump', 'update:module', 'update:range', 'update:view'])

function onJumpModule(key) { emit('jump-module', key) }
function onJumpSection(section, recordId) { emit('jump-section', section, recordId) }
function onRuleAction(payload) { emit('run-rule-action', payload) }
function onTimelineJump(event) { emit('timeline-jump', event) }

const moduleProxy = computed({
  get: () => props.module,
  set: (v) => emit('update:module', v)
})
const rangeProxy = computed({
  get: () => props.range,
  set: (v) => emit('update:range', v)
})
const viewProxy = computed({
  get: () => props.view,
  set: (v) => emit('update:view', v)
})
</script>
<template>
        <el-tab-pane v-if="visible" label="画像" name="profile">
          <!-- 画像按「事实 → 风险 → 行动」三段组织：先看人，再看风险，最后处理。 -->
          <section class="pf-block" aria-labelledby="pf-facts">
            <div class="pf-block__head">
              <span id="pf-facts" class="pf-block__label">事实</span>
              <span class="pf-block__hint">身份、资料与记录规模</span>
            </div>

            <!-- 身份 + 核心标签（复用 P14 的标签机制，与列表页是同一批标签） -->
            <div class="pf-ident">
              <div class="pf-ident__main">
                <span class="pf-ident__name">{{ student.name }}</span>
                <span class="pf-ident__meta">
                  {{ [student.studentNo, student.class, student.major].filter(Boolean).join(' · ') }}
                </span>
              </div>
              <div class="pf-ident__tags">
                <el-tag v-for="t in profileTags" :key="t.key" :type="t.type" size="small" effect="light">
                  {{ t.label }}
                </el-tag>
                <span v-if="!profileTags.length" class="pf-ident__notag">暂无自动标签</span>
              </div>
            </div>

            <!-- 六宫格指标卡 -->
            <div class="pf-grid">
              <div
                v-for="m in metrics"
                :key="m.key"
                class="pf-card"
                :class="`is-${m.tone}`"
              >
                <div class="pf-card__label">{{ m.label }}</div>
                <div class="pf-card__value">
                  {{ m.value }}<em v-if="m.unit" class="pf-card__unit">{{ m.unit }}</em>
                </div>
                <div class="pf-card__note">{{ m.note }}</div>
              </div>
            </div>

            <!-- 四个记录模块：最近一条、待跟进、资料缺口，一眼知道哪块需要补 -->
            <div class="pf-modules" aria-label="记录模块概览">
              <button
                v-for="m in moduleSummaries"
                :key="m.key"
                type="button"
                class="pf-module"
                @click="onJumpModule(m.key)"
              >
                <span class="pf-module__head">
                  <span class="pf-module__label">{{ m.label }}</span>
                  <span class="pf-module__count">{{ m.count }} 条</span>
                </span>
                <span class="pf-module__latest">
                  {{ m.latest ? `${m.latest.date || '无日期'} · ${m.latest.title}` : '暂无记录' }}
                </span>
                <span class="pf-module__state">
                  <span v-if="m.pending" class="is-pending">待跟进 {{ m.pending }}</span>
                  <span v-else-if="m.gap" class="is-gap">{{ m.gap }}</span>
                  <span v-else class="is-ok">暂无待跟进</span>
                </span>
              </button>
            </div>
          </section>

          <section class="pf-block" aria-labelledby="pf-risks">
            <div class="pf-block__head">
              <span id="pf-risks" class="pf-block__label">风险</span>
              <span class="pf-block__hint">五维依据与综合等级</span>
            </div>

            <h3 class="section-title">
              风险雷达
              <span class="section-title__count">1 分最低 · 5 分最高</span>
            </h3>
            <StudentProfileRiskRadar :radar="radar" :radar-shape="radarShape" />

            <StudentProfileRiskAlerts
              :alert-rank-entry="alertRankEntry"
              :combo-alerts="comboAlerts"
              :rule-hit-alerts="ruleHitAlerts"
            />
          </section>

          <section class="pf-block" aria-labelledby="pf-actions">
            <div class="pf-block__head">
              <span id="pf-actions" class="pf-block__label">行动</span>
              <span class="pf-block__hint">先处理风险，再补资料</span>
            </div>
            <StudentProfileActions
              :rule-actions="ruleActions"
              :next-actions="nextActions"
              @run-rule-action="onRuleAction"
              @jump-section="onJumpSection"
            />

            <!-- 近期动态 / 完整轨迹：模块 + 时间范围对两种视图同时生效。 -->
            <TimelineFilterBar
              v-model:module="moduleProxy"
              v-model:range="rangeProxy"
              :count="visibleTimelineCount"
            />
            <div class="profile-view-switch">
              <button
                type="button"
                class="pv-chip"
                :class="{ 'pv-chip--on': viewProxy === 'recent' }"
                @click="viewProxy = 'recent'"
              >近期动态</button>
              <button
                type="button"
                class="pv-chip"
                :class="{ 'pv-chip--on': viewProxy === 'trace' }"
                @click="viewProxy = 'trace'"
              >完整轨迹</button>
            </div>

            <template v-if="viewProxy === 'recent'">
              <div v-if="recentTimeline.length" class="timeline">
                <div
                  v-for="(item, i) in recentTimeline.slice(0, 10)"
                  :key="item.recordId || i"
                  v-activate
                  class="timeline__item timeline__item--jump"
                  :title="`跳到「${tabLabelOfSection(item.section)}」并定位`"
                  @click="onJumpSection(item.section, item.recordId)"
                >
                  <div class="timeline__date">{{ item.date }}</div>
                  <div class="timeline__body">
                    <span class="timeline__kind">{{ item.sectionLabel }}</span>
                    <span class="timeline__title">{{ item.title }}</span>
                    <span v-if="item.text" class="timeline__text">{{ item.text }}</span>
                  </div>
                  <span class="timeline__go">查看</span>
                </div>
              </div>
              <EmptyState
                v-else
                icon="Clock"
                :title="hasTimelineFilter ? '当前筛选下没有记录' : '暂无带日期的记录'"
              />
            </template>

            <template v-else>
              <TimelineView :events="trajectoryFiltered" @jump="onTimelineJump" />
            </template>
          </section>
        </el-tab-pane>
</template>

<style scoped>
.timeline { display: flex; flex-direction: column; }

.timeline__item {
  display: flex;
  gap: var(--sp-3);
  padding: var(--sp-2) 0;
  border-bottom: 1px dashed var(--line-2);
}

.timeline__date { font-size: var(--fs-2xs); color: var(--text-3); width: 88px; flex-shrink: 0; }

.timeline__body { display: flex; gap: var(--sp-2); flex-wrap: wrap; align-items: baseline; }

.timeline__kind {
  font-size: 11px;
  color: var(--text-2);
  background: var(--accent-soft, rgba(107,138,255,0.12));
  border-radius: var(--r-pill, 999px);
  padding: 0 var(--sp-2);
}

.timeline__title { font-size: var(--fs-sm); color: var(--text-1); font-weight: 500; }
.timeline__text { font-size: var(--fs-2xs); color: var(--text-3); }

/* 画像页里那几条可以点着跳页签（概览页的那份是只读的，所以用修饰类区分） */
.timeline__item--jump {
  cursor: pointer;
  border-radius: var(--r-sm, 10px);
  padding-left: 6px;
  padding-right: 6px;
}
.timeline__item--jump:hover,
.timeline__item--jump:focus-visible { background: var(--card-2, #f7f8fa); outline: none; }
.timeline__item--jump:focus-visible { box-shadow: inset 0 0 0 2px var(--accent-soft, rgba(107,138,255,0.3)); }
.timeline__go {
  margin-left: auto;
  align-self: center;
  flex-shrink: 0;
  font-size: var(--fs-2xs);
  color: var(--accent, #6b8aff);
  opacity: 0.55;
}
.timeline__item--jump:hover .timeline__go,
.timeline__item--jump:focus-visible .timeline__go { opacity: 1; }

/* ===== 画像页（批次三 3B） ===== */

.pf-block { padding: var(--sp-2) 0 var(--sp-1); }
.pf-block + .pf-block {
  margin-top: 10px;
  padding-top: 16px;
  border-top: 1px solid var(--line-2);
}
.pf-block__head {
  display: flex;
  align-items: baseline;
  gap: var(--sp-2);
  margin-bottom: 10px;
}
.pf-block__label {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: .08em;
  color: var(--text-2);
}
.pf-block__label::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent, #6b8aff);
}
.pf-block__hint { font-size: var(--fs-2xs); color: var(--text-mute); }

.pf-ident {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.pf-ident__name { font-size: var(--fs-h3); font-weight: 700; color: var(--text-1); margin-right: 8px; }
.pf-ident__meta { font-size: var(--fs-2xs); color: var(--text-3); }
.pf-ident__tags { display: flex; gap: var(--sp-2); flex-wrap: wrap; }
.pf-ident__notag { font-size: var(--fs-2xs); color: var(--text-3); }

.pf-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
  margin-bottom: 4px;
}
.pf-modules {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sp-2);
  margin-top: var(--sp-3);
}
.pf-module {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--card, #fff);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color .15s ease, background .15s ease;
}
.pf-module:hover { border-color: var(--accent); background: var(--card-2, #f8f9fc); }
.pf-module:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.pf-module__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--sp-2);
}
.pf-module__label { font-size: var(--fs-sm); font-weight: 600; color: var(--text-1); }
.pf-module__count { font-size: var(--fs-2xs); color: var(--text-mute); font-variant-numeric: tabular-nums; }
.pf-module__latest {
  overflow: hidden;
  color: var(--text-3);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf-module__state { font-size: var(--fs-2xs); }
.pf-module__state .is-pending { color: var(--warn-ink, #8a5d0a); }
.pf-module__state .is-gap { color: var(--text-mute); }
.pf-module__state .is-ok { color: var(--success-ink, #0b7a51); }

@media (max-width: 720px) {
  .pf-modules { grid-template-columns: 1fr; }
}
.pf-card {
  padding: var(--sp-3);
  /* 左边那条色条是全卡唯一的"语气"：颜色不重复表达，正文一律用中性色 */
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-2);
  border-radius: var(--r-sm, 10px);
  background: var(--card, #fff);
}
.pf-card__label { font-size: var(--fs-2xs); color: var(--text-3); }
.pf-card__value {
  font-size: 18px;
  font-weight: 700;
  color: var(--text-1);
  line-height: 1.35;
  word-break: break-all;
}
.pf-card__unit { font-size: var(--fs-2xs); font-weight: 500; color: var(--text-3); margin-left: 2px; font-style: normal; }
.pf-card__note { font-size: var(--fs-2xs); color: var(--text-2); margin-top: 2px; }
.pf-card.is-ok { border-left-color: var(--success-ink, #0b7a51); }
.pf-card.is-watch { border-left-color: var(--warn-ink, #8a5d0a); }
.pf-card.is-risk { border-left-color: var(--danger-ink, #b33431); }
.pf-card.is-risk .pf-card__value { color: var(--danger-ink, #b33431); }
.pf-card.is-watch .pf-card__value { color: var(--warn-ink, #8a5d0a); }
</style>
