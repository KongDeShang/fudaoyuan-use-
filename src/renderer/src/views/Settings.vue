<template>
  <div class="settings-view">
    <div class="page-header">
      <h2 class="page-title">设置</h2>
    </div>

    <el-row :gutter="16">
      <!-- 班级资料 -->
      <el-col :span="12">
        <el-card shadow="hover" class="settings-card">
          <template #header><span class="card-title">🪪 身份信息</span></template>
          <el-form label-width="80px" size="default">
            <el-form-item label="学校">
              <el-input v-model="settingsForm.school" placeholder="学校名称" />
            </el-form-item>
            <el-form-item label="学院">
              <el-select v-model="settingsForm.department" filterable clearable placeholder="选择学院">
                <el-option v-for="d in SCHOOL_DEPARTMENTS" :key="d" :label="d" :value="d" />
              </el-select>
            </el-form-item>
            <el-form-item label="姓名">
              <el-input v-model="settingsForm.userName" placeholder="您的姓名" />
            </el-form-item>
            <el-form-item label="管理年级">
              <el-select v-model="settingsForm.grade" multiple filterable allow-create default-first-option placeholder="选择管理年级（可多选）" style="width: 100%">
                <el-option v-for="g in GRADE_OPTIONS" :key="g" :label="g" :value="g" />
              </el-select>
            </el-form-item>
            <el-form-item label="管理班级">
              <el-select v-model="settingsForm.classes" multiple filterable allow-create default-first-option placeholder="选择管理班级（可多选）" style="width: 100%">
                <el-option v-for="c in classList" :key="c" :label="c" :value="c" />
              </el-select>
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="saveSettings">保存</el-button>
            </el-form-item>
          </el-form>
        </el-card>

        <!-- 学期与摸排（时间锚点，独立于身份信息） -->
        <el-card shadow="hover" class="settings-card" style="margin-top: 16px">
          <template #header><span class="card-title">🗓 学期与摸排</span></template>
          <el-form label-width="80px" size="default">
            <el-form-item label="当前学期">
              <el-select v-model="settingsForm.semesterLabel" placeholder="选择学年学期" style="width: 100%">
                <el-option v-for="opt in semesterOptions" :key="opt" :label="opt" :value="opt" />
              </el-select>
            </el-form-item>
            <el-form-item label="开学日期">
              <el-date-picker
                v-model="settingsForm.semesterStart"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="本学期开学日期（用于计算课表周次）"
                style="width: 100%"
              />
            </el-form-item>
            <el-form-item label="摸排周期">
              <el-radio-group v-model="settingsForm.psychPeriod">
                <el-radio-button value="month">按月摸排</el-radio-button>
                <el-radio-button value="week">按周摸排</el-radio-button>
              </el-radio-group>
              <div class="form-tip" style="width: 100%">设置后心理摸排默认按该周期组织，每个周期全员摸排一次</div>
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="saveSettings">保存</el-button>
            </el-form-item>
          </el-form>
        </el-card>
      </el-col>

      <!-- 深浅模式 -->
      <el-col :span="12">
        <el-card shadow="hover" class="settings-card">
          <template #header><span class="card-title">🌗 深浅模式</span></template>
          <el-radio-group v-model="themePref" @change="handlePrefChange">
            <el-radio-button value="light">浅色</el-radio-button>
            <el-radio-button value="dark">深色</el-radio-button>
            <el-radio-button value="system">跟随系统</el-radio-button>
          </el-radio-group>
          <p class="pref-desc">与顶栏右上角那个太阳/月亮图标是同一份设置，改哪边都一样。</p>
        </el-card>

        <!-- 毕业归档 -->
        <el-card shadow="hover" class="settings-card" style="margin-top: 16px">
          <template #header><span class="card-title">🎓 毕业归档</span></template>
          <el-form label-width="90px" size="default">
            <el-form-item label="毕业届别">
              <el-input v-model="graduateBatch" placeholder="如：2026届" style="width: 200px" />
            </el-form-item>
            <el-form-item label="选择班级">
              <el-collapse style="width: 100%">
                <el-collapse-item :title="`点击展开勾选毕业班级（共 ${classList.length} 个班）`" name="classes">
                  <el-checkbox-group v-model="graduateClasses" class="grad-classes">
                    <el-checkbox v-for="c in classList" :key="c" :label="c" :value="c" />
                  </el-checkbox-group>
                </el-collapse-item>
              </el-collapse>
            </el-form-item>
            <el-form-item>
              <el-button type="danger" @click="confirmGraduate">确认毕业并归档</el-button>
              <div class="form-tip">毕业后所选班级学生档案移入「往届毕业生」侧边栏，在校生各模块不再显示；数据仍按学生姓名与成绩、荣誉、宿舍等关联保留。</div>
            </el-form-item>
          </el-form>
        </el-card>

        <!-- 数据管理 -->
        <el-card shadow="hover" class="settings-card" style="margin-top: 16px">
          <template #header><span class="card-title">💾 数据管理</span></template>
          <div class="data-actions">
            <el-button @click="exportData">
              <el-icon><Download /></el-icon> 导出全部数据
            </el-button>
            <el-button @click="importData">
              <el-icon><Upload /></el-icon> 导入数据
            </el-button>
            <el-button @click="exportEncryptedData">
              <el-icon><Lock /></el-icon> 导出加密备份
            </el-button>
            <el-button @click="downloadTemplate">
              <el-icon><Document /></el-icon> 下载导入模板
            </el-button>
            <el-button type="danger" @click="factoryReset">
              <el-icon><Delete /></el-icon> 恢复出厂
            </el-button>
          </div>
          <div class="data-info">
            <p>学生：{{ store.students.length }} 条 · 任务：{{ store.tasks.length }} 条 · 谈话：{{ store.talks.length }} 条 · 考勤：{{ store.attendance.length }} 条</p>
          </div>
        </el-card>

        <!-- 数据健康 -->
        <el-card shadow="hover" class="settings-card" style="margin-top: 16px">
          <template #header><span class="card-title">🧰 数据健康</span></template>
          <div v-if="health" class="health-summary">
            <div class="health-row">
              <span class="health-label">学生总数</span>
              <span class="health-value">{{ health.studentCount }}</span>
            </div>
            <div class="health-row">
              <span class="health-label">缺关联ID</span>
              <span class="health-value" :class="{ 'is-warn': health.missingIdTotal > 0 }">{{ health.missingIdTotal }}</span>
            </div>
            <div class="health-row">
              <span class="health-label">无主记录</span>
              <span class="health-value" :class="{ 'is-warn': health.orphanTotal > 0 }">{{ health.orphanTotal }}</span>
            </div>
            <div class="health-row">
              <span class="health-label">同名学生</span>
              <span class="health-value" :class="{ 'is-warn': health.ambiguousNames.length > 0 }">{{ health.ambiguousNames.length }}</span>
            </div>
          </div>
          <div class="data-actions" style="margin-top: 12px">
            <el-button @click="refreshHealth"><el-icon><Refresh /></el-icon> 重新体检</el-button>
            <el-button type="primary" :disabled="!health || health.missingIdTotal === 0" @click="backfillIds">
              <el-icon><Link /></el-icon> 回填关联ID
            </el-button>
            <el-button type="danger" :disabled="!health || health.orphanTotal === 0" @click="cleanupOrphans">
              <el-icon><Delete /></el-icon> 清理无主记录
            </el-button>
          </div>
          <p class="demo-desc" style="margin-top: 8px">回填会按姓名精确匹配补全 studentId（同名不猜）；无主记录指找不到对应学生的记录，可一键清理。</p>
        </el-card>

        <!-- 演示数据 -->
        <el-card shadow="hover" class="settings-card" style="margin-top: 16px">
          <template #header><span class="card-title">🎭 演示数据</span></template>
          <p class="demo-desc">生成逼真的示例数据，方便体验所有功能。生成前会清空现有数据。</p>
          <div class="data-actions">
            <el-button @click="generateDemo(30)">
              <el-icon><MagicStick /></el-icon> 生成少量（30人）
            </el-button>
            <el-button type="primary" @click="generateDemo(60)">
              <el-icon><MagicStick /></el-icon> 生成标准（60人）
            </el-button>
            <el-button @click="generateDemo(240)">
              <el-icon><MagicStick /></el-icon> 生成大量（240人）
            </el-button>
          </div>
        </el-card>

        <!-- 应用信息 -->
        <el-card shadow="hover" class="settings-card" style="margin-top: 16px">
          <template #header><span class="card-title">ℹ️ 应用信息</span></template>
          <div class="app-info">
            <div class="info-row">
              <span class="info-label">版本</span>
              <span class="info-value">v{{ appVersion }}</span>
            </div>
            <div class="info-row">
              <span class="info-label">运行环境</span>
              <span class="info-value">{{ isElectronMode ? 'Electron 桌面端' : '浏览器' }}</span>
            </div>
            <div class="info-row">
              <span class="info-label">数据存储</span>
              <span class="info-value">IndexedDB（localStorage 兜底）</span>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { applyPref, readMirror } from '../utils/theme'
import { isElectron, getAppVersion } from '../utils/ebridge'
import { generateDemoData } from '../utils/demo'
import { SCHOOL_DEPARTMENTS } from '../utils/constants/school'
import { generateTemplate } from '../utils/importer'
import { exportBackupFlow, importBackupFlow } from '../utils/backupFlow'
import { auditStudentRelations, backfillStudentIds } from '../utils/studentDataHealth'
import { APP_VERSION } from '../utils/version'

const store = useAppStore()

const appVersion = ref(APP_VERSION)
const isElectronMode = isElectron()
// 深浅偏好与顶栏图标共用 utils/theme.js 的同一份 localStorage，两边天然同步
const themePref = ref(readMirror())

// 数据健康体检结果
const health = ref(null)

function refreshHealth() {
  health.value = auditStudentRelations(store)
}

function backfillIds() {
  const r = backfillStudentIds(store)
  ElMessage.success(`已回填 ${r.fixed} 条关联ID（跳过同名 ${r.ambiguousSkipped}、无姓名 ${r.noName}）`)
  refreshHealth()
}

async function cleanupOrphans() {
  const orphans = health.value?.orphans || []
  if (!orphans.length) return
  try {
    await ElMessageBox.confirm(
      `将删除 ${orphans.length} 条无主记录（它们已找不到对应学生）。确定继续吗？`,
      '清理无主记录',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
    const touched = new Set()
    for (const o of orphans) {
      const list = store[o.collection]
      if (!Array.isArray(list)) continue
      const idx = list.findIndex(r => r.id === o.id)
      if (idx >= 0) { list.splice(idx, 1); touched.add(o.collection) }
    }
    for (const k of touched) store.markDirty(k)
    ElMessage.success(`已删除 ${orphans.length} 条无主记录`)
    refreshHealth()
  } catch (_) {}
}

// 学年学期选项：以当前年份为中心生成最近 5 个学年 × 秋/春两个学期
const semesterOptions = (() => {
  const year = new Date().getFullYear()
  const list = []
  for (let y = year - 2; y <= year + 2; y++) {
    list.push(`${y}-${y + 1}学年秋季学期`)
    list.push(`${y}-${y + 1}学年春季学期`)
  }
  return list
})()

// 兼容旧版逗号字符串与新版数组
function toArr(v) {
  if (Array.isArray(v)) return v
  if (!v) return []
  return String(v).split(/[,，]/).map(x => x.trim()).filter(Boolean)
}
const GRADE_OPTIONS = ['2022级', '2023级', '2024级', '2025级', '2026级']

const settingsForm = reactive({
  school: '',
  department: '',
  userName: '',
  grade: [],
  classes: [],
  semesterLabel: '',
  semesterStart: '',
  psychPeriod: 'month'
})

onMounted(async () => {
  const saved = store.settings
  if (saved) {
    Object.assign(settingsForm, {
      school: saved.school || '',
      department: saved.department || '',
      userName: saved.userName || saved.counselor || '',
      grade: toArr(saved.grade),
      classes: toArr(saved.classes),
      semesterLabel: saved.semesterLabel || '',
      semesterStart: saved.semesterStart || '',
      psychPeriod: saved.psychPeriod || 'month'
    })
  }
  appVersion.value = await getAppVersion()
  refreshHealth()
})

function saveSettings() {
  const merged = { ...store.settings, ...settingsForm }
  // 兼容旧键：姓名统一存 userName
  if (merged.userName) merged.counselor = merged.userName
  store.settings = merged
  store.markDirty('settings')
  ElMessage.success('设置已保存')
}

// ===== 毕业归档 =====
const graduateBatch = ref('')
const graduateClasses = ref([])
const classList = computed(() => [...new Set(store.students.map(s => s.class).filter(Boolean))].sort())
function confirmGraduate() {
  if (!graduateClasses.value.length) {
    ElMessage.warning('请先选择要毕业的班级')
    return
  }
  const n = graduateClasses.value.reduce((sum, c) => sum + store.students.filter(s => s.class === c).length, 0)
  ElMessageBox.confirm(
    `将 ${n} 名学生按「${graduateBatch.value || '往届'}」归档并移入往届毕业生，此后在校生模块不再显示。确认毕业？`,
    '毕业归档',
    { type: 'warning', confirmButtonText: '确认毕业' }
  ).then(() => {
    const moved = store.graduateStudents(graduateClasses.value, graduateBatch.value)
    graduateClasses.value = []
    ElMessage.success(`已归档 ${moved} 名学生到往届毕业生`)
  }).catch(() => {})
}

function handlePrefChange(pref) {
  // 不弹提示：整屏配色立刻变就是反馈本身
  applyPref(pref)
}

// 导出/导入流程统一在 utils/backupFlow.js（含加密、口令、落盘等待），
// 此前本页与备份页各写一份，正是"字段集不一致 + 导入不落盘"两个缺陷的来源。
function exportData() {
  return exportBackupFlow(store)
}

function exportEncryptedData() {
  return exportBackupFlow(store, { encrypted: true })
}

function importData() {
  return importBackupFlow(store)
}

async function factoryReset() {
  try {
    await ElMessageBox.confirm('恢复出厂将清除所有数据，此操作不可撤销！确定继续吗？', '恢复出厂', {
      type: 'error',
      confirmButtonText: '确定恢复',
      cancelButtonText: '取消'
    })

    // Electron 桌面端：通过 IPC 清除用户数据目录下的文件
    if (isElectronMode) {
      try {
        await window.electronAPI.app.factoryReset()
      } catch (_) {}
    }

    // 清除浏览器存储。必须走 store.destroyStorage()：
    // 它会先取消挂起的写入、关闭常开连接，再删除**正确的**库名（'edu-workbench-store'）。
    // 此前直接 deleteDatabase('edu-workbench') —— 删错了库，且真实数据仍在，
    // 刷新后被 loadFromStorage 重新读回，表现为"恢复出厂删不掉数据"。
    await store.destroyStorage({ clearAll: true })
    sessionStorage.clear()

    location.reload()
  } catch (_) {}
}

async function generateDemo(count) {
  try {
    await ElMessageBox.confirm(
      `即将生成 ${count} 名学生的演示数据，当前数据将被清空。确定继续吗？`,
      '生成演示数据',
      { type: 'warning', confirmButtonText: '确定生成', cancelButtonText: '取消' }
    )
    const result = generateDemoData(store, { studentCount: count })
    ElMessage.success(`已生成：${result.students} 名学生、${result.tasks} 个任务、${result.talks} 条谈话、${result.scores} 条成绩`)
  } catch (_) {}
}

function downloadTemplate() {
  const csv = generateTemplate()
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '学生导入模板.csv'
  a.click()
  URL.revokeObjectURL(url)
  ElMessage.success('模板已下载')
}
</script>

<style scoped>
.settings-view { max-width: 1200px; margin: 0 auto; }
/* 这两个页面标题下面直接跟卡片网格、没有按钮行，标题与内容之间留白多 8px。
   其余页面统一走 styles/tokens.css 的 16px。 */
.page-header { margin-bottom: 24px; }
.settings-card { margin-bottom: 16px; }

.pref-desc { font-size: 13px; color: var(--text-3); margin: 12px 0 0; }

.data-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.data-info { font-size: 13px; color: var(--text-3); }

/* 数据健康 */
.health-summary { display: flex; flex-direction: column; gap: 6px; }
.health-row { display: flex; justify-content: space-between; align-items: center; padding: 5px 0; border-bottom: 1px dashed var(--line-2, #f0f0f0); }
.health-label { font-size: 13px; color: var(--text-3); }
.health-value { font-size: 15px; font-weight: 600; color: var(--text-1); }
.health-value.is-warn { color: var(--warn-ink, #8a5d0a); }
.demo-desc { font-size: 13px; color: var(--text-3); margin: 0 0 12px; }

.app-info { display: flex; flex-direction: column; gap: 8px; }
.info-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; }
.info-label { font-size: 13px; color: var(--text-3); }
.info-value { font-size: 14px; font-weight: 500; color: var(--text-1); }
</style>