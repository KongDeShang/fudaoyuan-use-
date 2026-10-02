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
          <div class="data-stats">
            <div class="data-stat-item" v-for="(count, key) in dataStats" :key="key">
              <span class="data-stat-item__label">{{ key }}</span>
              <span class="data-stat-item__value">{{ count }}</span>
            </div>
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
import { SCHOOL_DEPARTMENTS } from '../utils/constants/school'
import { generateTemplate } from '../utils/importer'
import { exportBackupFlow, importBackupFlow } from '../utils/backupFlow'
import { APP_VERSION } from '../utils/version'

const store = useAppStore()

const appVersion = ref(APP_VERSION)
const isElectronMode = isElectron()
// 深浅偏好与顶栏图标共用 utils/theme.js 的同一份 localStorage，两边天然同步
const themePref = ref(readMirror())

// 数据统计（原备份页迁入数据管理）
const dataStats = computed(() => ({
  '学生档案': store.students.length,
  '工作任务': store.tasks.length,
  '谈话记录': store.talks.length,
  '考勤记录': store.attendance.length,
  '宿舍管理': store.dorm.length,
  '假期动向': store.leave.length,
  '家长联系': store.pcontact.length,
  '校外住宿': store.stay.length,
  '记过处分': store.discipline.length,
  '学业预警': store.warnhelp.length,
  '成绩记录': store.scores.length,
  '家庭困难': store.finance.length,
  '评优榜样': store.honor.length,
  '科创竞赛': store.comp.length,
  '党团发展': store.party.length,
  '班团组织': store.org.length,
  '主题班会': store.meeting.length,
  '重点学生': store.focus.length,
  '心理摸排': store.psych.length,
  '安全事件': store.safety.length,
  '毕业生就业': store.graduate.length,
  '日程表': store.node.length
}))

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

.data-stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; margin-top: 12px; }
.data-stat-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: var(--card-2, #fafafa); border-radius: var(--r-xs, 6px); }
.data-stat-item__label { font-size: 13px; color: var(--text-2); }
.data-stat-item__value { font-size: 15px; font-weight: 700; color: var(--text-1); }

.app-info { display: flex; flex-direction: column; gap: 8px; }
.info-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; }
.info-label { font-size: 13px; color: var(--text-3); }
.info-value { font-size: 14px; font-weight: 500; color: var(--text-1); }
</style>