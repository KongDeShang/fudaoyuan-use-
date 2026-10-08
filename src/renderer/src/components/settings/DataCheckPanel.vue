<template>
  <div class="health-view">
    <div class="page-header">
      <h2 class="page-title">数据体检</h2>
      <div class="header-actions">
        <el-button size="small" @click="reload">
          <el-icon><Refresh /></el-icon> 重新体检
        </el-button>
        <el-button type="primary" size="small" :disabled="!orphanTotal" @click="runBackfill">
          <el-icon><MagicStick /></el-icon> 一键回填无主记录
        </el-button>
      </div>
    </div>

    <!-- 健康概览 -->
    <div class="health-hero">
      <div class="health-hero__score">
        <el-progress type="dashboard" :percentage="scorePct" :width="132" :stroke-width="10">
          <template #default="{ percentage }">
            <div class="health-hero__score-in">
              <div class="health-hero__score-num">{{ percentage }}</div>
              <div class="health-hero__score-label">健康度</div>
            </div>
          </template>
        </el-progress>
      </div>
      <div class="health-hero__info">
        <div class="health-hero__grade">{{ report.grade }}</div>
        <div class="health-hero__desc">
          体检范围：{{ report.totalStudents }} 名学生、{{ report.scopeCount }} 个记录栏目
          <template v-if="report.issueKinds === 0">，未发现缺口。</template>
          <template v-else>，共发现 {{ report.issueKinds }} 类问题。</template>
        </div>
        <div class="health-hero__stats">
          <div class="hstat">
            <div class="hstat__v">{{ report.totalStudents }}</div>
            <div class="hstat__l">学生档案</div>
          </div>
          <div class="hstat">
            <div class="hstat__v">{{ fieldMissing }}</div>
            <div class="hstat__l">字段缺失人次</div>
          </div>
          <div class="hstat">
            <div class="hstat__v">{{ orphanTotal }}</div>
            <div class="hstat__l">无主记录</div>
          </div>
          <div class="hstat">
            <div class="hstat__v">{{ report.ambiguousCount }}</div>
            <div class="hstat__l">重名风险</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 字段缺失 -->
    <el-card shadow="never" class="health-card">
      <template #header>
        <div class="card-head">
          <span class="card-title">📋 学生档案字段缺失</span>
          <span class="card-badge" :class="fieldMissing ? 'badge--warn' : 'badge--ok'">
            {{ fieldMissing ? `${fieldMissing} 人次待补全` : '全部齐全' }}
          </span>
        </div>
      </template>
      <div v-if="report.studentIssues.length" class="issue-list">
        <div v-for="it in report.studentIssues" :key="it.label" class="issue-row">
          <div class="issue-row__main">
            <div class="issue-row__label">{{ it.label }}</div>
            <div class="issue-row__detail">
              <template v-if="it.count">
                <span class="issue-row__count">{{ it.count }} 人</span>
                <span class="issue-row__names">{{ it.names }}</span>
                <span v-if="it.rest > 0" class="issue-row__rest">等 {{ it.rest }} 人未显示</span>
              </template>
              <span v-else class="issue-row__ok">✅ 全部齐全</span>
            </div>
          </div>
          <el-button v-if="it.count" size="small" text type="primary" @click="go('/students')">
            去修复 →
          </el-button>
        </div>
      </div>
      <EmptyState v-else icon="CircleCheck" title="档案字段齐全" description="学号、紧急联系人、家庭情况均已收集" />
    </el-card>

    <!-- 无主记录 -->
    <el-card shadow="never" class="health-card">
      <template #header>
        <div class="card-head">
          <span class="card-title">🔗 无主记录（未关联学生）</span>
          <span class="card-badge" :class="orphanTotal ? 'badge--warn' : 'badge--ok'">
            {{ orphanTotal ? `${orphanTotal} 条` : '无' }}
          </span>
        </div>
      </template>
      <div v-if="orphanIssues.length" class="issue-list">
        <div v-for="it in orphanIssues" :key="it.label" class="issue-row">
          <div class="issue-row__main">
            <div class="issue-row__label">{{ it.label }}</div>
            <div class="issue-row__detail">
              <span class="issue-row__count">{{ it.count }} 条记录</span>
              <span class="issue-row__tip">没有关联到学生（id 失效且姓名无法唯一命中）</span>
            </div>
          </div>
          <el-button size="small" text type="primary" @click="go(scopeRoute(it.label))">
            去修复 →
          </el-button>
        </div>
      </div>
      <EmptyState v-else icon="Link" title="记录全部关联" description="各记录栏目的学生关联完好" />
    </el-card>

    <!-- 重名风险 -->
    <el-card shadow="never" class="health-card">
      <template #header>
        <div class="card-head">
          <span class="card-title">⚠️ 重名学生（串档风险）</span>
          <span class="card-badge" :class="report.ambiguousCount ? 'badge--warn' : 'badge--ok'">
            {{ report.ambiguousCount ? `${report.ambiguousCount} 组` : '无' }}
          </span>
        </div>
      </template>
      <div v-if="report.ambiguousCount" class="issue-list">
        <div v-for="(it, i) in ambiguousList" :key="i" class="issue-row">
          <div class="issue-row__main">
            <div class="issue-row__label">{{ it.name }}</div>
            <div class="issue-row__detail">
              <span class="issue-row__count">{{ it.count }} 名学生</span>
              <span class="issue-row__tip">同名记录存在串档风险，建议核对后在档案中区分</span>
            </div>
          </div>
          <el-button size="small" text type="primary" @click="go('/students')">
            去核对 →
          </el-button>
        </div>
      </div>
      <EmptyState v-else icon="User" title="无重名" description="学生姓名唯一" />
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
// 相对路径都是 `../../`：这个文件是从 views/Health.vue 原样搬到
// components/settings/ 的，**深了一层**。复制文件时最容易漏的就是这一步，
// 而路径写错只在打包时炸（UNRESOLVED_IMPORT），单测与 dev 都可能先跑得好好的。
import { useAppStore } from '../../stores/appStore'
import { ElMessage } from 'element-plus'
import { runDataHealth } from '../../utils/ai/dataHealth'
import { backfillStudentIds, auditStudentRelations } from '../../utils/studentDataHealth'
import EmptyState from '../../components/feedback/EmptyState.vue'

const store = useAppStore()
const router = useRouter()
const report = ref(runDataHealth(store))

const SCOPE_ROUTES = {
  '谈心谈话': '/talks', '成绩': '/scores', '心理摸排': '/psych',
  '学业预警': '/warnhelp', '家庭困难': '/finance', '评优榜样': '/honor',
  '记过处分': '/discipline', '安全事件': '/safety',
  '竞赛获奖': '/comp', '科创成果': '/comp',
  '党团发展': '/party', '班团组织': '/org',
  '假期动向': '/leave', '校外住宿': '/stay', '家长联系': '/pcontact',
  '毕业去向': '/graduate', '重点学生': '/focus', '考勤': '/attendance'
}

function scopeRoute(label) {
  return SCOPE_ROUTES[label] || '/students'
}

const fieldMissing = computed(() =>
  report.value.studentIssues.reduce((n, it) => n + it.count, 0)
)
const orphanTotal = computed(() => report.value.totalOrphans)
const orphanIssues = computed(() => report.value.orphanIssues)
const ambiguousList = computed(() => {
  const audit = auditStudentRelations(store)
  return audit.ambiguousNames
})
const scorePct = computed(() => {
  const kinds = report.value.issueKinds || 0
  return Math.max(0, Math.min(100, 100 - kinds * 12))
})

function reload() {
  report.value = runDataHealth(store)
  ElMessage.success('体检完成')
}

function runBackfill() {
  const r = backfillStudentIds(store)
  report.value = runDataHealth(store)
  if (r.fixed > 0) {
    ElMessage.success(`已回填 ${r.fixed} 条记录的学生关联`)
  } else if (r.ambiguousSkipped > 0) {
    ElMessage.warning(`有 ${r.ambiguousSkipped} 条因重名无法自动回填，请在对应栏目手工修正`)
  } else if (r.noName > 0) {
    ElMessage.info(`还有 ${r.noName} 条记录无姓名可关联`)
  } else {
    ElMessage.info('没有可回填的记录')
  }
}

function go(path) {
  router.push(path)
}
</script>

<style scoped>
.health-view { padding: 4px 0 24px; }
.health-hero {
  display: flex; gap: 28px; align-items: center;
  background: linear-gradient(135deg, #eef2ff 0%, #e0f2fe 60%, #f0fdfa 100%);
  border: 1px solid #e4e3dd; border-radius: 16px; padding: 22px 26px; margin-bottom: 16px;
}
.health-hero__score { flex: 0 0 auto; }
.health-hero__score-in { text-align: center; }
.health-hero__score-num { font-size: 26px; font-weight: 700; color: #1a1b1c; }
.health-hero__score-label { font-size: 12px; color: #6b7280; margin-top: 2px; }
.health-hero__info { flex: 1 1 auto; min-width: 0; }
.health-hero__grade { font-size: 18px; font-weight: 700; color: #1a1b1c; margin-bottom: 4px; }
.health-hero__desc { font-size: 13px; color: #4b5058; margin-bottom: 14px; }
.health-hero__stats { display: flex; gap: 12px; flex-wrap: wrap; }
.hstat {
  background: rgba(255, 255, 255, 0.75); border: 1px solid rgba(9, 105, 218, 0.12);
  border-radius: 10px; padding: 8px 18px; text-align: center;
}
.hstat__v { font-size: 20px; font-weight: 700; color: #075985; }
.hstat__l { font-size: 12px; color: #6b7280; margin-top: 2px; }

.health-card { margin-bottom: 16px; border-radius: 14px; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.card-title { font-size: 15px; font-weight: 600; color: #1a1b1c; }
.card-badge {
  padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
  background: #eef0f3; color: #6b7280;
}
.card-badge.badge--warn { background: #fef3c7; color: #b45309; }
.card-badge.badge--ok { background: #d1fae5; color: #047857; }

.issue-list { display: flex; flex-direction: column; }
.issue-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 4px; border-bottom: 1px solid #f0efea;
}
.issue-row:last-child { border-bottom: none; }
.issue-row__main { min-width: 0; }
.issue-row__label { font-size: 14px; font-weight: 600; color: #1a1b1c; }
.issue-row__detail { font-size: 13px; color: #4b5058; margin-top: 3px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.issue-row__count { font-weight: 600; color: #b45309; }
.issue-row__ok { color: #047857; }
.issue-row__names { color: #1a1b1c; }
.issue-row__rest { color: #9ca3af; }
.issue-row__tip { color: #9ca3af; }

@media (max-width: 700px) {
  .health-hero { flex-direction: column; align-items: flex-start; gap: 16px; }
  .health-hero__stats { flex-direction: column; width: 100%; }
  .hstat { text-align: left; display: flex; justify-content: space-between; }
}
</style>
