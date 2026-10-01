<template>
  <el-drawer
    :model-value="modelValue"
    size="72%"
    direction="rtl"
    :with-header="false"
    class="profile-drawer"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div v-if="!student" class="profile-empty">
      <EmptyState icon="User" title="未找到该学生" description="可能已被删除，请返回列表刷新" />
    </div>

    <div v-else class="profile">
      <!-- 头部：照片 + 身份 + 标签 -->
      <header class="profile__head">
        <AvatarChip
          :name="student.name"
          :gender="student.gender"
          :photo="photo"
          size="large"
          :show-info="false"
        />
        <div class="profile__ident">
          <div class="profile__name">
            {{ student.name }}
            <span v-if="student.gender" class="profile__gender">{{ student.gender }}</span>
          </div>
          <div class="profile__meta">
            {{ [student.studentNo, student.class, student.major].filter(Boolean).join(' · ') }}
          </div>
        </div>

        <div class="profile__tags">
          <StatusBadge :label="student.status" :variant="statusVariant" />
          <el-tag v-if="focusLevel" :type="focusVariant" size="small" effect="plain">
            {{ focusLevel }}
          </el-tag>
          <el-tag v-if="isCrisis" type="danger" size="small" effect="dark">心理危机</el-tag>
        </div>

        <div class="profile__actions">
          <el-button size="small" @click="$emit('edit', student)">编辑资料</el-button>
          <el-button size="small" text @click="$emit('update:modelValue', false)">关闭</el-button>
        </div>
      </header>

      <!-- 记录规模一览：让人一眼知道"这个学生有多少东西" -->
      <div class="profile__counts">
        <span class="profile__counts-total">共 {{ profile.totalRecords }} 条记录</span>
        <span v-for="c in countChips" :key="c.key" class="profile__count-chip">
          {{ c.label }} {{ c.value }}
        </span>
      </div>

      <el-tabs v-model="activeTab" class="profile__tabs">
        <!-- 概览 -->
        <el-tab-pane label="概览" name="overview">
          <div class="stat-grid">
            <div class="stat-grid__item">
              <div class="stat-grid__value">{{ talkCount }}</div>
              <div class="stat-grid__label">谈心谈话</div>
            </div>
            <div class="stat-grid__item">
              <div class="stat-grid__value" :class="{ 'is-warn': absentCount > 0 }">{{ absentCount }}</div>
              <div class="stat-grid__label">缺勤次数</div>
            </div>
            <div class="stat-grid__item">
              <div class="stat-grid__value">{{ avgScoreText }}</div>
              <div class="stat-grid__label">平均分</div>
            </div>
            <div class="stat-grid__item">
              <div class="stat-grid__value" :class="{ 'is-warn': profile.counts.warnhelp > 0 }">
                {{ profile.counts.warnhelp }}
              </div>
              <div class="stat-grid__label">学业预警</div>
            </div>
            <div class="stat-grid__item">
              <div class="stat-grid__value">{{ profile.counts.honor }}</div>
              <div class="stat-grid__label">荣誉奖励</div>
            </div>
            <div class="stat-grid__item">
              <div class="stat-grid__value" :class="{ 'is-danger': profile.counts.discipline > 0 }">
                {{ profile.counts.discipline }}
              </div>
              <div class="stat-grid__label">处分记录</div>
            </div>
          </div>

          <h3 class="section-title">近期动态</h3>
          <div v-if="profile.timeline.length" class="timeline">
            <div v-for="(item, i) in profile.timeline" :key="i" class="timeline__item">
              <div class="timeline__date">{{ item.date }}</div>
              <div class="timeline__body">
                <span class="timeline__kind">{{ item.sectionLabel }}</span>
                <span class="timeline__title">{{ item.title }}</span>
                <span v-if="item.text" class="timeline__text">{{ item.text }}</span>
              </div>
            </div>
          </div>
          <EmptyState v-else icon="Clock" title="暂无带日期的记录" />
        </el-tab-pane>

        <!-- 基础信息 -->
        <el-tab-pane label="基础信息" name="basics">
          <h3 class="section-title">学籍信息</h3>
          <el-descriptions v-if="profile.basics.length" :column="2" border size="small">
            <el-descriptions-item v-for="p in profile.basics" :key="p.label" :label="p.label">
              {{ p.value }}
            </el-descriptions-item>
          </el-descriptions>
          <EmptyState v-else icon="Document" title="暂无基础信息" />

          <h3 class="section-title">户籍与住址</h3>
          <el-descriptions v-if="profile.household.length" :column="2" border size="small">
            <el-descriptions-item v-for="p in profile.household" :key="p.label" :label="p.label">
              {{ p.value }}
            </el-descriptions-item>
          </el-descriptions>
          <EmptyState v-else icon="Location" title="暂无户籍信息" description="可在「编辑资料」里补充户口所在地与户口性质" />

          <h3 class="section-title">联系方式</h3>
          <el-descriptions v-if="profile.contact.length" :column="2" border size="small">
            <el-descriptions-item v-for="p in profile.contact" :key="p.label" :label="p.label">
              {{ p.value }}
            </el-descriptions-item>
          </el-descriptions>
          <EmptyState v-else icon="Phone" title="暂无联系方式" />

          <template v-if="student.notes">
            <h3 class="section-title">备注</h3>
            <p class="profile__notes">{{ student.notes }}</p>
          </template>
        </el-tab-pane>

        <!-- 成绩 -->
        <el-tab-pane label="成绩" name="scores">
          <div class="stat-grid">
            <div class="stat-grid__item">
              <div class="stat-grid__value">{{ avgScoreText }}</div>
              <div class="stat-grid__label">平均分</div>
            </div>
            <div class="stat-grid__item">
              <div class="stat-grid__value">{{ profile.academics.summary.passRate }}%</div>
              <div class="stat-grid__label">及格率</div>
            </div>
            <div class="stat-grid__item">
              <div class="stat-grid__value">{{ profile.academics.summary.excellentRate }}%</div>
              <div class="stat-grid__label">优秀率</div>
            </div>
            <div class="stat-grid__item">
              <div class="stat-grid__value" :class="{ 'is-danger': profile.academics.summary.failingCount > 0 }">
                {{ profile.academics.summary.failingCount }}
              </div>
              <div class="stat-grid__label">不及格</div>
            </div>
          </div>

          <div v-if="profile.academics.scores.length" class="score-list">
            <div v-for="s in profile.academics.scores" :key="s.id || `${s.subject}-${s.date}`" class="score-row">
              <span class="score-row__subject">{{ s.subject || s.course || '未知科目' }}</span>
              <span class="score-row__exam">{{ s.examName || '' }}</span>
              <span class="score-row__date">{{ s.date || '' }}</span>
              <span class="score-row__value" :class="scoreClass(s)">{{ scoreText(s) }}</span>
            </div>
          </div>
          <EmptyState v-else icon="DataLine" title="暂无成绩记录" />

          <div v-if="profile.academics.classRank || profile.academics.credits" class="academic-extra">
            <span v-if="profile.academics.classRank">班级排名：{{ profile.academics.classRank }}</span>
            <span v-if="profile.academics.credits">已修学分：{{ profile.academics.credits }}</span>
            <span v-if="profile.academics.academicScore">学业成绩：{{ profile.academics.academicScore }}</span>
          </div>
        </el-tab-pane>

        <!-- 其余页签共用一套记录渲染，由 RECORD_SECTIONS 驱动 -->
        <el-tab-pane
          v-for="tab in recordTabs"
          :key="tab.name"
          :label="tab.label"
          :name="tab.name"
        >
          <template v-for="section in sectionsOfTab(tab.name)" :key="section.key">
            <h3 class="section-title">
              {{ section.label }}
              <span class="section-title__count">{{ profile.counts[section.key] || 0 }}</span>
            </h3>

            <div v-if="recordsOf(section).length" class="rec-list">
              <div v-for="(record, i) in recordsOf(section)" :key="record.id || i" class="rec">
                <div class="rec__head">
                  <span class="rec__date">{{ recordDate(record, section.dateKeys) || '无日期' }}</span>
                  <span class="rec__title">{{ section.title(record) }}</span>
                  <StatusBadge
                    v-if="tagOf(section, record)"
                    :label="tagOf(section, record).label"
                    :variant="tagOf(section, record).variant"
                    size="small"
                  />
                </div>
                <div v-if="visibleFields(section, record).length" class="rec__fields">
                  <div v-for="field in visibleFields(section, record)" :key="field.label" class="rec__field">
                    <span class="rec__label">{{ field.label }}</span>
                    <span class="rec__value">{{ field.text }}</span>
                  </div>
                </div>
              </div>
            </div>
            <EmptyState v-else icon="Files" :title="`暂无${section.label}记录`" />
          </template>
        </el-tab-pane>
      </el-tabs>
    </div>
  </el-drawer>
</template>

<script setup>
/**
 * 学生全息档案抽屉。
 *
 * 用抽屉而不是新路由：不改变 route.path，侧边栏高亮和面包屑都不受影响，
 * 从列表点开、关掉、再点下一个，全程停在原来的筛选结果上。
 *
 * 聚合全部交给 utils/studentProfile.js 的纯函数 —— 这里只负责排版。
 */
import { ref, computed, watch } from 'vue'
import { useAppStore } from '../../stores/appStore'
import {
  buildStudentProfile,
  sectionsOfTab,
  getStudentPhoto,
  matchByStudent,
  recordDate,
  PROFILE_TABS,
  RECORD_SECTIONS
} from '../../utils/studentProfile'
import AvatarChip from '../input/AvatarChip.vue'
import StatusBadge from '../data-display/StatusBadge.vue'
import EmptyState from '../feedback/EmptyState.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  studentId: { type: String, default: '' }
})

defineEmits(['update:modelValue', 'edit'])

const store = useAppStore()
const activeTab = ref('overview')

// 除「概览 / 基础信息 / 成绩」外，其余页签都由记录域驱动
const RECORD_TAB_NAMES = ['care', 'awards', 'growth', 'life']
const recordTabs = PROFILE_TABS.filter(t => RECORD_TAB_NAMES.includes(t.name))

const student = computed(() => (store.students || []).find(s => s.id === props.studentId) || null)
const profile = computed(() => buildStudentProfile(student.value, store))
const photo = computed(() => getStudentPhoto(student.value))

// 每次换人回到第一个页签，否则点开第二个学生会停在上一个看的那一页
watch(() => props.studentId, () => { activeTab.value = 'overview' })

const statusVariant = computed(() => {
  const status = student.value?.status
  if (status === '在读') return 'success'
  if (status === '休学') return 'warning'
  if (status === '毕业') return 'info'
  if (status === '退学') return 'danger'
  return 'default'
})

const focusRecord = computed(() => {
  if (!student.value) return null
  return (store.focus || []).find(f => matchByStudent(f, student.value)) || null
})

const focusLevel = computed(() => focusRecord.value?.level || '')
const focusVariant = computed(() => {
  const level = focusLevel.value
  if (level === 'L1') return 'danger'
  if (level === 'L2') return 'warning'
  return 'info'
})

const isCrisis = computed(() => {
  if (!student.value) return false
  return (store.psych || []).some(p => {
    if (!matchByStudent(p, student.value)) return false
    // 两套 schema：演示数据 level='危机'，表单写 riskLevel='高危'
    const level = p.level || p.riskLevel
    return (level === '危机' || level === '高危') && !p.relieved
  })
})

const talkCount = computed(() => profile.value.counts.talks || 0)

const absentCount = computed(() =>
  (profile.value.records.attendance || []).filter(a => a.status === '缺勤').length
)

const avgScoreText = computed(() => {
  const avg = profile.value.academics.summary.avg
  return avg === null ? '-' : avg.toFixed(1)
})

// 概览页顶部的小计数条：只显示有内容的域，避免一排 "0"。
// 成绩不在 RECORD_SECTIONS 里（它有自己的页签和统计口径），但 buildStudentProfile
// 的 totalRecords 是**把它算进去**的 —— 少了这一片，旁边的"共 N 条记录"就比
// 各片之和多出一截，用户一数就发现对不上。
const countChips = computed(() => {
  const chips = RECORD_SECTIONS
    .map(section => ({ key: section.key, label: section.label, value: profile.value.counts[section.key] || 0 }))
  const scoreChip = { key: 'scores', label: '成绩', value: profile.value.academics.scores.length }
  // 插在考勤之后：先"人"后"课"，与概览统计里的顺序一致
  const at = chips.findIndex(chip => chip.key === 'attendance') + 1
  chips.splice(at, 0, scoreChip)
  return chips.filter(chip => chip.value > 0)
})

function recordsOf(section) {
  return profile.value.records[section.key] || []
}

function tagOf(section, record) {
  return section.tag ? section.tag(record) : null
}

/** 只渲染真正有值的字段 —— 不显示一排"内容：（空）"。 */
function visibleFields(section, record) {
  return section.fields
    .map(field => ({ label: field.label, text: field.get(record) }))
    .filter(item => item.text !== '' && item.text !== undefined && item.text !== null)
}

function scoreText(record) {
  const score = parseFloat(record.score)
  if (!Number.isFinite(score)) return '-'
  const full = parseFloat(record.fullScore ?? record.full_score) || 100
  return `${score} / ${full}`
}

function scoreClass(record) {
  const score = parseFloat(record.score)
  const full = parseFloat(record.fullScore ?? record.full_score) || 100
  if (!Number.isFinite(score)) return ''
  const rate = score / full
  if (rate < 0.6) return 'is-danger'
  if (rate >= 0.85) return 'is-good'
  return ''
}
</script>

<style scoped>
.profile-empty { padding: 40px 0; }

.profile { padding: 0 4px 24px; }

/* 头部 */
.profile__head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line-2);
  flex-wrap: wrap;
}

.profile__ident { flex: 1; min-width: 180px; }

.profile__name {
  font-size: 20px;
  font-weight: 700;
  color: var(--text-1);
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.profile__gender { font-size: 13px; font-weight: 400; color: var(--text-3); }

.profile__meta { font-size: 13px; color: var(--text-3); margin-top: 4px; }

.profile__tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

.profile__actions { display: flex; align-items: center; gap: 8px; }

/* 计数条 */
.profile__counts {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 0;
  font-size: 12px;
  color: var(--text-3);
}

.profile__counts-total { font-weight: 600; color: var(--text-2); }

.profile__count-chip {
  padding: 1px 8px;
  border-radius: var(--r-pill, 999px);
  background: var(--card-2, #fafafa);
  border: 1px solid var(--line-2);
}

/* 统计格 */
.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 10px;
  margin-bottom: 8px;
}

.stat-grid__item {
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 10px);
  background: var(--card, #fff);
  text-align: center;
}

.stat-grid__value { font-size: 20px; font-weight: 700; color: var(--text-1); }
.stat-grid__label { font-size: 12px; color: var(--text-3); margin-top: 2px; }

.is-warn { color: var(--warn-ink, #8a5d0a); }
.is-danger { color: var(--danger-ink, #b33431); }
.is-good { color: var(--success-ink, #0b7a51); }

/* 小节标题 */
.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  margin: 20px 0 10px;
}

.section-title__count {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-3);
  background: var(--card-2, #fafafa);
  border-radius: var(--r-pill, 999px);
  padding: 0 8px;
}

/* 时间线 */
.timeline { display: flex; flex-direction: column; }

.timeline__item {
  display: flex;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--line-2);
}

.timeline__date { font-size: 12px; color: var(--text-3); width: 88px; flex-shrink: 0; }

.timeline__body { display: flex; gap: 8px; flex-wrap: wrap; align-items: baseline; }

.timeline__kind {
  font-size: 11px;
  color: var(--text-2);
  background: var(--accent-soft, rgba(107,138,255,0.12));
  border-radius: var(--r-pill, 999px);
  padding: 0 8px;
}

.timeline__title { font-size: 13px; color: var(--text-1); font-weight: 500; }
.timeline__text { font-size: 12px; color: var(--text-3); }

/* 记录列表 */
.rec-list { display: flex; flex-direction: column; gap: 8px; }

.rec {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 10px);
  background: var(--card, #fff);
}

.rec__head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.rec__date { font-size: 12px; color: var(--text-3); width: 88px; flex-shrink: 0; }
.rec__title { font-size: 13px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 80px; }

.rec__fields {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 2px 16px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--line-2);
}

.rec__field { display: flex; gap: 8px; font-size: 12px; line-height: 1.7; }

.rec__label { color: var(--text-mute); flex-shrink: 0; min-width: 60px; }
.rec__value { color: var(--text-2); word-break: break-all; }

/* 成绩 */
.score-list { display: flex; flex-direction: column; }

.score-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--line-2);
  font-size: 13px;
}

.score-row__subject { font-weight: 500; color: var(--text-1); width: 110px; flex-shrink: 0; }
.score-row__exam { color: var(--text-3); flex: 1; font-size: 12px; }
.score-row__date { color: var(--text-mute); font-size: 12px; width: 88px; }
.score-row__value { font-weight: 600; color: var(--text-1); width: 90px; text-align: right; }
/* 不及格要一眼看得出来：列表里 48/100 和 93/100 长得一样的话，
   "不及格 1" 这个统计数字指向哪一行就得自己去数 */
.score-row__value.is-danger { color: var(--danger-ink); }
.score-row__value.is-good { color: var(--success-ink); }

.academic-extra {
  display: flex;
  gap: 20px;
  margin-top: 12px;
  font-size: 13px;
  color: var(--text-2);
}

.profile__notes {
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.7;
  white-space: pre-wrap;
  margin: 0;
}
</style>
