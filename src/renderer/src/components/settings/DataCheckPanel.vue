/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="health-view" :class="{ 'health-view--compact': collapsed }">
    <!--
      收起态（批次九）：设置页里这一整块占掉一屏，而它不是天天要看的东西。
      只在 `collapsed` 时渲染这一行摘要；`/health` 那一页不传 collapsed，
      DOM 与从前逐字一致 —— prop 的默认值 false 就是这条边界。
    -->
    <div v-if="collapsed" class="health-summary">
      <span class="health-summary__ico" aria-hidden="true">🩺</span>
      <span class="health-summary__grade">{{ qualityGrade }}</span>
      <span class="health-summary__score">健康度 {{ scorePct }}</span>
      <span class="health-summary__hint">{{ summaryHint }}</span>
      <button
        type="button"
        class="health-summary__more"
        :aria-expanded="expanded ? 'true' : 'false'"
        aria-controls="health-detail"
        @click="expanded = !expanded"
      >{{ expanded ? '收起 ▴' : '查看详情 ▾' }}</button>
    </div>

    <!--
      折叠正文用 v-if 而**不是** v-show —— 这里跟 el-collapse 那几处刚好相反：
      v-show 隐藏时节点仍在 DOM 里、innerText 对不可渲染元素又回落到 textContent，
      探针那几条"收起时读不到、点开后读得到"的断言会**照常全绿而屏幕上什么都没有**
      （假绿比假红危险：假红至少有人去看）。v-if 下收起时 `.health-hero` 根本不存在，
      探针必须先点开才有东西可断言。附带好处：收起态不渲染那段 132px 的圆环与动画。
    -->
    <div v-if="!collapsed || expanded" id="health-detail">
      <div class="page-header">
        <h2 class="page-title">数据质量中心</h2>
        <div class="header-actions">
          <el-button size="small" @click="reload">
            <el-icon><Refresh /></el-icon> 重新体检
          </el-button>
          <el-button size="small" :disabled="!qualityIssues.length" @click="exportIssues">
            <el-icon><Download /></el-icon> 导出问题清单
          </el-button>
          <el-button type="primary" size="small" :disabled="!canBackfill" @click="runBackfill">
            <el-icon><MagicStick /></el-icon> 一键回填关联
          </el-button>
        </div>
      </div>

      <!-- 健康概览：仍然保留一个总分，但数字全部来自问题清单，不再另算一套 -->
      <div class="health-hero">
        <div class="health-hero__score">
          <el-progress type="dashboard" aria-label="数据健康评分" :percentage="scorePct" :width="132" :stroke-width="10">
            <template #default="{ percentage }">
              <div class="health-hero__score-in">
                <div class="health-hero__score-num">{{ percentage }}</div>
                <div class="health-hero__score-label">健康度</div>
              </div>
            </template>
          </el-progress>
        </div>
        <div class="health-hero__info">
          <div class="health-hero__grade">{{ qualityGrade }}</div>
          <div class="health-hero__desc">
            体检范围：{{ report.totalStudents }} 名学生、{{ report.scopeCount }} 个记录栏目
            <template v-if="qualitySummary.total === 0">，未发现质量问题。</template>
            <template v-else>，共发现 {{ qualitySummary.total }} 类问题。</template>
          </div>
          <div class="health-hero__stats">
            <div class="hstat">
              <div class="hstat__v">{{ report.totalStudents }}</div>
              <div class="hstat__l">学生档案</div>
            </div>
            <div class="hstat">
              <div class="hstat__v">{{ qualitySummary.total }}</div>
              <div class="hstat__l">问题类别</div>
            </div>
            <div class="hstat">
              <div class="hstat__v">{{ qualitySummary.high }}</div>
              <div class="hstat__l">高优先级</div>
            </div>
            <div class="hstat">
              <div class="hstat__v">{{ qualitySummary.affected }}</div>
              <div class="hstat__l">影响项</div>
            </div>
          </div>
        </div>
      </div>


      <!-- T3-C3：同名歧义逐条选人；无主记录给栏目入口，不再只报一个总数 -->
      <el-card
        v-if="relationPlan.ambiguousTotal || relationPlan.orphanTotal"
        shadow="never"
        class="health-card health-relations"
      >
        <template #header>
          <div class="card-head">
            <span class="card-title">关联预检</span>
            <span class="card-badge badge--warn">
              同名 {{ relationPlan.ambiguousTotal }} · 无主 {{ relationPlan.orphanTotal }}
            </span>
          </div>
        </template>
        <div v-if="ambiguousRows.length" class="relation-list">
          <div class="relation-list__title">同名记录：按学生选择后绑定</div>
          <div v-for="a in ambiguousRows" :key="ambiguityKey(a)" class="relation-row">
            <span class="relation-row__label">
              {{ collectionLabel(a.collection) }} · {{ a.name }} · 记录 {{ a.recordId }}
            </span>
            <el-select
              :model-value="choiceFor(a)"
              size="small"
              filterable
              placeholder="选择同名中的学生"
              style="width: 220px"
              @update:model-value="v => ambiguousChoices[ambiguityKey(a)] = v"
            >
              <el-option
                v-for="s in candidatesForName(a.name)"
                :key="s.id"
                :label="s.name + (s.class ? ' · ' + s.class : '')"
                :value="String(s.id)"
              />
            </el-select>
            <el-button size="small" type="primary" plain @click="bindAmbiguous(a)">绑定</el-button>
          </div>
          <div v-if="relationPlan.ambiguousTotal > ambiguousRows.length" class="relation-hint">
            仅列前 {{ ambiguousRows.length }} 条；其余 {{ relationPlan.ambiguousTotal - ambiguousRows.length }} 条见“导出问题清单”。
          </div>
        </div>
        <div v-if="relationPlan.orphanTotal" class="relation-orphans">
          <span>无主记录 {{ relationPlan.orphanTotal }} 条：姓名找不到对应学生，需到栏目里核对。</span>
          <el-button v-if="firstOrphan" size="small" text @click="goCollection(firstOrphan)">去处理</el-button>
        </div>
      </el-card>

      <!-- 质量概览 -->
      <div v-if="qualityIssues.length" class="quality-overview" aria-label="问题严重度汇总">
        <span class="quality-overview__total">共 {{ qualitySummary.total }} 类问题</span>
        <span class="quality-overview__item is-high">高 {{ qualitySummary.high }}</span>
        <span class="quality-overview__item is-medium">中 {{ qualitySummary.medium }}</span>
        <span class="quality-overview__item is-low">低 {{ qualitySummary.low }}</span>
        <span class="quality-overview__hint">默认只展示；安全修复会先确认，重复学生/字段冲突首版不自动合并或覆盖。</span>
      </div>

      <el-card v-if="qualityIssues.length" shadow="never" class="health-card">
        <template #header>
          <div class="card-head">
            <span class="card-title">问题清单</span>
            <span class="card-badge badge--warn">{{ qualityIssues.length }} 类待处理</span>
          </div>
        </template>
        <div class="quality-list">
          <article
            v-for="issue in qualityIssues"
            :key="issue.key"
            class="quality-issue"
            :class="`is-${issue.severity}`"
          >
            <div class="quality-issue__head">
              <span class="quality-severity">{{ SEVERITY_LABELS[issue.severity] }}</span>
              <span class="quality-issue__title">{{ issue.label }}</span>
              <span class="quality-issue__count">{{ issue.count }} {{ issue.unit }}</span>
              <span class="quality-issue__category">{{ issue.category }}</span>
              <div class="quality-issue__actions">
                <el-button
                  v-if="issue.fixKey"
                  size="small"
                  type="primary"
                  plain
                  @click="runIssueFix(issue)"
                >安全修复</el-button>
                <el-button v-if="isDuplicateIssue(issue)" size="small" type="warning" plain @click="openMerge">合并重复</el-button>
                <el-button size="small" text @click="locateIssue(issue)">去核对</el-button>
              </div>
            </div>
            <div class="quality-issue__detail">{{ issue.impact }} · {{ issue.detail }}</div>
            <div v-if="issue.examples.length" class="quality-examples">
              <button
                v-for="(ex, i) in issue.examples"
                :key="i"
                type="button"
                class="quality-example"
                @click="goExample(ex)"
              >
                <span class="quality-example__label">{{ ex.label }}</span>
                <span v-if="ex.detail" class="quality-example__detail">{{ ex.detail }}</span>
              </button>
            </div>
            <div v-if="issue.manual" class="quality-issue__manual">
              需人工核对；首版不自动合并学生、不覆盖字段。
            </div>
          </article>
        </div>
      </el-card>

      <EmptyState
        v-else
        icon="CircleCheck"
        title="未发现质量问题"
        description="学生档案、记录关联与字段写法都在预期范围内"
      />
    </div>

    <!-- 修复结果：每一项都列出来，用户不用去日志里猜改了什么 -->
    <el-dialog v-model="mergeOpen" title="合并重复学生" width="720px">
      <p class="merge-lead">选择一个主档案。其余档案的关联记录会转到主档案，重复档案与合并前的字段会留下可撤销快照。</p>
      <div v-if="!mergeGroups.length" class="merge-empty">没有可合并的重复学生。</div>
      <div v-for="g in mergeGroups" :key="g.key" class="merge-group">
        <div class="merge-group__head">
          <span class="merge-group__label">{{ g.label }}</span>
          <span class="merge-group__count">{{ g.students.length }} 份</span>
        </div>
        <el-radio-group v-model="mergeChoices[g.key]" class="merge-group__choices">
          <el-radio v-for="student in g.students" :key="student.id" :value="student.id">
            {{ describeStudent(student) }}
          </el-radio>
        </el-radio-group>
        <div class="merge-group__foot">
          <span>保留所选档案，合并其余 {{ g.students.length - 1 }} 份。</span>
          <el-button size="small" type="primary" plain @click="confirmMerge(g)">合并</el-button>
        </div>
      </div>
    </el-dialog>

    <el-dialog v-model="repairOpen" title="修复结果" width="560px">
      <p v-if="repairResult.changed" class="repair-lead">
        已修改 {{ repairResult.changed }} 项。以下是这次变更的清单：
      </p>
      <p v-else class="repair-empty">{{ repairResult.reason || '没有可修改的内容。' }}</p>
      <ul v-if="repairResult.changes.length" class="repair-list">
        <li v-for="(change, i) in repairResult.changes.slice(0, 100)" :key="i">
          {{ changeText(change) }}
        </li>
      </ul>
      <p v-if="repairResult.changes.length > 100" class="repair-more">
        只列出前 100 项；本次共 {{ repairResult.changes.length }} 项。
      </p>
      <template #footer>
        <el-button type="primary" @click="repairOpen = false">知道了</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
// 相对路径都是 `../../`：这个文件是从 views/Health.vue 原样搬到
// components/settings/ 的，**深了一层**。复制文件时最容易漏的就是这一步，
// 而路径写错只在打包时炸（UNRESOLVED_IMPORT），单测与 dev 都可能先跑得好好的。
import { useAppStore } from '../../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { runDataHealth } from '../../utils/ai/dataHealth'
import { backfillStudentIds, bindStudentIdToRecord, planStudentIdBackfill } from '../../utils/studentDataHealth'
import {
  analyzeDataQuality,
  applyDataQualityFix,
  buildQualityCsv,
  collectionLabel,
  SEVERITY_LABELS
} from '../../utils/dataQuality'
import { logChangeTo } from '../../utils/operationLog'
import { buildStudentMergePlan, applyStudentMergePlan, duplicateStudentGroups } from '../../utils/studentMerge'
import { downloadFile } from '../../utils/studentExport'
import EmptyState from '../../components/feedback/EmptyState.vue'

/**
 * 收成一行（批次九）。**默认 false 是 `/health` 那一页不被收起的根保证** ——
 * 那边只写 `<DataCheckPanel />`，一个 prop 都不传。
 * 不按路由判断（`useRoute().path === '/settings'`）：那会让 /health 的行为
 * 依赖路由表，而这条路由按仓库口径必须一直可达（sidebarGroups.test.js）。
 */
defineProps({ collapsed: { type: Boolean, default: false } })

const store = useAppStore()
const router = useRouter()
const report = ref(runDataHealth(store))
const quality = ref(analyzeDataQuality(store))

/** 摘要展开状态（只在 collapsed 时有意义） */
const expanded = ref(false)
const repairOpen = ref(false)
const repairResult = ref({ changed: 0, changes: [], reason: '' })
const mergeOpen = ref(false)
const mergeGroups = ref([])
const mergeChoices = ref({})

const relationPlan = computed(() => planStudentIdBackfill(store))
const ambiguousChoices = ref({})
const qualityIssues = computed(() => quality.value.issues)
const qualitySummary = computed(() => quality.value.summary)
const backfillIssues = computed(() =>
  qualityIssues.value.filter(issue => issue.fixKey === 'backfill-relations')
)
const canBackfill = computed(() => backfillIssues.value.length > 0)
const qualityGrade = computed(() => {
  const summary = qualitySummary.value
  if (!summary.total) return '数据质量良好'
  if (summary.high) return '存在高风险问题'
  if (summary.medium) return '基本完善，个别缺口'
  return '整体良好，有少量提示'
})

/** 健康度：只按问题严重度扣分，同类问题不重复惩罚 */
const scorePct = computed(() => Math.max(
  0,
  Math.min(
    100,
    100
      - qualitySummary.value.high * 18
      - qualitySummary.value.medium * 8
      - qualitySummary.value.low * 3
  )
))

/**
 * 收起态那句话（批次九）。一行摘要要说清"要不要点开看"，
 * 所以有缺口就报**类数**（点开才知道是哪几类），全好就明说未发现缺口。
 */
const summaryHint = computed(() => (
  qualitySummary.value.total ? `${qualitySummary.value.total} 类问题待处理` : '未发现缺口'
))


/** 同名歧义记录：只列前 10 条，完整明细仍可从导出问题清单拿到 */
const ambiguousRows = computed(() => relationPlan.value.ambiguous.slice(0, 10))
const firstOrphan = computed(() => relationPlan.value.orphans[0] || null)
const COLLECTION_ROUTES = {
  talks: '/talks', attendance: '/attendance', scores: '/scores', focus: '/focus',
  psych: '/psych', warnhelp: '/warnhelp', finance: '/finance', honor: '/honor',
  discipline: '/discipline', safety: '/safety', compAwards: '/comp', compWorks: '/comp',
  party: '/party', org: '/org', pcontact: '/pcontact', stay: '/stay'
}

function isDuplicateIssue(issue) {
  return !!issue && String(issue.key || '').startsWith('duplicate-')
}

function openMerge() {
  mergeGroups.value = duplicateStudentGroups(store)
  const next = {}
  for (const g of mergeGroups.value) next[g.key] = g.students[0]?.id || ''
  mergeChoices.value = next
  mergeOpen.value = true
}

function describeStudent(student) {
  return [student.name || '未填姓名', student.studentNo ? '学号 ' + student.studentNo : '', student.class || '未分班']
    .filter(Boolean)
    .join(' · ')
}

async function confirmMerge(group) {
  const primaryId = mergeChoices.value[group.key] || group.students[0]?.id
  const dupIds = group.students.map(s => s.id).filter(id => id !== primaryId)
  if (!primaryId || !dupIds.length) return
  const plan = buildStudentMergePlan(store, primaryId, dupIds)
  if (!plan.ok) {
    ElMessage.warning(plan.reason || '无法合并')
    return
  }
  const primary = group.students.find(s => s.id === primaryId)
  try {
    await ElMessageBox.confirm(
      `保留「${primary?.name || '主档案'}」，合并 ${dupIds.length} 份重复档案；` +
      `会影响 ${plan.reassigned} 条关联记录，另有 ${plan.ambiguous} 条同名无主记录需要人工核对。` +
      ' 合并操作可以在操作日志里整体撤销。',
      '确认合并重复学生',
      { confirmButtonText: '合并', cancelButtonText: '取消', type: 'warning' }
    )
  } catch (_) {
    return
  }
  const beforeStudents = (store.students || []).map(s => JSON.parse(JSON.stringify(s)))
  const result = applyStudentMergePlan(store, plan)
  if (!result.ok) {
    ElMessage.error(result.reason || '合并失败')
    return
  }
  const beforePrimary = beforeStudents.find(s => s.id === primaryId)
  const duplicates = dupIds.map(id => ({
    record: beforeStudents.find(s => s.id === id),
    index: beforeStudents.findIndex(s => s.id === id)
  })).filter(x => x.record)
  logChangeTo(store, {
    collection: 'students',
    action: '编辑',
    count: dupIds.length,
    detail: `合并重复学生：「${primary?.name || '主档案'}」保留，合并 ${dupIds.length} 份`,
    extra: {
      mergeUndo: {
        primaryId,
        primaryBefore: beforePrimary,
        duplicates,
        related: plan.related
      }
    }
  })
  quality.value = analyzeDataQuality(store)
  report.value = runDataHealth(store)
  mergeGroups.value = duplicateStudentGroups(store)
  ElMessage.success(`已合并 ${dupIds.length} 份档案，关联 ${result.reassigned} 条记录`)
  if (!mergeGroups.value.length) mergeOpen.value = false
}

function candidatesForName(name) {
  return [...(store.students || []), ...(store.alumni || [])]
    .filter(s => String(s.name || '') === String(name || ''))
}

function ambiguityKey(entry) {
  return entry.collection + ':' + entry.recordId
}

function choiceFor(entry) {
  return ambiguousChoices.value[ambiguityKey(entry)] || ''
}

function routeFor(collection) {
  return COLLECTION_ROUTES[collection] || '/health'
}

function goCollection(entry) {
  if (!entry) return
  router.push({ path: routeFor(entry.collection), query: { q: entry.name || '' } })
}

function bindAmbiguous(entry) {
  const studentId = choiceFor(entry)
  if (!studentId) {
    ElMessage.warning('请先选择要绑定的学生')
    return
  }
  try {
    const r = bindStudentIdToRecord(store, {
      collection: entry.collection,
      recordId: entry.recordId,
      studentId
    })
    if (r.changed) {
      logChangeTo(store, {
        collection: entry.collection,
        action: '编辑',
        count: 1,
        detail: `数据质量：把「${entry.name}」的 1 条记录绑定到学生 ${r.name}`
      })
    }
    delete ambiguousChoices.value[ambiguityKey(entry)]
    reload()
    ElMessage.success(r.changed ? '已绑定' : '这条记录已经绑定到该学生')
  } catch (e) {
    ElMessage.error(e && e.message ? e.message : '绑定失败')
  }
}

function reload() {
  report.value = runDataHealth(store)
  quality.value = analyzeDataQuality(store)
  ElMessage.success('体检完成')
}

function showRepair(result) {
  repairResult.value = {
    changed: result.changed || 0,
    changes: result.changes || [],
    reason: result.reason || ''
  }
  repairOpen.value = true
}

/**
 * 一键回填无主记录。
 *
 * 补二次确认（批次九）：它一次**批量写库**（把所有能按姓名认出来的无主记录
 * 接回学生档案），误点之后要一条条手工改回来。说明里要交代"重名的会跳过"，
 * 否则用户会以为它把同名的也乱接上了。
 */
async function runBackfill() {
  const plan = planStudentIdBackfill(store)
  const n = plan.fixableTotal
  if (!n) {
    showRepair({
      changed: 0,
      changes: [],
      reason: plan.ambiguousTotal || plan.orphanTotal
        ? `没有可安全回填的记录：${plan.ambiguousTotal} 条因重名需手工选择，${plan.orphanTotal} 条找不到对应学生。`
        : '没有可安全回填的记录。'
    })
    return
  }
  try {
    await ElMessageBox.confirm(
      `将按姓名把 ${n} 条缺少关联的学生记录接回对应的学生档案。` +
      (plan.ambiguousTotal ? `另有 ${plan.ambiguousTotal} 条重名记录会跳过、不会乱接。` : '') +
      '确定继续吗？',
      '一键回填学生关联',
      { type: 'warning', confirmButtonText: '开始回填', cancelButtonText: '取消' }
    )
  } catch (_) {
    return // 取消：一个字都不写
  }
  const r = backfillStudentIds(store)
  logChangeTo(store, {
    collection: 'students',
    action: '编辑',
    count: r.fixed,
    detail: `数据质量：回填 ${r.fixed} 条记录的学生关联`
  })
  reload()
  showRepair({
    changed: r.fixed,
    changes: r.changes || [],
    reason: r.fixed
      ? ''
      : (r.ambiguousSkipped
        ? `有 ${r.ambiguousSkipped} 条因重名无法自动回填，请在对应栏目手工修正。`
        : '没有可安全回填的记录。')
  })
}

/**
 * 安全修复：统一班级名写法、规范民族/年级。
 * 重复学生、删除、合并、字段覆盖不在这里做 —— 首版只展示和定位。
 */
async function runIssueFix(issue) {
  if (!issue) return
  if (issue.fixKey === 'backfill-relations') {
    await runBackfill()
    return
  }
  const target = issue.fixes?.[0]?.to
  const text = issue.fixKey === 'normalize-class'
    ? `将把 ${issue.count} 名学生的班级名统一为「${target}」。只处理空格、全角数字、中文班号这类无歧义差异。确定继续吗？`
    : `将规范 ${issue.count} 名学生的「${issue.label}」。只做无歧义转换，认不出来的值保持原样。确定继续吗？`
  try {
    await ElMessageBox.confirm(text, '确认安全修复', {
      type: 'warning',
      confirmButtonText: '开始修复',
      cancelButtonText: '取消'
    })
  } catch (_) {
    return
  }
  const result = applyDataQualityFix(store, issue)
  if (!result.ok) {
    ElMessage.warning(result.reason || '没有可修复的内容')
    return
  }
  logChangeTo(store, {
    collection: 'students',
    action: '编辑',
    count: result.changed,
    detail: `数据质量：${issue.label}（${result.changed} 项）`
  })
  reload()
  showRepair(result)
}

function exportIssues() {
  if (!qualityIssues.value.length) return
  downloadFile('数据质量问题清单.csv', buildQualityCsv(qualityIssues.value, relationPlan.value), 'text/csv')
  ElMessage.success('问题清单已导出')
}

function goExample(example) {
  if (!example) return
  router.push({
    path: example.route || '/students',
    query: example.query || {}
  })
}

function locateIssue(issue) {
  const first = issue?.examples?.[0]
  if (first) goExample(first)
  else router.push('/students')
}

function changeText(change) {
  if (!change) return ''
  if (change.collection) {
    return `${collectionLabel(change.collection)} · ${change.name || change.recordId || '记录'}：补上学生关联`
  }
  return `${change.name || '学生'}：${change.field} ${change.before || '空'} → ${change.after || '空'}`
}
</script>

<style scoped>
.health-view { padding: 4px 0 24px; }

/* 收起态那一行摘要（批次九）：设置页里这一块收成一行，点开才画圆环 */
.health-summary {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 12px 16px; border-radius: 14px;
  background: var(--card-2); border: 1px solid var(--line, #e4e3dd);
}
.health-summary__ico { font-size: 16px; }
.health-summary__grade { font-size: 14px; font-weight: 600; color: var(--text-1); }
.health-summary__score { font-size: 13px; font-weight: 600; color: var(--accent); }
.health-summary__hint { font-size: 13px; color: var(--text-3); }
.health-summary__more {
  margin-left: auto; background: none; border: none; cursor: pointer;
  font: inherit; font-size: 13px; font-weight: 600;
  color: var(--accent); padding: 2px 4px; border-radius: 6px;
}
.health-summary__more:hover { text-decoration: underline; }
.health-summary__more:focus-visible { outline: 2px solid var(--accent-line); outline-offset: 1px; }

.health-hero {
  display: flex; gap: 28px; align-items: center;
  background: var(--card);
  border: 1px solid var(--line, #e4e3dd); border-radius: 16px; padding: 22px 26px; margin-bottom: 16px;
}
.health-hero__score { flex: 0 0 auto; }
.health-hero__score-in { text-align: center; }
.health-hero__score-num { font-size: 26px; font-weight: 700; color: var(--text-1); }
.health-hero__score-label { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.health-hero__info { flex: 1 1 auto; min-width: 0; }
.health-hero__grade { font-size: 18px; font-weight: 700; color: var(--text-1); margin-bottom: 4px; }
.health-hero__desc { font-size: 13px; color: var(--text-2); margin-bottom: 14px; }
.health-hero__stats { display: flex; gap: 12px; flex-wrap: wrap; }
.hstat {
  background: var(--card-2); border: 1px solid var(--line-2);
  border-radius: 10px; padding: 8px 18px; text-align: center;
}
.hstat__v { font-size: 20px; font-weight: 700; color: var(--text-1); }
.hstat__l { font-size: 12px; color: var(--text-3); margin-top: 2px; }

.quality-overview {
  display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap;
  margin: 0 0 12px; padding: 10px 12px;
  border: 1px solid var(--line); border-radius: 12px;
  background: var(--card-2);
  font-size: 12px; color: var(--text-3);
}
.quality-overview__total { font-weight: 600; color: var(--text-1); }
.quality-overview__item { padding: 1px 8px; border-radius: 999px; }
.quality-overview__item.is-high { background: var(--danger-soft, rgba(248,113,113,.12)); color: var(--danger-ink); }
.quality-overview__item.is-medium { background: var(--warn-soft); color: var(--warn-ink); }
.quality-overview__item.is-low { background: var(--accent-soft); color: var(--accent-ink); }
.quality-overview__hint { margin-left: auto; color: var(--text-mute); }

.health-card { margin-bottom: 16px; border-radius: 14px; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.card-title { font-size: 15px; font-weight: 600; color: var(--text-1); }
.card-badge {
  padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
  background: var(--card-2); color: var(--text-3);
}
.card-badge.badge--warn { background: var(--warn-soft); color: var(--warn-ink); }

.quality-list { display: flex; flex-direction: column; gap: 10px; }
.quality-issue {
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-2);
  border-radius: 12px;
  background: var(--card);
}
.quality-issue.is-high { border-left-color: var(--danger-ink); }
.quality-issue.is-medium { border-left-color: var(--warn-ink); }
.quality-issue.is-low { border-left-color: var(--accent); }
.quality-issue__head {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
}
.quality-severity {
  display: inline-flex; align-items: center; justify-content: center;
  width: 20px; height: 20px; border-radius: 6px;
  font-size: 11px; font-weight: 700;
  background: var(--card-2); color: var(--text-2);
}
.quality-issue.is-high .quality-severity { background: var(--danger-soft, rgba(248,113,113,.12)); color: var(--danger-ink); }
.quality-issue.is-medium .quality-severity { background: var(--warn-soft); color: var(--warn-ink); }
.quality-issue.is-low .quality-severity { background: var(--accent-soft); color: var(--accent-ink); }
.quality-issue__title { font-size: 14px; font-weight: 600; color: var(--text-1); }
.quality-issue__count { font-size: 12px; font-weight: 600; color: var(--text-2); }
.quality-issue__category {
  font-size: 11px; color: var(--text-mute);
  padding: 1px 7px; border-radius: 999px; background: var(--card-2);
}
.quality-issue__actions { margin-left: auto; display: flex; align-items: center; gap: 4px; }
.quality-issue__detail { margin-top: 6px; font-size: 12px; line-height: 1.6; color: var(--text-3); }
.quality-issue__manual { margin-top: 6px; font-size: 11.5px; color: var(--text-mute); }

.quality-examples {
  display: flex; flex-wrap: wrap; gap: 4px 10px;
  margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--line-2);
}
.quality-example {
  display: inline-flex; align-items: baseline; gap: 6px;
  border: 0; padding: 2px 0; background: transparent;
  font: inherit; font-size: 12px; text-align: left; cursor: pointer;
  color: var(--accent);
}
.quality-example:hover .quality-example__label { text-decoration: underline; text-underline-offset: 2px; }
.quality-example:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 3px; }
.quality-example__detail { color: var(--text-mute); font-size: 11px; }

.repair-lead { margin: 0 0 10px; font-size: 13px; color: var(--text-2); }
.repair-empty { margin: 0; font-size: 13px; color: var(--text-3); }
.repair-list {
  max-height: 260px; overflow-y: auto;
  margin: 0; padding-left: 0; list-style: none;
  font-size: 12px; color: var(--text-2);
}
.repair-list li { padding: 4px 0; border-bottom: 1px dashed var(--line-2); }
.repair-list li:last-child { border-bottom: none; }
.repair-more { margin: 8px 0 0; font-size: 11.5px; color: var(--text-mute); }

@media (max-width: 700px) {
  .health-hero { flex-direction: column; align-items: flex-start; gap: 16px; }
  .health-hero__stats { flex-direction: column; width: 100%; }
  .hstat { text-align: left; display: flex; justify-content: space-between; }
  .quality-overview__hint { margin-left: 0; }
  .quality-issue__actions { margin-left: 0; }
}

.health-relations {
  margin-bottom: 16px;
}
.relation-list__title {
  font-size: 13px;
  color: var(--el-text-color-secondary);
  margin-bottom: 8px;
}
.relation-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  flex-wrap: wrap;
}
.relation-row__label {
  flex: 1;
  min-width: 220px;
  font-size: 13px;
}
.relation-hint,
.relation-orphans {
  margin-top: 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.relation-orphans {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.merge-lead { margin: 0 0 14px; font-size: 13px; color: var(--text-2); line-height: 1.65; }
.merge-empty { padding: 16px; color: var(--text-3); text-align: center; }
.merge-group { padding: 12px 0; border-top: 1px solid var(--line-2); }
.merge-group:first-of-type { border-top: 0; }
.merge-group__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.merge-group__label { font-size: 13px; font-weight: 600; color: var(--text-1); }
.merge-group__count { font-size: 12px; color: var(--text-3); }
.merge-group__choices { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; margin-bottom: 8px; }
.merge-group__foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 12px; color: var(--text-3); }
</style>
